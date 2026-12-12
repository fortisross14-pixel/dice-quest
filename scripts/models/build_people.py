"""
Builds the people of Dice Quest in Blender: a library of body parts the game assembles
into each person (src/stage3d/people.ts).

    <python with bpy> scripts/models/build_people.py

Writes src/assets/people.json. The approach, the helpers and the export format follow the
user's other game, The Pale Lamps; the clothes are modern: jeans, trainers, T-shirts,
hoodies, jackets, long coats, suits, scrubs, hi-vis, caps and beanies.

Parts are authored straight in the game's axes (Y up, the figure faces +Z, feet at y = 0,
about 1.6 tall to the crown). Each part belongs to a bone (body, head, legL/R, shinL/R,
armL/R, foreL/R) and fills one colour *slot* the game paints per person (skin, top,
jacket, pants…) or a fixed colour ("#rrggbb"). Positions are exported relative to the
bone's pivot.
"""
import base64
import json
import math
import os
import struct
import sys

import bpy  # noqa: F401  (bpy first: it provides bmesh and mathutils)
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'src/assets/people.json')

TAU = math.tau

# Pivots, in figure space (feet at the origin). Keep in step with the rig in characterModel.ts.
HIP_Y = 0.66
KNEE_Y = 0.36
SHOULDER_Y = 1.11
ELBOW_Y = 0.87
NECK_Y = 1.24
LEG_X = 0.1
ARM_X = 0.255

BONES = {
    'body': (0, 0, 0),
    'head': (0, NECK_Y, 0),
    'legL': (-LEG_X, HIP_Y, 0), 'legR': (LEG_X, HIP_Y, 0),
    'shinL': (-LEG_X, KNEE_Y, 0), 'shinR': (LEG_X, KNEE_Y, 0),
    'armL': (-ARM_X, SHOULDER_Y, 0), 'armR': (ARM_X, SHOULDER_Y, 0),
    'foreL': (-ARM_X - 0.01, ELBOW_Y, 0), 'foreR': (ARM_X + 0.01, ELBOW_Y, 0),
}
PARENT = {'shinL': 'legL', 'shinR': 'legR', 'foreL': 'armL', 'foreR': 'armR'}

SKULL = (0, 1.41, 0)

scene = None
PARTS = []  # (key, bone, slot, object)


def reset():
    global scene, PARTS
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    PARTS = []


# ---------------------------------------------------------------- geometry helpers

def tf(bm, verts, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    m = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z')
    m = m @ Matrix.Diagonal(Vector((*scale, 1)))
    bmesh.ops.transform(bm, matrix=m, verts=verts)


def loft(bm, rings, seg=12, arc=None, caps=True, mod=None, ymod=None):
    """
    Rings of ellipses stacked up y: [(y, rx, rz, cx, cz), …] in increasing y. Angle 0 points
    to the front (+z). `arc` = (a0, a1) makes an open shell (no caps); `mod(a, y)` scales
    the radius (pleats, folds).
    """
    rings = sorted(rings, key=lambda r: r[0])
    closed = arc is None
    n = seg if closed else seg + 1
    R = []
    for ri, (y, rx, rz, cx, cz) in enumerate(rings):
        ring = []
        for i in range(n):
            a = (i / seg) * TAU if closed else arc[0] + (arc[1] - arc[0]) * i / seg
            k = 1 + (mod(a, y) if mod else 0)
            dy = ymod(a, ri) if ymod else 0.0
            ring.append(bm.verts.new((cx + math.sin(a) * rx * k, y + dy, cz + math.cos(a) * rz * k)))
        R.append(ring)
    faces = []
    for r in range(len(R) - 1):
        for i in range(seg):
            j = (i + 1) % n
            faces.append(bm.faces.new((R[r][i], R[r][j], R[r + 1][j], R[r + 1][i])))
    if closed and caps:
        for ring, (y, _, _, cx, cz), top in ((R[0], rings[0], False), (R[-1], rings[-1], True)):
            c = bm.verts.new((cx, y, cz))
            for i in range(n):
                a, b = ring[i], ring[(i + 1) % n]
                faces.append(bm.faces.new((a, b, c) if top else (b, a, c)))
    return [v for ring in R for v in ring]


def lathe(bm, profile, seg=14, cx=0, cz=0, caps=True, mod=None):
    """A solid of revolution from [(y, r), …]."""
    return loft(bm, [(y, r, r, cx, cz) for y, r in profile], seg, caps=caps, mod=mod)


def sphere(bm, r, loc, scale=(1, 1, 1), segs=12, rings=8, rot=(0, 0, 0)):
    g = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    tf(bm, g['verts'], loc, rot, scale)
    return g['verts']


def ico(bm, r, loc, scale=(1, 1, 1), sub=1):
    g = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    tf(bm, g['verts'], loc, (0, 0, 0), scale)
    return g['verts']


def box(bm, size, loc, rot=(0, 0, 0), bevel=0.0):
    g = bmesh.ops.create_cube(bm, size=1.0)
    vs = g['verts']
    tf(bm, vs, loc, rot, size)
    if bevel:
        edges = list({e for v in vs for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect='EDGES', profile=0.5)
    return vs


def torus(bm, R, r, loc, segU=16, segV=6, scale=(1, 1, 1), rot=(0, 0, 0)):
    """A ring lying flat (around the y axis)."""
    rows = []
    for i in range(segU):
        a = i / segU * TAU
        row = []
        for j in range(segV):
            b = j / segV * TAU
            d = R + math.cos(b) * r
            row.append(bm.verts.new((math.sin(a) * d, math.sin(b) * r, math.cos(a) * d)))
        rows.append(row)
    for i in range(segU):
        for j in range(segV):
            a, b = rows[i][j], rows[(i + 1) % segU][j]
            c, d = rows[(i + 1) % segU][(j + 1) % segV], rows[i][(j + 1) % segV]
            bm.faces.new((a, d, c, b))
    vs = [v for row in rows for v in row]
    tf(bm, vs, loc, rot, scale)
    return vs


def cut(bm, keep):
    """Deletes the vertices for which keep(co) is false."""
    bad = [v for v in bm.verts if not keep(v.co)]
    bmesh.ops.delete(bm, geom=bad, context='VERTS')


def part(key, bone, slot, build, smooth=True, subsurf=0, solid=0.0):
    bm = bmesh.new()
    build(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces) if not solid else None
    me = bpy.data.meshes.new(key)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.shade_smooth()
    else:
        me.shade_flat()
    ob = bpy.data.objects.new(key, me)
    scene.collection.objects.link(ob)
    if solid:
        m = ob.modifiers.new('solid', 'SOLIDIFY')
        m.thickness = solid
        m.offset = 0
    if subsurf:
        m = ob.modifiers.new('sub', 'SUBSURF')
        m.levels = subsurf
        m.render_levels = subsurf
    PARTS.append((key, bone, slot, ob))
    return ob


# ---------------------------------------------------------------- legs and boots
def _plate(bm, pts, z, tilt=0.0):
    """A flat polygon on the front of the chest (x, y) at depth z, leaning back with height."""
    vs = [bm.verts.new((x, y, z + (y - 1.0) * -tilt * 0.4 - x * x * 0.9)) for x, y in pts]
    bm.faces.new(vs)
    return vs


# ---------------------------------------------------------------- legs and shoes

def legs():
    for side, sx in (('L', -1), ('R', 1)):
        x = sx * LEG_X
        # Trousers or jeans: straight, slightly slim, with a turned hem.
        part(f'thigh{side}', f'leg{side}', 'pants', lambda bm, x=x: loft(bm, [
            (KNEE_Y - 0.02, 0.07, 0.072, x * 0.96, 0.0), (0.48, 0.077, 0.08, x * 0.98, 0.0),
            (0.6, 0.088, 0.09, x, 0.0), (HIP_Y + 0.05, 0.096, 0.096, x, 0.0)], seg=10))
        part(f'shin{side}', f'shin{side}', 'pants', lambda bm, x=x: loft(bm, [
            (0.1, 0.07, 0.072, x * 0.95, 0.0), (0.2, 0.067, 0.069, x * 0.95, 0.0),
            (0.3, 0.066, 0.068, x * 0.96, 0.0), (KNEE_Y + 0.01, 0.071, 0.073, x * 0.96, 0.0)], seg=10))
        part(f'hem{side}', f'shin{side}', 'pantsDark', lambda bm, x=x: loft(bm, [(0.095, 0.073, 0.075, x * 0.95, 0.0), (0.125, 0.074, 0.076, x * 0.95, 0.0)], seg=10))
        # Bare legs, under a skirt or shorts.
        part(f'thighSkin{side}', f'leg{side}', 'skin', lambda bm, x=x: loft(bm, [
            (KNEE_Y - 0.02, 0.058, 0.06, x * 0.96, 0.0), (0.5, 0.068, 0.07, x * 0.98, 0.0), (HIP_Y + 0.04, 0.082, 0.082, x, 0.0)], seg=10))
        part(f'shinSkin{side}', f'shin{side}', 'skin', lambda bm, x=x: loft(bm, [
            (0.09, 0.045, 0.047, x * 0.95, 0.0), (0.22, 0.052, 0.056, x * 0.95, -0.005), (KNEE_Y + 0.01, 0.057, 0.059, x * 0.96, 0.0)], seg=10))
        shoes(side, x)


def shoes(side, x):
    xb = x * 0.95
    # Trainers: a rounded upper on a thick white sole.
    part(f'sneaker{side}', f'shin{side}', 'shoes', lambda bm: (
        box(bm, (0.12, 0.085, 0.24), (xb, 0.075, 0.045), bevel=0.035),
        loft(bm, [(0.06, 0.062, 0.064, xb, 0.0), (0.12, 0.062, 0.064, xb, 0.0)], seg=10),
    ), subsurf=1)
    part(f'sneakerSole{side}', f'shin{side}', 'sole', lambda bm: box(bm, (0.135, 0.04, 0.26), (xb, 0.02, 0.045), bevel=0.014), smooth=False)
    part(f'sneakerStripe{side}', f'shin{side}', 'shoesAccent', lambda bm, sx=(1 if x > 0 else -1): box(bm, (0.012, 0.03, 0.12), (xb + sx * 0.062, 0.08, 0.03), bevel=0.004))


# ---------------------------------------------------------------- torsos

def torso_man():
    part('torsoMan', 'body', 'top', lambda bm: loft(bm, [
        (0.6, 0.198, 0.142, 0, 0.0), (0.74, 0.192, 0.138, 0, 0.0), (0.86, 0.196, 0.142, 0, 0.004),
        (0.98, 0.21, 0.15, 0, 0.01), (1.07, 0.228, 0.155, 0, 0.008), (1.14, 0.218, 0.146, 0, 0.0),
        (1.19, 0.148, 0.112, 0, 0.0), (1.22, 0.08, 0.075, 0, 0.0)], seg=14), subsurf=1)
    part('beltMan', 'body', 'belt', lambda bm: loft(bm, [(0.63, 0.2, 0.145, 0, 0.0), (0.67, 0.2, 0.145, 0, 0.0)], seg=14), subsurf=1)
    part('hipsMan', 'body', 'pants', lambda bm: loft(bm, [(0.56, 0.2, 0.145, 0, 0.0), (0.64, 0.2, 0.145, 0, 0.0), (0.7, 0.195, 0.14, 0, 0.0)], seg=14), subsurf=1)


def torso_woman():
    part('torsoWoman', 'body', 'top', lambda bm: loft(bm, [
        (0.62, 0.172, 0.13, 0, 0.0), (0.74, 0.16, 0.122, 0, 0.0), (0.86, 0.172, 0.132, 0, 0.006),
        (0.98, 0.198, 0.152, 0, 0.018), (1.07, 0.208, 0.148, 0, 0.012), (1.14, 0.198, 0.138, 0, 0.0),
        (1.19, 0.136, 0.105, 0, 0.0), (1.22, 0.075, 0.07, 0, 0.0)], seg=14), subsurf=1)
    part('hipsWoman', 'body', 'pants', lambda bm: loft(bm, [(0.56, 0.205, 0.15, 0, 0.0), (0.64, 0.198, 0.145, 0, 0.0), (0.7, 0.178, 0.135, 0, 0.0)], seg=14), subsurf=1)
    # A knee-length A-line skirt.
    part('skirt', 'body', 'pants', lambda bm: loft(bm, [
        (0.3, 0.27, 0.24, 0, -0.005), (0.45, 0.235, 0.2, 0, 0.0), (0.6, 0.198, 0.15, 0, 0.0), (0.7, 0.178, 0.135, 0, 0.0)], seg=18,
        mod=lambda a, y: 0.02 * math.sin(a * 7) * max(0.0, 0.55 - y) * 3), subsurf=1)


def tops():
    # A crew neck band, and a V neck for scrubs.
    part('crew', 'body', 'topDark', lambda bm: loft(bm, [(1.18, 0.12, 0.1, 0, 0.0), (1.215, 0.1, 0.086, 0, 0.0)], seg=14), subsurf=1)
    part('vneck', 'body', 'skinDark', lambda bm: _plate(bm, [(-0.07, 1.19), (0.07, 1.19), (0.0, 1.07)], 0.158, tilt=0.12), smooth=False, solid=0.006)
    # Hoodie: a hood resting behind the neck, a front pocket, two cords.
    part('hood', 'body', 'top', lambda bm: (
        torus(bm, 0.14, 0.055, (0, 1.2, -0.03), scale=(1.0, 0.9, 1.0)),
        sphere(bm, 0.13, (0, 1.24, -0.13), (1.2, 0.9, 0.7), 12, 8)), subsurf=1)
    part('hoodPocket', 'body', 'topDark', lambda bm: _plate(bm, [(-0.13, 0.86), (0.13, 0.86), (0.11, 0.72), (-0.11, 0.72)], 0.152, tilt=0.0), smooth=False, solid=0.01)
    for sx in (-1, 1):
        part(f'cord{sx}', 'body', '#f0eee8', lambda bm, sx=sx: box(bm, (0.012, 0.12, 0.012), (sx * 0.035, 1.1, 0.16), bevel=0.004))
    # Shirt and tie under a suit jacket.
    part('shirtFront', 'body', 'shirt', lambda bm: _plate(bm, [(-0.075, 1.19), (0.075, 1.19), (0.05, 0.8), (-0.05, 0.8)], 0.159, tilt=0.1), smooth=False, solid=0.008)
    part('tie', 'body', 'tie', lambda bm: (
        box(bm, (0.04, 0.035, 0.02), (0, 1.17, 0.17), bevel=0.006),
        _plate(bm, [(-0.022, 1.15), (0.022, 1.15), (0.035, 0.86), (0.0, 0.82), (-0.035, 0.86)], 0.168, tilt=0.1)), smooth=False, solid=0.01)
    # Hi-vis vest: bright panels with two reflective strips.
    part('hivis', 'body', '#d8f03c', lambda bm: loft(bm, [(0.64, 0.208, 0.152, 0, 0.0), (0.9, 0.205, 0.152, 0, 0.006), (1.1, 0.232, 0.162, 0, 0.008), (1.16, 0.2, 0.14, 0, 0.0)], seg=14, arc=(0.28, TAU - 0.28)), solid=0.012, subsurf=1)
    part('hivisStrips', 'body', '#c8ced6', lambda bm: (
        loft(bm, [(0.76, 0.212, 0.157, 0, 0.0), (0.8, 0.212, 0.157, 0, 0.0)], seg=14, arc=(0.3, TAU - 0.3)),
        loft(bm, [(0.9, 0.21, 0.157, 0, 0.006), (0.94, 0.21, 0.157, 0, 0.006)], seg=14, arc=(0.3, TAU - 0.3))), solid=0.014)
    # Apron over the front.
    part('apron', 'body', 'apron', lambda bm: loft(bm, [
        (0.34, 0.235, 0.18, 0, 0.0), (0.6, 0.215, 0.158, 0, 0.0), (0.84, 0.208, 0.156, 0, 0.008), (1.04, 0.22, 0.162, 0, 0.012)],
        seg=8, arc=(-0.8, 0.8)), solid=0.012, subsurf=1)


def jackets():
    # A waist-length jacket, open at the front, with a turned-down collar.
    part('jacket', 'body', 'jacket', lambda bm: loft(bm, [
        (0.6, 0.222, 0.165, 0, 0.0), (0.74, 0.214, 0.158, 0, 0.0), (0.9, 0.22, 0.163, 0, 0.006),
        (1.04, 0.238, 0.172, 0, 0.01), (1.12, 0.236, 0.162, 0, 0.004), (1.18, 0.165, 0.125, 0, 0.0)],
        seg=16, arc=(0.24, TAU - 0.24)), solid=0.018, subsurf=1)
    part('jacketCollar', 'body', 'jacketDark', lambda bm: loft(bm, [(1.15, 0.17, 0.13, 0, 0.0), (1.22, 0.15, 0.115, 0, -0.01), (1.25, 0.16, 0.125, 0, -0.02)], seg=14, arc=(0.45, TAU - 0.45)), solid=0.016, subsurf=1)
    for sx in (-1, 1):
        part(f'zip{sx}', 'body', 'jacketDark', lambda bm, sx=sx: box(bm, (0.014, 0.5, 0.012), (sx * 0.052, 0.88, 0.17), bevel=0.004))
    # A long coat to the knee, open at the front.
    part('coatLong', 'body', 'jacket', lambda bm: loft(bm, [
        (0.32, 0.27, 0.215, 0, -0.01), (0.5, 0.245, 0.19, 0, -0.005), (0.7, 0.226, 0.168, 0, 0.0), (0.9, 0.224, 0.166, 0, 0.006),
        (1.04, 0.24, 0.174, 0, 0.01), (1.12, 0.238, 0.164, 0, 0.004), (1.18, 0.168, 0.126, 0, 0.0)],
        seg=18, arc=(0.28, TAU - 0.28), mod=lambda a, y: 0.02 * math.sin(a * 6) * max(0.0, 0.6 - y) * 3), solid=0.02, subsurf=1)
    # Suit lapels: two wedges forming a V down the chest.
    for sx in (-1, 1):
        part(f'lapel{sx}', 'body', 'jacketDark', lambda bm, sx=sx: _plate(bm, [(sx * 0.04, 1.19), (sx * 0.13, 1.16), (sx * 0.1, 1.04), (sx * 0.06, 0.88), (sx * 0.045, 1.02)], 0.168, tilt=0.1), smooth=False, solid=0.014)


# ---------------------------------------------------------------- arms

def arms():
    for side, sx in (('L', -1), ('R', 1)):
        x = sx * ARM_X
        xf = x + sx * 0.01
        # Long sleeves, in the colour of whatever is outermost.
        part(f'shoulder{side}', f'arm{side}', 'sleeve', lambda bm, x=x, sx=sx: sphere(bm, 0.082, (x - sx * 0.035, SHOULDER_Y, 0), (1.1, 0.7, 1.0), 12, 8))
        part(f'upper{side}', f'arm{side}', 'sleeve', lambda bm, x=x, sx=sx: loft(bm, [
            (ELBOW_Y - 0.02, 0.056, 0.058, x + sx * 0.01, 0.0), (0.98, 0.062, 0.065, x + sx * 0.004, 0.0), (SHOULDER_Y + 0.01, 0.07, 0.073, x, 0.0)], seg=10))
        part(f'fore{side}', f'fore{side}', 'sleeve', lambda bm, xf=xf: loft(bm, [
            (0.645, 0.054, 0.056, xf, 0.01), (0.76, 0.053, 0.055, xf, 0.005), (ELBOW_Y + 0.02, 0.056, 0.058, xf, 0.0)], seg=10))
        part(f'cuff{side}', f'fore{side}', 'sleeveDark', lambda bm, xf=xf: loft(bm, [(0.62, 0.056, 0.058, xf, 0.012), (0.655, 0.058, 0.06, xf, 0.012)], seg=10))
        # Short sleeves and bare arms.
        part(f'sleeveShort{side}', f'arm{side}', 'top', lambda bm, x=x, sx=sx: (
            sphere(bm, 0.082, (x - sx * 0.035, SHOULDER_Y, 0), (1.1, 0.7, 1.0), 12, 8),
            loft(bm, [(0.98, 0.066, 0.069, x + sx * 0.004, 0.0), (SHOULDER_Y + 0.01, 0.072, 0.075, x, 0.0)], seg=10)))
        part(f'upperSkin{side}', f'arm{side}', 'skin', lambda bm, x=x, sx=sx: loft(bm, [
            (ELBOW_Y - 0.02, 0.046, 0.048, x + sx * 0.01, 0.0), (1.0, 0.05, 0.052, x + sx * 0.004, 0.0)], seg=10))
        part(f'foreSkin{side}', f'fore{side}', 'skin', lambda bm, xf=xf: loft(bm, [
            (0.63, 0.04, 0.042, xf, 0.01), (0.76, 0.044, 0.046, xf, 0.005), (ELBOW_Y + 0.02, 0.047, 0.049, xf, 0.0)], seg=10))
        part(f'hand{side}', f'fore{side}', 'skin', lambda bm, xf=xf, sx=sx: (
            box(bm, (0.062, 0.082, 0.052), (xf, 0.57, 0.015), bevel=0.02),
            ico(bm, 0.019, (xf - sx * 0.031, 0.59, 0.034), (0.8, 1.3, 0.9)),
        ), subsurf=1)


# ---------------------------------------------------------------- heads

def head():
    part('skull', 'head', 'skin', lambda bm: sphere(bm, 0.19, SKULL, (1.0, 1.08, 0.98), 18, 12))
    part('jaw', 'head', 'skin', lambda bm: sphere(bm, 0.14, (0, 1.32, 0.04), (1.0, 0.7, 0.95), 14, 8))
    for sx in (-1, 1):
        part(f'ear{sx}', 'head', 'skinDark', lambda bm, sx=sx: sphere(bm, 0.032, (sx * 0.183, 1.39, -0.02), (0.42, 1.0, 0.7), 10, 6))
        ex = sx * 0.068
        part(f'sclera{sx}', 'head', '#f6f3ee', lambda bm, ex=ex: sphere(bm, 0.032, (ex, 1.425, 0.158), (1.15, 0.95, 0.55), 10, 6))
        part(f'iris{sx}', 'head', 'eyes', lambda bm, ex=ex: sphere(bm, 0.021, (ex, 1.423, 0.17), (1, 1.05, 0.5), 10, 6))
        part(f'pupil{sx}', 'head', '#0e0a08', lambda bm, ex=ex: sphere(bm, 0.011, (ex, 1.423, 0.177), (1, 1, 0.5), 8, 5))
        part(f'glint{sx}', 'head', '#ffffff', lambda bm, ex=ex: sphere(bm, 0.0055, (ex + 0.007, 1.432, 0.181), (1, 1, 0.5), 6, 4), smooth=False)
        part(f'lid{sx}', 'head', 'skinDark', lambda bm, ex=ex: sphere(bm, 0.035, (ex, 1.438, 0.152), (1.15, 0.5, 0.6), 10, 6))
        part(f'brow{sx}', 'head', 'hairDark', lambda bm, ex=ex, sx=sx: box(bm, (0.072, 0.018, 0.02), (ex + sx * 0.004, 1.478, 0.163), rot=(0.15, 0, -sx * 0.14), bevel=0.007))
        part(f'cheek{sx}', 'head', 'blush', lambda bm, sx=sx: sphere(bm, 0.035, (sx * 0.108, 1.36, 0.135), (1.1, 0.6, 0.5), 8, 5))
    part('nose', 'head', 'skinDark', lambda bm: (
        sphere(bm, 0.028, (0, 1.385, 0.183), (0.8, 1.35, 1.0), 10, 7),
        sphere(bm, 0.022, (0, 1.36, 0.19), (1.1, 0.8, 0.9), 10, 6)))
    part('mouth', 'head', '#8a4038', lambda bm: sphere(bm, 0.04, (0, 1.318, 0.164), (1.0, 0.22, 0.4), 10, 5))
    part('neck', 'body', 'skinDark', lambda bm: lathe(bm, [(1.15, 0.056), (1.31, 0.052)], seg=10))
    # Glasses: two round rims and a bridge.
    part('glasses', 'head', 'glasses', lambda bm: (
        torus(bm, 0.042, 0.007, (-0.068, 1.428, 0.185), segU=14, segV=4, rot=(math.pi / 2, 0, 0)),
        torus(bm, 0.042, 0.007, (0.068, 1.428, 0.185), segU=14, segV=4, rot=(math.pi / 2, 0, 0)),
        box(bm, (0.04, 0.008, 0.008), (0, 1.438, 0.19))), smooth=False)


def hair():
    S = SKULL

    def shell(bm, r=0.2, front=1.465, back=1.29, scale=(1.03, 1.08, 1.02)):
        sphere(bm, r, S, scale, 18, 12)
        cut(bm, lambda co: co.y > back and not (co.y < front and co.z > 0.06) and not (co.y < 1.43 and abs(co.x) > 0.15 and co.z > -0.02))

    part('hairShort', 'head', 'hair', lambda bm: (shell(bm),
        sphere(bm, 0.07, (0.05, 1.555, 0.125), (1.8, 0.5, 0.8), 10, 6)))
    part('hairBuzz', 'head', 'hair', lambda bm: shell(bm, r=0.194, front=1.5, back=1.33, scale=(1.01, 1.05, 1.0)))
    part('hairLong', 'head', 'hair', lambda bm: (shell(bm, front=1.47, back=1.2),
        loft(bm, [(1.0, 0.16, 0.07, 0, -0.1), (1.16, 0.2, 0.09, 0, -0.1), (1.36, 0.21, 0.12, 0, -0.06)], seg=12, arc=(math.pi * 0.42, math.pi * 1.58), mod=lambda a, y: 0.04 * math.sin(a * 9)),
        sphere(bm, 0.05, (-0.16, 1.28, -0.05), (0.6, 2.1, 0.9), 8, 6), sphere(bm, 0.05, (0.16, 1.28, -0.05), (0.6, 2.1, 0.9), 8, 6)), subsurf=1)
    part('hairBun', 'head', 'hair', lambda bm: (shell(bm, front=1.48),
        sphere(bm, 0.085, (0, 1.6, -0.12), (1, 0.95, 0.9), 12, 8)))
    part('hairPony', 'head', 'hair', lambda bm: (shell(bm, front=1.48),
        sphere(bm, 0.05, (0, 1.42, -0.2), (0.9, 0.9, 0.9), 10, 6),
        loft(bm, [(1.15, 0.025, 0.025, 0, -0.24), (1.28, 0.045, 0.045, 0, -0.235), (1.4, 0.04, 0.04, 0, -0.21)], seg=8)), subsurf=1)
    part('hairCurls', 'head', 'hair', lambda bm: (shell(bm),
        *[ico(bm, 0.055, (math.sin(a) * 0.19, y, math.cos(a) * 0.17 - 0.02)) for a, y in
          [(a0 + k * 0.5, yy) for yy, a0 in ((1.5, 1.2), (1.38, 1.4), (1.28, 1.6)) for k in range(int((TAU - 2 * a0 + 0.5) / 0.5) + 1)]],
        *[ico(bm, 0.055, (x, 1.58, z)) for x, z in ((-0.08, 0.06), (0.06, 0.08), (0.0, -0.04), (-0.1, -0.08), (0.1, -0.06))]))
    part('hairBald', 'head', 'hair', lambda bm: (
        sphere(bm, 0.07, (-0.17, 1.4, -0.05), (0.5, 0.9, 1.4), 10, 6), sphere(bm, 0.07, (0.17, 1.4, -0.05), (0.5, 0.9, 1.4), 10, 6),
        sphere(bm, 0.09, (0, 1.36, -0.15), (1.6, 0.7, 0.6), 10, 6)))
    part('beard', 'head', 'beard', lambda bm: (
        sphere(bm, 0.165, (0, 1.32, 0.045), (1.08, 0.82, 1.0), 16, 10),
        cut(bm, lambda co: co.z > 0.0 and co.y < 1.365 and not (co.y > 1.3 and abs(co.x) < 0.06 and co.z > 0.12)),
        sphere(bm, 0.05, (0, 1.25, 0.12), (1.3, 0.9, 0.8), 10, 6)), solid=0.02, subsurf=1)
    part('moustache', 'head', 'beard', lambda bm: (
        sphere(bm, 0.042, (-0.03, 1.338, 0.183), (1.1, 0.4, 0.55), 8, 5, rot=(0, 0, 0.25)),
        sphere(bm, 0.042, (0.03, 1.338, 0.183), (1.1, 0.4, 0.55), 8, 5, rot=(0, 0, -0.25))))


def hats():
    # Baseball cap: a dome and a long peak forward.
    part('cap', 'head', 'hat', lambda bm: (
        sphere(bm, 0.205, (0, 1.47, 0), (1.03, 0.9, 1.05), 16, 10),
        cut(bm, lambda co: co.y > 1.49)), subsurf=1)
    part('capPeak', 'head', 'hatDark', lambda bm: (
        sphere(bm, 0.15, (0, 1.5, 0.2), (0.95, 0.1, 0.75), 14, 6, rot=(0.12, 0, 0)),
        cut(bm, lambda co: co.z > 0.16)), solid=0.012)
    # Beanie: a soft dome with a folded band.
    part('beanie', 'head', 'hat', lambda bm: (
        sphere(bm, 0.215, (0, 1.5, -0.01), (1.0, 1.05, 1.0), 16, 10),
        cut(bm, lambda co: co.y > 1.49)), subsurf=1)
    part('beanieBand', 'head', 'hatDark', lambda bm: loft(bm, [(1.47, 0.212, 0.212, 0, -0.005), (1.55, 0.214, 0.214, 0, -0.005)], seg=16), subsurf=1)
    # A police cap: a flat crown with a band and a short black peak.
    part('policeCap', 'head', 'hat', lambda bm: loft(bm, [(1.52, 0.2, 0.21, 0, 0.0), (1.6, 0.22, 0.23, 0, 0.0), (1.66, 0.24, 0.25, 0, 0.0), (1.68, 0.1, 0.1, 0, 0.0)], seg=16), subsurf=1)
    part('policeBand', 'head', '#e8e8e8', lambda bm: loft(bm, [(1.53, 0.205, 0.215, 0, 0.0), (1.575, 0.212, 0.222, 0, 0.0)], seg=16), subsurf=1)
    part('policePeak', 'head', '#141414', lambda bm: (
        sphere(bm, 0.13, (0, 1.525, 0.17), (1.0, 0.1, 0.6), 14, 6, rot=(0.25, 0, 0)),
        cut(bm, lambda co: co.z > 0.14)), solid=0.01)


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode('ascii')


def export():
    dg = bpy.context.evaluated_depsgraph_get()
    parts = {}
    total = 0
    for key, bone, slot, ob in PARTS:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        piv = BONES[bone]
        verts, norms, idx, keys = [], [], [], {}
        cn = me.corner_normals
        for tri in me.loop_triangles:
            for li in tri.loops:
                vi = me.loops[li].vertex_index
                n = cn[li].vector
                k = (vi, round(n.x, 2), round(n.y, 2), round(n.z, 2))
                i = keys.get(k)
                if i is None:
                    i = keys[k] = len(verts)
                    co = me.vertices[vi].co
                    verts.append((co.x - piv[0], co.y - piv[1], co.z - piv[2]))
                    norms.append((n.x, n.y, n.z))
                idx.append(i)
        ev.to_mesh_clear()
        lo = [min(v[a] for v in verts) for a in range(3)]
        hi = [max(v[a] for v in verts) for a in range(3)]
        pos = b''.join(struct.pack('<HHH', *[int(round((v[a] - lo[a]) / max(1e-9, hi[a] - lo[a]) * 65535)) for a in range(3)]) for v in verts)
        nrm = b''.join(struct.pack('<bbb', *[max(-127, min(127, int(round(c * 127)))) for c in n]) for n in norms)
        ind = struct.pack(f'<{len(idx)}H', *idx)
        parts[key] = {'bone': bone, 'slot': slot, 'min': [round(c, 5) for c in lo], 'max': [round(c, 5) for c in hi], 'pos': b64(pos), 'nrm': b64(nrm), 'idx': b64(ind)}
        total += len(idx) // 3
    data = {'bones': BONES, 'parent': PARENT, 'parts': parts}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as fh:
        json.dump(data, fh, separators=(',', ':'))
    print(f'{len(parts)} parts, {total} triangles in all, {os.path.getsize(OUT) // 1024} KB')



if __name__ == '__main__':
    reset()
    legs()
    torso_man()
    torso_woman()
    tops()
    jackets()
    arms()
    head()
    hair()
    hats()
    export()

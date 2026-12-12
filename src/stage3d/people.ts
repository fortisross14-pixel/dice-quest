// People in 3D: who wears what, and the model built from the Blender parts
// library (scripts/models/build_people.py → src/assets/people.json). The loader
// follows the user's other game, The Pale Lamps (src/actors/characterModel.ts
// there): one vertex-coloured mesh per bone, simple procedural animation.

import * as THREE from 'three'
import people from '../assets/people.json'
import type { Actor } from '../engine/types'

export type TopKind = 'tee' | 'longsleeve' | 'hoodie' | 'scrubs' | 'shirt'
export type OuterKind = 'none' | 'jacket' | 'coat' | 'suit' | 'hivis' | 'apron'
export type HairStyle = 'short' | 'buzz' | 'long' | 'bun' | 'pony' | 'curls' | 'bald'
export type HatKind = 'none' | 'cap' | 'beanie' | 'police'

export interface Look {
  woman: boolean
  skin: number
  hair: number
  hairStyle: HairStyle
  top: TopKind
  topColor: number
  outer: OuterKind
  outerColor: number
  pants: number
  skirt: boolean
  shoes: number
  shoesAccent: number
  hat: HatKind
  hatColor: number
  beard: boolean
  glasses: boolean
  eyes: number
  /** 0.9–1.1 overall build. */
  build: number
  /** Over sixty: grey hair and a slight stoop. */
  old: boolean
}

export interface Rig {
  root: THREE.Group
  body: THREE.Group
  head: THREE.Group
  legL: THREE.Group
  legR: THREE.Group
  shinL: THREE.Group
  shinR: THREE.Group
  armL: THREE.Group
  armR: THREE.Group
  foreL: THREE.Group
  foreR: THREE.Group
}

// --- What people wear ------------------------------------------------------------------

const SKINS = [0xf3d2b8, 0xe8b996, 0xd29b72, 0xb57a52, 0x8d5a3a, 0x5e3a26]
const HAIRS = [0x1d1612, 0x3a2618, 0x6a4628, 0xa87a46, 0xd8b878, 0x8a3a1e, 0x2a2a2e]
const TOPS = [0x2f8f9d, 0xe8664a, 0xe8b838, 0x3a5fc8, 0xf2f0ea, 0x8a8f98, 0xc83e4a, 0x4aa86a, 0x7a52c0, 0xf0a0b8]
const PANTS = [0x3a5a8a, 0x26364f, 0x1e1e22, 0x8a7a5a, 0x5c6270, 0x4a6a9a]
const SHOES = [0xf4f4f0, 0x1e1e22, 0xd84040, 0x3a6ad8, 0xe8e0c8]
const EYES = [0x3a2a1e, 0x4a6a8a, 0x5a7a4a, 0x2a1e16]

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** A look from who someone is and how they were described. Same person, same look. */
export function lookFor(actor: Actor): Look {
  const h = hash(actor.id)
  const pick = <T,>(list: readonly T[], salt: number) => list[(h >>> salt) % list.length]
  const text = `${actor.look ?? ''} ${actor.role} ${actor.description}`.toLowerCase()
  const profile = actor.persona?.profile
  const gender = profile?.gender ?? actor.gender ?? (/\b(woman|girl|she|her)\b/.test(text) ? 'woman' : /\b(man|guy|he|him)\b/.test(text) ? 'man' : h % 2 ? 'woman' : 'man')
  const woman = gender === 'woman' || (gender === 'nonbinary' && h % 2 === 1)
  const old = (profile?.age ?? 35) >= 60 || /\b(old|elderly|retired|grey-haired|silver-haired)\b/.test(text)
  const look: Look = {
    woman,
    skin: pick(SKINS, 3),
    hair: old ? 0xbcb8b0 : /silver|grey/.test(text) ? 0xb8b4ac : pick(HAIRS, 5),
    hairStyle: woman ? pick(['long', 'bun', 'pony', 'curls', 'short'] as const, 7) : pick(['short', 'buzz', 'curls', 'short', 'bald'] as const, 7),
    top: pick(['tee', 'tee', 'longsleeve', 'hoodie', 'shirt'] as const, 9),
    topColor: pick(TOPS, 11),
    outer: pick(['none', 'none', 'jacket', 'coat'] as const, 13),
    outerColor: pick([0x2a2a30, 0x6a4a32, 0x2e4a6a, 0x5a6a3a, 0x8a2a2a, 0xb08a5a] as const, 15),
    pants: pick(PANTS, 17),
    skirt: woman && (h >>> 19) % 4 === 0,
    shoes: pick(SHOES, 21),
    shoesAccent: pick(TOPS, 23),
    hat: 'none',
    hatColor: pick(TOPS, 25),
    beard: !woman && (h >>> 27) % 4 === 0,
    glasses: (h >>> 29) % 5 === 0,
    eyes: pick(EYES, 2),
    build: 0.94 + ((h >>> 4) % 12) / 100,
    old,
  }
  if (old && !woman && look.hairStyle === 'curls') look.hairStyle = 'bald'

  // What their description says wins over chance.
  const has = (pattern: RegExp) => pattern.test(text)
  if (has(/leather jacket/)) Object.assign(look, { outer: 'jacket', outerColor: 0x2a2420, top: 'tee' })
  if (has(/tracksuit/)) Object.assign(look, { outer: 'jacket', outerColor: 0x2a3a8a, top: 'tee', topColor: 0xf2f0ea, pants: 0x2a3a8a })
  if (has(/camel coat/)) Object.assign(look, { outer: 'coat', outerColor: 0xb08a5a, top: 'shirt' })
  if (has(/pea coat/)) Object.assign(look, { outer: 'coat', outerColor: 0x26324a })
  if (has(/raincoat/)) Object.assign(look, { outer: 'coat', outerColor: 0x9a8a5a })
  if (has(/expensive coat|long coat|overcoat/)) Object.assign(look, { outer: 'coat', outerColor: 0x3a2a3a })
  if (has(/\bsuit\b|tailored/)) Object.assign(look, { outer: 'suit', outerColor: has(/navy/) ? 0x23304a : 0x2e3036, top: 'shirt', topColor: 0xf2f2f0, pants: has(/navy/) ? 0x23304a : 0x2e3036 })
  if (has(/scrubs|nurse|paramedic/)) Object.assign(look, { outer: 'none', top: 'scrubs', topColor: 0x3a9aa0, pants: 0x3a9aa0, skirt: false })
  if (has(/apron|cook/)) Object.assign(look, { outer: 'apron' })
  if (has(/hi-vis|gate officer|thermos|dock/)) Object.assign(look, { outer: 'hivis' })
  if (has(/velvet waistcoat/)) Object.assign(look, { outer: 'suit', outerColor: 0x6a1e3a, top: 'shirt', topColor: 0xf2f2f0 })
  if (has(/hoodie|paint on/)) Object.assign(look, { top: 'hoodie', outer: 'none' })
  if (has(/campaign badge|clipboard|megaphone/)) Object.assign(look, { top: 'longsleeve' })
  if (has(/police|sergeant|detective|officer/) && !has(/gate officer/)) {
    Object.assign(look, { outer: has(/detective|raincoat/) ? 'coat' : 'jacket', outerColor: 0x1e2a44, pants: 0x1e2a44, topColor: 0xdfe6ee, top: 'shirt' })
    if (!has(/detective|raincoat|sergeant/)) look.hat = 'police'
  }
  if (has(/flat cap|baseball cap|\bcap\b/)) Object.assign(look, { hat: 'cap' })
  if (has(/beanie|fingerless gloves/)) Object.assign(look, { hat: 'beanie' })
  if (has(/shaved head|bald/)) look.hairStyle = 'bald'
  if (has(/moustache|beard/) && !look.woman) look.beard = true
  if (has(/glasses/)) look.glasses = true
  if (has(/huge|big|broad|boxer/)) look.build = 1.1
  if (has(/wiry|thin|lanky|young/)) look.build = Math.min(look.build, 0.95)
  return look
}

// --- The parts library -------------------------------------------------------------------

interface PartData { bone: string; slot: string; min: number[]; max: number[]; pos: string; nrm: string; idx: string }
interface Library { bones: Record<string, [number, number, number]>; parts: Record<string, PartData> }
const LIB = people as unknown as Library

interface Decoded { pos: Float32Array; nrm: Float32Array; idx: Uint16Array; bone: string; slot: string }
const decoded = new Map<string, Decoded>()

function bytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let index = 0; index < bin.length; index++) out[index] = bin.charCodeAt(index)
  return out
}

function partData(key: string): Decoded {
  let d = decoded.get(key)
  if (d) return d
  const p = LIB.parts[key]
  if (!p) throw new Error(`No body part ${key}`)
  const raw = bytes(p.pos)
  const q = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)
  const pos = new Float32Array(q.length)
  for (let index = 0; index < q.length; index++) {
    const a = index % 3
    pos[index] = p.min[a] + (q[index] / 65535) * (p.max[a] - p.min[a])
  }
  const n8 = new Int8Array(bytes(p.nrm).buffer)
  const nrm = new Float32Array(n8.length)
  for (let index = 0; index < n8.length; index++) nrm[index] = n8[index] / 127
  const ib = bytes(p.idx)
  const idx = new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2)
  d = { pos, nrm, idx, bone: p.bone, slot: p.slot }
  decoded.set(key, d)
  return d
}

/** One material for everyone: vertex colours, soft shading and a light rim so people stand out. */
export const personMaterial = (() => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        vec3 vd = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
        float rimF = pow(1.0 - saturate(dot(normal, vd)), 3.0);
        outgoingLight += vec3(1.0, 0.96, 0.9) * rimF * 0.14 * (0.5 + 0.5 * saturate(normal.y + 0.3));
      }
      #include <opaque_fragment>`,
    )
  }
  return m
})()

const shade = (colour: number, k: number) => new THREE.Color(colour).multiplyScalar(k).getHex()

function palette(look: Look): Record<string, number> {
  const sleeve = look.outer === 'jacket' || look.outer === 'coat' || look.outer === 'suit' ? look.outerColor : look.topColor
  return {
    skin: look.skin, skinDark: shade(look.skin, 0.88),
    blush: new THREE.Color(look.skin).lerp(new THREE.Color(0xd8706a), 0.16).getHex(),
    hair: look.hair, hairDark: shade(look.hair, 0.78), beard: look.hair, eyes: look.eyes,
    top: look.topColor, topDark: shade(look.topColor, 0.78),
    sleeve, sleeveDark: shade(sleeve, 0.75),
    jacket: look.outerColor, jacketDark: shade(look.outerColor, 0.7),
    shirt: 0xf2f2f0, tie: look.outerColor === 0x6a1e3a ? 0x1e1e22 : 0x8a2a3a,
    pants: look.pants, pantsDark: shade(look.pants, 0.7), belt: 0x2a2018,
    shoes: look.shoes, shoesAccent: look.shoesAccent, sole: look.shoes === 0xf4f4f0 ? 0xdcdcd8 : 0xf2f2ee,
    apron: 0xf2efe6, hat: look.hat === 'police' ? 0x1e2a44 : look.hatColor, hatDark: shade(look.hat === 'police' ? 0x1e2a44 : look.hatColor, 0.6),
    glasses: 0x1a1a1e,
  }
}

const SIDES = ['L', 'R'] as const

function partsFor(look: Look): string[] {
  const k: string[] = []
  for (const s of SIDES) {
    k.push(`sneaker${s}`, `sneakerSole${s}`, `sneakerStripe${s}`, `hand${s}`)
    if (look.skirt) k.push(`thighSkin${s}`, `shinSkin${s}`)
    else k.push(`thigh${s}`, `shin${s}`, `hem${s}`)
    const shortSleeves = look.top === 'tee' || look.top === 'scrubs'
    if (shortSleeves && (look.outer === 'none' || look.outer === 'apron' || look.outer === 'hivis')) k.push(`sleeveShort${s}`, `upperSkin${s}`, `foreSkin${s}`)
    else k.push(`shoulder${s}`, `upper${s}`, `fore${s}`, `cuff${s}`)
  }
  k.push(look.woman ? 'torsoWoman' : 'torsoMan', look.woman ? 'hipsWoman' : 'hipsMan')
  if (look.skirt) k.push('skirt')
  if (!look.woman) k.push('beltMan')
  if (look.top === 'scrubs') k.push('vneck')
  else if (look.top === 'hoodie') k.push('hood', 'hoodPocket', 'cord-1', 'cord1')
  else if (look.top === 'shirt' && look.outer === 'suit') k.push('shirtFront', 'tie')
  else k.push('crew')
  if (look.outer === 'jacket') k.push('jacket', 'jacketCollar', 'zip-1', 'zip1')
  if (look.outer === 'coat') k.push('coatLong', 'jacketCollar')
  if (look.outer === 'suit') k.push('jacket', 'lapel-1', 'lapel1')
  if (look.outer === 'hivis') k.push('hivis', 'hivisStrips')
  if (look.outer === 'apron') k.push('apron')
  k.push('neck', 'skull', 'jaw', 'nose', 'mouth')
  for (const s of ['-1', '1']) k.push(`ear${s}`, `sclera${s}`, `iris${s}`, `pupil${s}`, `glint${s}`, `lid${s}`, `brow${s}`, `cheek${s}`)
  const hair: Record<HairStyle, string> = { short: 'hairShort', buzz: 'hairBuzz', long: 'hairLong', bun: 'hairBun', pony: 'hairPony', curls: 'hairCurls', bald: 'hairBald' }
  if (look.hat === 'none' || look.hairStyle === 'long' || look.hairStyle === 'pony' || look.hairStyle === 'bald') k.push(hair[look.hairStyle])
  if (look.beard) k.push('beard', 'moustache')
  if (look.glasses) k.push('glasses')
  const hats: Record<HatKind, string[]> = { none: [], cap: ['cap', 'capPeak'], beanie: ['beanie', 'beanieBand'], police: ['policeCap', 'policeBand', 'policePeak'] }
  k.push(...hats[look.hat])
  return k
}

function boneGeometry(keys: string[], colours: Record<string, number>, sx: number): THREE.BufferGeometry {
  const ds = keys.map((key) => partData(key))
  const nv = ds.reduce((sum, d) => sum + d.pos.length / 3, 0)
  const ni = ds.reduce((sum, d) => sum + d.idx.length, 0)
  const pos = new Float32Array(nv * 3)
  const nrm = new Float32Array(nv * 3)
  const col = new Float32Array(nv * 3)
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
  const c = new THREE.Color()
  let vo = 0
  let io = 0
  for (const d of ds) {
    c.setHex(d.slot.startsWith('#') ? parseInt(d.slot.slice(1), 16) : colours[d.slot] ?? 0xff00ff, THREE.SRGBColorSpace)
    const n = d.pos.length / 3
    for (let index = 0; index < n; index++) {
      const o = (vo + index) * 3
      pos[o] = d.pos[index * 3] * sx
      pos[o + 1] = d.pos[index * 3 + 1]
      pos[o + 2] = d.pos[index * 3 + 2] * sx
      nrm[o] = d.nrm[index * 3]
      nrm[o + 1] = d.nrm[index * 3 + 1]
      nrm[o + 2] = d.nrm[index * 3 + 2]
      col[o] = c.r
      col[o + 1] = c.g
      col[o + 2] = c.b
    }
    for (let index = 0; index < d.idx.length; index++) idx[io + index] = d.idx[index] + vo
    vo += n
    io += d.idx.length
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeBoundingSphere()
  return g
}

/** A person about 1.6 tall, feet at y = 0, facing +z. About ten draw calls, whatever they wear. */
export function createCharacter(look: Look): Rig {
  const s = look.build
  const colours = palette(look)
  const byBone = new Map<string, string[]>()
  for (const key of partsFor(look)) {
    const bone = partData(key).bone
    const list = byBone.get(bone) ?? []
    list.push(key)
    byBone.set(bone, list)
  }
  const groups: Record<string, THREE.Group> = {}
  const B = LIB.bones
  for (const name of Object.keys(B)) {
    const g = new THREE.Group()
    g.name = name
    groups[name] = g
  }
  const at = (name: string, parent: string) => {
    const p = B[name]
    const q = B[parent]
    groups[name].position.set((p[0] - q[0]) * (name.startsWith('arm') ? s : 1), p[1] - q[1], p[2] - q[2])
  }
  const root = new THREE.Group()
  const body = groups.body
  root.add(body)
  for (const name of ['head', 'legL', 'legR', 'armL', 'armR']) {
    at(name, 'body')
    body.add(groups[name])
  }
  for (const [name, parent] of [['shinL', 'legL'], ['shinR', 'legR'], ['foreL', 'armL'], ['foreR', 'armR']] as const) {
    at(name, parent)
    groups[parent].add(groups[name])
  }
  for (const [bone, keys] of byBone) {
    const mesh = new THREE.Mesh(boneGeometry(keys, colours, bone === 'body' ? s : 1), personMaterial)
    mesh.castShadow = true
    groups[bone].add(mesh)
  }
  // Heads a touch big, toy-like, so faces read from the street camera.
  groups.head.scale.setScalar(1.14)
  if (look.old) {
    body.rotation.x = 0.06
    groups.head.rotation.x = 0.08
  }
  return {
    root, body, head: groups.head,
    legL: groups.legL, legR: groups.legR, shinL: groups.shinL, shinR: groups.shinR,
    armL: groups.armL, armR: groups.armR, foreL: groups.foreL, foreR: groups.foreR,
  }
}

/** Walk and idle. `stride` 0 = standing, 1 = walking. */
export function animateRig(rig: Rig, phase: number, stride: number, t: number): void {
  const sw = Math.sin(phase)
  const swing = sw * 0.6 * stride
  rig.legL.rotation.x = swing
  rig.legR.rotation.x = -swing
  rig.shinL.rotation.x = Math.max(0, -Math.cos(phase)) * 0.8 * stride + 0.04
  rig.shinR.rotation.x = Math.max(0, Math.cos(phase)) * 0.8 * stride + 0.04
  rig.armL.rotation.x = -swing * 0.75
  rig.armR.rotation.x = swing * 0.75
  rig.armL.rotation.z = -0.07
  rig.armR.rotation.z = 0.07
  rig.foreL.rotation.x = -0.18 - Math.max(0, -sw) * 0.35 * stride
  rig.foreR.rotation.x = -0.18 - Math.max(0, sw) * 0.35 * stride
  const breathe = Math.sin(t * 1.8) * 0.012 * (1 - stride)
  rig.body.position.y = Math.abs(Math.cos(phase)) * 0.035 * stride + breathe
  rig.body.rotation.y = Math.sin(phase) * 0.06 * stride
  rig.head.rotation.y = Math.sin(t * 0.5) * 0.15 * (1 - stride)
}

/** A fighting stance: fists up. Mixed on top of the idle pose. */
export function poseGuard(rig: Rig): void {
  rig.armL.rotation.x = -0.9
  rig.armR.rotation.x = -0.8
  rig.foreL.rotation.x = -1.5
  rig.foreR.rotation.x = -1.6
}

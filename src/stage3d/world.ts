// A place in 3D: floors, walls and building fronts, furniture and street things,
// built from the same tile map the rules use. Everything static is merged into a
// few meshes: one flat-shaded vertex-coloured mesh, one that glows at night
// (windows, lamps, screens) and one for glass.

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { isWalkable, parseMap, type Tile } from '../engine/map'
import type { Location, SceneObject } from '../engine/types'
import { floorTexture } from './textures'
import { buildingType } from '../engine/city'

export const OUTDOOR = new Set(['alley', 'street', 'square', 'rooftop', 'park'])

type MaterialKey = 'solid' | 'glow' | 'glass'

class Builder {
  private parts: Record<MaterialKey, THREE.BufferGeometry[]> = { solid: [], glow: [], glass: [] }
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()

  add(geometry: THREE.BufferGeometry, colour: number, x: number, y: number, z: number, rotY = 0, mat: MaterialKey = 'solid', rotX = 0, rotZ = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    this.e.set(rotX, rotY, rotZ)
    this.q.setFromEuler(this.e)
    this.m.compose(this.v.set(x, y, z), this.q, this.s.set(1, 1, 1))
    g.applyMatrix4(this.m)
    const c = new THREE.Color().setHex(colour, THREE.SRGBColorSpace)
    const n = g.getAttribute('position').count
    const col = new Float32Array(n * 3)
    for (let index = 0; index < n; index++) {
      col[index * 3] = c.r
      col[index * 3 + 1] = c.g
      col[index * 3 + 2] = c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    this.parts[mat].push(g)
  }

  /** A box standing on y (its bottom at y). */
  box(w: number, h: number, d: number, colour: number, x: number, y: number, z: number, rotY = 0, mat: MaterialKey = 'solid') {
    this.add(new THREE.BoxGeometry(w, h, d), colour, x, y + h / 2, z, rotY, mat)
  }

  cyl(rTop: number, rBottom: number, h: number, colour: number, x: number, y: number, z: number, segments = 8, mat: MaterialKey = 'solid') {
    this.add(new THREE.CylinderGeometry(rTop, rBottom, h, segments), colour, x, y + h / 2, z, 0, mat)
  }

  ball(r: number, colour: number, x: number, y: number, z: number, detail = 0, mat: MaterialKey = 'solid', sy = 1) {
    const g = new THREE.IcosahedronGeometry(r, detail)
    if (sy !== 1) g.scale(1, sy, 1)
    this.add(g, colour, x, y, z, 0, mat)
  }

  build(materials: Record<MaterialKey, THREE.Material>): THREE.Group {
    const group = new THREE.Group()
    for (const key of Object.keys(this.parts) as MaterialKey[]) {
      if (!this.parts[key].length) continue
      const merged = mergeGeometries(this.parts[key], false)
      if (!merged) continue
      merged.computeVertexNormals()
      const mesh = new THREE.Mesh(merged, materials[key])
      mesh.castShadow = key !== 'glass'
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

// --- Colours -------------------------------------------------------------------------------

const FACADES = [0xf2a68c, 0x9fd8c8, 0xf4d58a, 0x9cc4ec, 0xc8b4e4, 0xf0e4cc, 0xe88a7a, 0xa8d898, 0xf6c0a0]
const AWNINGS = [0xe84a5a, 0x2e9a8e, 0xf2b630, 0x3a6ad8, 0x8a4ac8, 0x2e2e36]
const CAR_PAINT = [0xe8483e, 0x3a7ae8, 0xf4f2ec, 0xf2c030, 0x3aa87a, 0x2e3038, 0x9aa4b0]

interface Palette {
  floor: string
  wall: number
  trim: number
  wood: number
  accent: number
}

const INDOOR: Record<string, Palette> = {
  bar: { floor: 'planksWarm', wall: 0xc86848, trim: 0x5a3a26, wood: 0x8a5634, accent: 0x2e9a8e },
  apartment: { floor: 'planksLight', wall: 0xf2e6d4, trim: 0xb89a7a, wood: 0xc49a6a, accent: 0x5a8ad8 },
  office: { floor: 'carpet', wall: 0xe8ecf0, trim: 0x8a96a6, wood: 0xd8d2c4, accent: 0x3a7ae8 },
  warehouse: { floor: 'concrete', wall: 0x8aa0b4, trim: 0x4a5664, wood: 0xc49a5a, accent: 0xf2b630 },
  shop: { floor: 'tilesCream', wall: 0xf8f4ea, trim: 0x2e9a8e, wood: 0xd8b07a, accent: 0xe84a5a },
  subway: { floor: 'tilesSubway', wall: 0xf0ecdc, trim: 0x2e8a5a, wood: 0x8a6a4a, accent: 0xf2c030 },
  car_park: { floor: 'concrete', wall: 0xc8c4b8, trim: 0xf2c030, wood: 0x8a8a8a, accent: 0x3a6ad8 },
  clinic: { floor: 'tilesMint', wall: 0xf4f8f8, trim: 0x5ab4b0, wood: 0xe8e4dc, accent: 0x3a9aa0 },
  other: { floor: 'tilesWhite', wall: 0xe4dcd0, trim: 0x8a7a6a, wood: 0xb08a5a, accent: 0xe8664a },
  mansion: { floor: 'planksWarm', wall: 0xf4ecdc, trim: 0x2e5a3a, wood: 0x6a4028, accent: 0x8a2a3a },
}

const OUTSIDE: Record<string, Palette> = {
  street: { floor: 'pavement', wall: 0xf2a68c, trim: 0x8a8a8a, wood: 0x8a5634, accent: 0xe84a5a },
  square: { floor: 'pavement', wall: 0x9fd8c8, trim: 0x8a8a8a, wood: 0x8a5634, accent: 0x2e9a8e },
  alley: { floor: 'concrete', wall: 0xc89a7a, trim: 0x6a5a4a, wood: 0x8a6a4a, accent: 0xf2b630 },
  rooftop: { floor: 'roof', wall: 0xd8d4cc, trim: 0x8a8a8a, wood: 0xa87a4a, accent: 0x3a7ae8 },
  park: { floor: 'path', wall: 0x8ac06a, trim: 0x6a8a4a, wood: 0x9a6a3a, accent: 0xe84a5a },
}

export function paletteFor(kind: string): Palette {
  return OUTSIDE[kind] ?? INDOOR[kind] ?? INDOOR.other
}

// --- Building it ---------------------------------------------------------------------------

export interface BuiltPlace {
  group: THREE.Group
  /** Where night lights go: lamp posts, ceiling lights, neon. */
  lights: { x: number; y: number; z: number; colour: number; outdoor: boolean }[]
  /** Glowing things (windows, screens): brighter at night. */
  glow: THREE.MeshStandardMaterial
  /** Shop signs: lit at night. */
  signs: THREE.MeshStandardMaterial[]
  /** Water surfaces, animated. */
  water: THREE.Texture | null
  outdoor: boolean
  width: number
  height: number
}

/** A building behind one of a street's doors. */
export interface LotInfo {
  x: number
  y: number
  name: string
  type: string
}

export function buildPlace(here: Location, lots: LotInfo[] = []): BuiltPlace {
  const map = parseMap(here.map.rows)
  // A small shop is furnished like a big one.
  const kind = here.kind === 'shop_small' ? 'shop' : here.kind === 'mansion' || here.kind === 'mansion_upper' ? 'apartment' : here.kind
  const outdoor = OUTDOOR.has(kind)
  const pal = paletteFor(here.kind === 'mansion' || here.kind === 'mansion_upper' ? 'mansion' : kind)
  const b = new Builder()
  const seed = hash(here.id)
  const lights: BuiltPlace['lights'] = []
  const W = map.width
  const H = map.height

  const tileAt = (x: number, y: number): Tile => {
    const tile = map.tiles[y]?.[x] ?? 'void'
    if (tile !== 'door') return tile
    return isWalkable(here, { x, y }) ? 'floor' : kind === 'park' ? 'grass' : 'wall'
  }
  const isDoorway = (x: number, y: number) => map.tiles[y]?.[x] === 'door' && isWalkable(here, { x, y })
  const open = (t: Tile) => t !== 'wall' && t !== 'void'
  const grid = (kind === 'street' || kind === 'square') && lots.length > 0
  const roadAt = (x: number, y: number) => map.tiles[y]?.[x] === 'road'
  const roadDoor = (x: number, y: number) => map.tiles[y]?.[x] === 'door' && (roadAt(x - 1, y) || roadAt(x + 1, y) || roadAt(x, y - 1) || roadAt(x, y + 1))
  const signs: THREE.MeshStandardMaterial[] = []
  const objectAt = new Map<string, SceneObject>()
  for (const object of here.objects) if (object.pos) objectAt.set(`${object.pos.x},${object.pos.y}`, object)

  // Floors: one textured mesh per kind of ground.
  const floors = new Map<string, THREE.BufferGeometry[]>()
  const floorQuad = (name: string, x: number, y: number, h = 0) => {
    const g = new THREE.PlaneGeometry(1, 1)
    g.rotateX(-Math.PI / 2)
    g.translate(x + 0.5, h, y + 0.5)
    const list = floors.get(name) ?? []
    list.push(g)
    floors.set(name, list)
  }
  // In a park, only the long footpaths are paved: lone standing spots stay grass.
  const onPath = (x: number, y: number) => {
    const paved = (px: number, py: number) => tileAt(px, py) === 'floor' || isDoorway(px, py) || tileAt(px, py) === 'block'
    return (paved(x - 1, y) && paved(x + 1, y)) || (paved(x, y - 1) && paved(x, y + 1))
  }
  const roadName = kind === 'subway' ? 'track' : 'asphalt'
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tileAt(x, y)
      if (t === 'void') {
        if (outdoor && kind !== 'rooftop') floorQuad(kind === 'park' ? 'grass' : 'pavement', x, y)
        continue
      }
      if (t === 'road' || (roadDoor(x, y) && kind !== 'square')) floorQuad(roadName, x, y, kind === 'subway' ? -0.35 : -0.04)
      else if (t === 'grass') floorQuad('grass', x, y)
      else if (t === 'water') floorQuad('water', x, y, -0.12)
      else if (t === 'pillar' && kind === 'park') floorQuad('grass', x, y)
      else if (t === 'fixture' && kind === 'park' && tileAt(x, y - 1) === 'grass') floorQuad('grass', x, y)
      else if (t === 'fixture' && tileAt(x - 1, y) === 'road' && tileAt(x + 1, y) === 'road') floorQuad(roadName, x, y, -0.04)
      else if (kind === 'park' && t === 'floor' && !onPath(x, y)) floorQuad('grass', x, y)
      else floorQuad(pal.floor, x, y)
    }
  }
  // Outdoors, the ground carries on past the map's edge.
  if (outdoor && kind !== 'rooftop') {
    for (let y = -4; y < H + 4; y++) {
      for (let x = -6; x < W + 6; x++) {
        if (x >= 0 && x < W && y >= 0 && y < H) continue
        // Roads that leave the map carry on out of sight, so the grid reads as a grid.
        const edge = x < 0 ? [0, y] : x >= W ? [W - 1, y] : y < 0 ? [x, 0] : [x, H - 1]
        const inside = x >= 0 && x < W || y >= 0 && y < H
        const roadOut = inside && (roadAt(edge[0], edge[1]) || roadDoor(edge[0], edge[1]))
        floorQuad(roadOut ? 'asphalt' : kind === 'park' ? 'grass' : 'pavement', x, y, roadOut ? -0.04 : 0)
      }
    }
  }
  if (kind === 'rooftop') {
    // The city below, a long way down.
    b.box(W + 12, 0.1, H + 8, 0x6a7890, W / 2, -3.2, H / 2)
  }

  // Kerbs and lane lines along roads.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (tileAt(x, y) !== 'road') continue
      const above = tileAt(x, y - 1)
      const below = tileAt(x, y + 1)
      if (kind === 'subway') {
        // Rails.
        if (above !== 'road') {
          b.box(1, 0.06, 0.06, 0x9aa0a8, x + 0.5, -0.33, y + 0.85)
        } else {
          b.box(1, 0.06, 0.06, 0x9aa0a8, x + 0.5, -0.33, y + 0.15)
        }
        continue
      }
      const roadish = (t: Tile, tx: number, ty: number) => t === 'road' || t === 'fixture' || roadDoor(tx, ty)
      const left = tileAt(x - 1, y)
      const right = tileAt(x + 1, y)
      if (!roadish(above, x, y - 1) && above !== 'void') b.box(1, 0.08, 0.12, 0xb8b4ac, x + 0.5, -0.04, y + 0.06)
      if (!roadish(below, x, y + 1) && below !== 'void') b.box(1, 0.08, 0.12, 0xb8b4ac, x + 0.5, -0.04, y + 0.94)
      if (!roadish(left, x - 1, y) && left !== 'void') b.box(0.12, 0.08, 1, 0xb8b4ac, x + 0.06, -0.04, y + 0.5)
      if (!roadish(right, x + 1, y) && right !== 'void') b.box(0.12, 0.08, 1, 0xb8b4ac, x + 0.94, -0.04, y + 0.5)
      // Which way the road runs here: along its longer stretch. Both ways at a junction.
      const runH = (tx: number, ty: number) => { let n = 0; for (let k = tx; roadAt(k, ty); k--) n++; for (let k = tx + 1; roadAt(k, ty); k++) n++; return n }
      const runV = (tx: number, ty: number) => { let n = 0; for (let k = ty; roadAt(tx, k); k--) n++; for (let k = ty + 1; roadAt(tx, k); k++) n++; return n }
      const isJunction = (tx: number, ty: number) => roadAt(tx, ty) && runH(tx, ty) > 2 && runV(tx, ty) > 2
      if (isJunction(x, y)) continue
      const eastWest = runH(x, y) > runV(x, y)
      // Centre lines: dashed white along a street, between its two lanes.
      if (eastWest) {
        let up = 0
        let down = 0
        for (let yy = y; roadAt(x, yy); yy--) up++
        for (let yy = y + 1; roadAt(x, yy); yy++) down++
        if (up === down && x % 2 === 0) b.box(0.6, 0.012, 0.08, 0xf4f0e0, x + 0.5, -0.035, y + 1)
        if (grid && (isJunction(x + 1, y) || isJunction(x - 1, y))) for (let k = 0; k < 4; k++) b.box(0.8, 0.012, 0.13, 0xf4f4f0, x + 0.5, -0.035, y + 0.14 + k * 0.24)
      } else {
        let leftRun = 0
        let rightRun = 0
        for (let xx = x; roadAt(xx, y); xx--) leftRun++
        for (let xx = x + 1; roadAt(xx, y); xx++) rightRun++
        if (leftRun === rightRun && y % 2 === 0) b.box(0.08, 0.012, 0.6, 0xf4f0e0, x + 1, -0.035, y + 0.5)
        if (grid && (isJunction(x, y + 1) || isJunction(x, y - 1))) for (let k = 0; k < 4; k++) b.box(0.13, 0.012, 0.8, 0xf4f4f0, x + 0.14 + k * 0.24, -0.035, y + 0.5)
      }
    }
  }

  // Walls. The far (north) side stands tall, the near side is cut away low so
  // nothing hides behind it. Outside, tall walls are building fronts.
  const wallRuns: { y: number; x0: number; x1: number }[] = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (tileAt(x, y) !== 'wall' || grid) continue
      const south = tileAt(x, y + 1)
      const north = tileAt(x, y - 1)
      const tall = open(south) && !open(north)
      if (tall) {
        const last = wallRuns[wallRuns.length - 1]
        if (last && last.y === y && last.x1 === x - 1) last.x1 = x
        else wallRuns.push({ y, x0: x, x1: x })
        continue
      }
      const partition = open(south) && open(north)
      const h = partition ? 0.62 : 0.24
      const colour = outdoor ? (kind === 'park' ? 0x6aa85a : 0xb8aa98) : pal.wall
      b.box(1, h, 1, colour, x + 0.5, 0, y + 0.5)
      b.box(1.02, 0.05, 1.02, outdoor ? 0xd8d0c4 : new THREE.Color(pal.wall).multiplyScalar(0.82).getHex(), x + 0.5, h, y + 0.5)
    }
  }
  // Tall walls include doorways in the same row, so a facade runs through them.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!isDoorway(x, y) || open(tileAt(x, y - 1)) || grid || roadDoor(x, y)) continue
      const run = wallRuns.find((r) => r.y === y && (r.x1 === x - 1 || r.x0 === x + 1))
      if (run) {
        if (run.x1 === x - 1) run.x1 = x
        else run.x0 = x
      } else wallRuns.push({ y, x0: x, x1: x })
    }
  }
  // Join runs that the doorway extension made touch.
  wallRuns.sort((a, c) => a.y - c.y || a.x0 - c.x0)
  for (let index = wallRuns.length - 1; index > 0; index--) {
    const a = wallRuns[index - 1]
    const c = wallRuns[index]
    if (a.y === c.y && a.x1 + 1 >= c.x0) {
      a.x1 = Math.max(a.x1, c.x1)
      wallRuns.splice(index, 1)
    }
  }

  if (grid) buildLots(b, map.tiles, lots, isDoorway, lights, signs, W, H)
  for (const run of wallRuns) {
    if (kind === 'park') continue
    if (outdoor && kind !== 'rooftop') buildFacades(b, run, seed, isDoorway, lights, kind)
    else buildInnerWall(b, run, pal, seed, isDoorway, kind, lights)
  }

  // Doorways in side and near walls: a frame and a mat.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!isDoorway(x, y) || !open(tileAt(x, y - 1)) && wallRuns.some((r) => r.y === y && r.x0 <= x && r.x1 >= x)) continue
      if (kind === 'park' || grid || roadDoor(x, y)) continue
      const sideways = !open(tileAt(x, y - 1)) || !open(tileAt(x, y + 1)) ? false : true
      if (sideways) {
        b.box(0.1, 0.5, 0.1, pal.trim, x + 0.5, 0, y + 0.06)
        b.box(0.1, 0.5, 0.1, pal.trim, x + 0.5, 0, y + 0.94)
      } else {
        b.box(0.1, 0.5, 0.1, pal.trim, x + 0.06, 0, y + 0.5)
        b.box(0.1, 0.5, 0.1, pal.trim, x + 0.94, 0, y + 0.5)
      }
      b.box(0.7, 0.015, 0.7, 0x3a3a40, x + 0.5, 0, y + 0.5)
    }
  }

  // Furniture made of blocks: grouped into pieces first (two tables side by side
  // are one bigger table; a 2×2 block in a car park is one car).
  const seen = new Set<string>()
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (tileAt(x, y) !== 'block' || seen.has(`${x},${y}`)) continue
      const cells: [number, number][] = []
      const stack: [number, number][] = [[x, y]]
      seen.add(`${x},${y}`)
      while (stack.length) {
        const [cx, cy] = stack.pop()!
        cells.push([cx, cy])
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx
          const ny = cy + dy
          if (tileAt(nx, ny) === 'block' && !seen.has(`${nx},${ny}`)) {
            seen.add(`${nx},${ny}`)
            stack.push([nx, ny])
          }
        }
      }
      const xs = cells.map((c) => c[0])
      const ys = cells.map((c) => c[1])
      const x0 = Math.min(...xs)
      const y0 = Math.min(...ys)
      const w = Math.max(...xs) - x0 + 1
      const d = Math.max(...ys) - y0 + 1
      buildBlock(b, kind, pal, x0 + w / 2, y0 + d / 2, w, d, hash(`${here.id}${x0},${y0}`))
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tileAt(x, y)
      const cx = x + 0.5
      const cz = y + 0.5
      const r = hash(`${here.id}:${x},${y}`)
      if (t === 'pillar') {
        if (outdoor) tree(b, cx, cz, r, kind !== 'park' && kind !== 'square')
        else if (kind === 'subway') {
          b.box(0.5, 2.2, 0.5, 0xf0ecdc, cx, 0, cz)
          b.box(0.54, 0.3, 0.54, 0x2e8a5a, cx, 0, cz)
        } else b.box(0.42, 2, 0.42, kind === 'warehouse' ? 0x3a6ad8 : 0xd8d4cc, cx, 0, cz)
      } else if (t === 'counter') counter(b, kind, pal, x, y, tileAt)
      else if (t === 'fixture') {
        const object = objectAt.get(`${x},${y}`)
        const onRoad = tileAt(x - 1, y) === 'road' && tileAt(x + 1, y) === 'road'
        fixture(b, object?.name ?? '', pal, cx, cz, r, onRoad, lights, tileAt(x, y - 1) === 'wall' || tileAt(x, y - 1) === 'void')
      }
    }
  }

  // Traffic lights on the corners of a crossroads, and a street name sign.
  if (grid && kind === 'street') {
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (tileAt(x, y) === 'road' || tileAt(x, y) === 'wall') continue
        const diagonalJunction = [[1, 1], [-1, 1], [1, -1], [-1, -1]].find(([dx, dy]) => roadAt(x + dx, y + dy) && roadAt(x + dx, y) && roadAt(x, y + dy))
        if (!diagonalJunction) continue
        const [dx, dy] = diagonalJunction
        const px = x + 0.5 + dx * 0.4
        const pz = y + 0.5 + dy * 0.4
        b.cyl(0.04, 0.05, 1.5, 0x2e3440, px, 0, pz, 6)
        b.box(0.16, 0.42, 0.14, 0x1e2228, px, 1.3, pz)
        b.ball(0.045, 0xff4a3a, px, 1.62, pz + 0.08, 0, 'glow')
        b.ball(0.045, 0x4ae86a, px, 1.38, pz + 0.08, 0, 'glow')
      }
    }
    const signText = here.name
    const corner = { x: 8.1, z: 3.95 }
    b.cyl(0.035, 0.04, 1.9, 0x2e3440, corner.x, 0, corner.z, 6)
    signMeshes.push(textPlane(signText, 1.3, 0.24, 0x2e7a4a, 0xffffff, corner.x - 0.7, 1.82, corner.z + 0.03, 0, signs))
  }

  // Street furniture: lamps along the pavement, benches and bins.
  if (outdoor && kind !== 'park') {
    for (let y = 0; y < H; y++) {
      for (let x = 2; x < W - 1; x += 6) {
        const t = tileAt(x, y)
        const kerb = t === 'floor' && (tileAt(x, y + 1) === 'road' || tileAt(x, y - 1) === 'road')
        const roomy = kind !== 'street' && t === 'floor' && (y === 2 || y === H - 3) && x % 12 === 2
        if (!kerb && !roomy) continue
        const dz = tileAt(x, y + 1) === 'road' ? 0.42 : tileAt(x, y - 1) === 'road' ? -0.42 : 0
        lampPost(b, x + 0.5, y + 0.5 + dz, lights)
      }
    }
  } else if (kind === 'park') {
    for (const [x, y] of [[8, 3], [11, 6], [8, 10]] as const) if (tileAt(x, y) !== 'void') lampPost(b, x + 0.5, y + 0.5, lights)
  } else {
    // Ceiling lights: shown as lamp shades along the back wall, lit at night.
    for (let x = 3; x < W - 2; x += 6) lights.push({ x: x + 0.5, y: 2.4, z: H / 2, colour: 0xffd8a0, outdoor: false })
  }

  const glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.2, flatShading: true })
  // Emissive takes the vertex colour.
  glow.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb;',
    )
  }
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true })
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45 })
  const group = b.build({ solid, glow, glass })

  let water: THREE.Texture | null = null
  for (const [name, list] of floors) {
    const merged = mergeGeometries(list, false)
    if (!merged) continue
    let texture = floorTexture(name)
    if (name === 'water') {
      texture = texture.clone()
      texture.needsUpdate = true
      water = texture
    }
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ map: texture, roughness: name === 'water' ? 0.15 : 0.92 }))
    mesh.receiveShadow = true
    group.add(mesh)
  }
  for (const mesh of signMeshes.splice(0)) group.add(mesh)
  return { group, lights, glow, water, signs, outdoor, width: W, height: H }
}

// --- Text on signs ---------------------------------------------------------------------------

const signMeshes: THREE.Mesh[] = []
const signCache = new Map<string, THREE.Texture>()

function signTexture(text: string, bg: number, fg: number): THREE.Texture {
  const key = `${text}|${bg}|${fg}`
  const hit = signCache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const g = canvas.getContext('2d')!
  g.fillStyle = `#${new THREE.Color(bg).getHexString()}`
  g.fillRect(0, 0, 512, 96)
  g.fillStyle = `#${new THREE.Color(fg).getHexString()}`
  let size = 60
  g.font = `700 ${size}px system-ui, sans-serif`
  while (g.measureText(text).width > 480 && size > 22) {
    size -= 2
    g.font = `700 ${size}px system-ui, sans-serif`
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 256, 50)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  signCache.set(key, texture)
  return texture
}

/** A flat sign with text, standing up (flat = false) or lying on a roof. */
function textPlane(text: string, w: number, h: number, bg: number, fg: number, x: number, y: number, z: number, rotX: number, signs: THREE.MeshStandardMaterial[]): THREE.Mesh {
  const map = signTexture(text, bg, fg)
  const material = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.15, roughness: 0.6 })
  signs.push(material)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material)
  mesh.position.set(x, y, z)
  mesh.rotation.x = rotX
  return mesh
}

// --- Buildings along a street ------------------------------------------------------------

const SHOPFRONTS = new Set(['bar', 'cafe', 'diner', 'grocer', 'laundromat', 'pharmacy', 'club', 'theatre', 'clinic'])
const STOREYS: Record<string, number> = { tower: 6, flats: 4, office: 4, motel: 2, house: 2, police: 3, theatre: 3 }

/**
 * Every building on a street: those on the far side as full fronts with their
 * name over the door, those on the near side as roofs (the camera looks over
 * them) with their name painted on top.
 */
function buildLots(b: Builder, tiles: Tile[][], lots: LotInfo[], isDoorway: (x: number, y: number) => boolean, lights: BuiltPlace['lights'], signs: THREE.MeshStandardMaterial[], W: number, H: number) {
  const solid = (x: number, y: number) => tiles[y]?.[x] === 'wall' || (tiles[y]?.[x] === 'door' && lots.some((lot) => lot.x === x && lot.y === y)) || (tiles[y]?.[x] === 'door' && !isDoorway(x, y) && !['road'].includes(tiles[y + 1]?.[x] ?? '') )
  const seen = new Set<string>()
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!solid(x, y) || seen.has(`${x},${y}`)) continue
      // One block of buildings.
      const cells: [number, number][] = []
      const stack: [number, number][] = [[x, y]]
      seen.add(`${x},${y}`)
      while (stack.length) {
        const [cx, cy] = stack.pop()!
        cells.push([cx, cy])
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx
          const ny = cy + dy
          if (solid(nx, ny) && !seen.has(`${nx},${ny}`)) {
            seen.add(`${nx},${ny}`)
            stack.push([nx, ny])
          }
        }
      }
      const x0 = Math.min(...cells.map((c) => c[0]))
      const x1 = Math.max(...cells.map((c) => c[0]))
      const y0 = Math.min(...cells.map((c) => c[1]))
      const y1 = Math.max(...cells.map((c) => c[1]))
      const here = lots.filter((lot) => lot.x >= x0 && lot.x <= x1 && lot.y >= y0 && lot.y <= y1).sort((a, c) => a.x - c.x)
      // Split the block between its doors, halfway between neighbours.
      const parts = here.length ? here.map((lot, index) => {
        const from = index === 0 ? x0 : Math.floor((here[index - 1].x + lot.x) / 2) + 1
        const to = index === here.length - 1 ? x1 : Math.floor((lot.x + here[index + 1].x) / 2)
        return { lot, from, to }
      }) : [{ lot: null, from: x0, to: x1 }]
      for (const part of parts) {
        const frontSouth = !part.lot || part.lot.y === y1
        if (frontSouth) facade(b, part.lot, part.from, part.to, y0, y1, isDoorway, lights, signs)
        else roof(b, part.lot!, part.from, part.to, y0, y1, isDoorway, signs)
      }
    }
  }
}

function facade(b: Builder, lot: LotInfo | null, x0: number, x1: number, y0: number, y1: number, isDoorway: (x: number, y: number) => boolean, lights: BuiltPlace['lights'], signs: THREE.MeshStandardMaterial[]) {
  const type = buildingType(lot?.type)
  const w = x1 - x0 + 1
  const cx = x0 + w / 2
  const z = y1 + 1
  const typeId = type?.id ?? 'flats'
  const colour = type?.colour ?? 0xd8d0c4
  const awning = type?.awning ?? 0x6a6a6a
  const storeys = STOREYS[typeId] ?? 3
  const h = 1.5 + storeys * 1.05
  const depth = y1 - y0 + 2
  const dark = new THREE.Color(colour).multiplyScalar(0.78).getHex()
  b.box(w, h, depth, colour, cx, 0, z - depth / 2)
  b.box(w + 0.06, 0.18, depth + 0.1, dark, cx, h, z - depth / 2)
  // Separation between neighbours.
  b.box(0.08, h, 0.08, dark, x0 + 0.04, 0, z + 0.02)
  // Upper floors.
  for (let s = 0; s < storeys; s++) {
    const wy = 1.85 + s * 1.05
    if (typeId === 'tower' || typeId === 'office') {
      b.box(w - 0.2, 0.7, 0.05, 0xbfe0f4, cx, wy - 0.05, z + 0.01, 0, 'glow')
      b.box(w - 0.1, 0.08, 0.1, 0xe8ecf0, cx, wy + 0.68, z + 0.03)
      continue
    }
    for (let k = 0; k < w; k++) {
      b.box(0.46, 0.6, 0.06, 0xffe2a8, x0 + k + 0.5, wy, z + 0.01, 0, 'glow')
      b.box(0.58, 0.07, 0.12, 0xf4f0e8, x0 + k + 0.5, wy - 0.04, z + 0.03)
      if ((k + s) % 3 === 1 && (typeId === 'flats' || typeId === 'house')) {
        b.box(0.6, 0.05, 0.3, 0x2e3440, x0 + k + 0.5, wy - 0.06, z + 0.15)
        b.box(0.6, 0.26, 0.03, 0x2e3440, x0 + k + 0.5, wy, z + 0.3)
      }
    }
  }
  // Ground floor.
  const doorX = lot ? lot.x : -1
  for (let k = 0; k < w; k++) {
    const tx = x0 + k
    if (tx === doorX && isDoorway(tx, y1)) {
      b.box(0.82, 1.2, 0.1, 0x2a2e36, tx + 0.5, 0, z - 0.03)
      b.box(0.6, 1.04, 0.04, typeId === 'empty' ? 0x6a6a6a : 0xffd890, tx + 0.5, 0.04, z + 0.03, 0, 'glow')
      continue
    }
    if (typeId === 'empty') {
      b.box(0.86, 0.96, 0.04, 0xf0ece4, tx + 0.5, 0.22, z + 0.02)
      b.add(new THREE.BoxGeometry(0.9, 0.08, 0.03), 0x8a6a4a, tx + 0.5, 0.7, z + 0.05, 0, 'solid', 0, 0.3)
    } else if (SHOPFRONTS.has(typeId) || typeId === 'office' || typeId === 'police' || typeId === 'tower') {
      b.box(0.9, 0.92, 0.04, 0xcfe8f4, tx + 0.5, 0.26, z + 0.02, 0, 'glow')
      b.box(0.98, 0.26, 0.14, new THREE.Color(colour).multiplyScalar(0.72).getHex(), tx + 0.5, 0, z + 0.02)
    } else if (typeId === 'workshop' || typeId === 'warehouse' || typeId === 'gym') {
      b.box(0.94, 1.2, 0.06, 0x9aa4ae, tx + 0.5, 0, z + 0.01)
      for (let r = 0; r < 6; r++) b.box(0.94, 0.02, 0.08, 0x7a8490, tx + 0.5, 0.12 + r * 0.19, z + 0.02)
    } else {
      b.box(0.5, 0.6, 0.05, 0xffe2a8, tx + 0.5, 0.5, z + 0.01, 0, 'glow')
      b.box(0.6, 0.07, 0.12, 0xf4f0e8, tx + 0.5, 0.46, z + 0.03)
    }
  }
  // Awning for shops; a small canopy over a home's door.
  if (SHOPFRONTS.has(typeId)) {
    for (let k = 0; k < w * 2; k++) b.add(new THREE.BoxGeometry(0.5, 0.04, 0.55), k % 2 ? awning : 0xf8f4ec, x0 + k * 0.5 + 0.25, 1.32, z + 0.22, 0, 'solid', 0.45)
  } else if (doorX >= 0) {
    b.box(1, 0.06, 0.4, awning, doorX + 0.5, 1.26, z + 0.18)
  }
  if (typeId === 'police') {
    b.box(0.2, 0.26, 0.2, 0x3a7ae8, (doorX >= 0 ? doorX : cx) + 0.5, 1.4, z + 0.2, 0, 'glow')
    lights.push({ x: doorX + 0.5, y: 1.5, z: z + 0.6, colour: 0x8ab0ff, outdoor: true })
  }
  if (typeId === 'pharmacy' || typeId === 'clinic') b.box(0.3, 0.3, 0.06, 0x3ae86a, x1 + 0.6 - 0.4, 1.55, z + 0.06, 0, 'glow')
  // The name over the shop.
  if (lot) {
    const sw = Math.min(w - 0.3, 3.4)
    signMeshes.push(textPlane(lot.name, sw, sw * 96 / 512 * 1.15, typeId === 'empty' ? 0xd8d4cc : awning, typeId === 'empty' ? 0x6a6a6a : 0xffffff, cx, 1.62, z + 0.08, 0, signs))
    lights.push({ x: cx, y: 1.6, z: z + 0.6, colour: 0xffe0b0, outdoor: true })
  }
}

function roof(b: Builder, lot: LotInfo, x0: number, x1: number, y0: number, y1: number, isDoorway: (x: number, y: number) => boolean, signs: THREE.MeshStandardMaterial[]) {
  const type = buildingType(lot.type)
  const typeId = type?.id ?? 'flats'
  const colour = type?.colour ?? 0xd8d0c4
  const awning = type?.awning ?? 0x6a6a6a
  const w = x1 - x0 + 1
  const cx = x0 + w / 2
  const h = 0.55
  const roofColour = new THREE.Color(colour).lerp(new THREE.Color(0x8a8e96), 0.45).getHex()
  // The front row, with a gap for the door; then the rest of the building.
  for (let x = x0; x <= x1; x++) {
    if (x === lot.x && isDoorway(x, y0)) {
      b.box(0.1, h, 0.1, colour, x + 0.06, 0, y0 + 0.5)
      b.box(0.1, h, 0.1, colour, x + 0.94, 0, y0 + 0.5)
      b.box(0.8, 0.015, 0.8, 0x3a3a40, x + 0.5, 0, y0 + 0.5)
      b.box(1, 0.05, 0.42, awning, x + 0.5, h + 0.05, y0 - 0.05)
      continue
    }
    b.box(1, h, 1, colour, x + 0.5, 0, y0 + 0.5)
    b.box(1, 0.04, 1, roofColour, x + 0.5, h, y0 + 0.5)
  }
  const depth = y1 - y0
  b.box(w, h, depth, colour, cx, 0, y0 + 1 + depth / 2)
  b.box(w - 0.12, 0.04, depth - 0.06, roofColour, cx, h, y0 + 1 + depth / 2)
  // A parapet round the roof.
  b.box(w, 0.1, 0.08, colour, cx, h, y0 + 0.04)
  b.box(w, 0.1, 0.08, colour, cx, h, y1 + 0.96)
  b.box(0.08, 0.1, y1 - y0 + 1, colour, x0 + 0.04, h, (y0 + y1 + 1) / 2)
  b.box(0.08, 0.1, y1 - y0 + 1, colour, x1 + 0.96, h, (y0 + y1 + 1) / 2)
  // Things on the roof.
  const r = hashLot(lot.name)
  b.box(0.6, 0.3, 0.5, 0xc8ccd0, x0 + 0.8 + (r % 2), h, y1 - 0.2)
  b.box(0.5, 0.04, 0.5, 0x9ad0f0, x1 - 0.6, h + 0.04, y0 + 2.3, 0, 'glass')
  if (typeId === 'flats' || typeId === 'house' || typeId === 'motel') b.cyl(0.28, 0.28, 0.5, 0x8a6a4a, x1 - 0.7, h, y1 - 0.3, 10)
  if (typeId === 'warehouse' || typeId === 'workshop') for (let k = 0; k < w - 1; k++) b.box(0.6, 0.12, depth - 0.6, 0xa8b0b8, x0 + 1 + k, h, y0 + 1 + depth / 2)
  // The name, painted large on the roof so it reads from the street camera.
  const sw = Math.min(w - 0.4, 3.4)
  signMeshes.push(textPlane(lot.name, sw, sw * 96 / 512 * 1.15, awning, 0xffffff, cx, h + 0.08, y0 + 2.1, -Math.PI / 2, signs))
}

function hashLot(text: string): number {
  return hash(text)
}

// --- Walls and fronts ---------------------------------------------------------------------

function buildFacades(
  b: Builder, run: { y: number; x0: number; x1: number }, seed: number,
  isDoorway: (x: number, y: number) => boolean, lights: BuiltPlace['lights'], kind: string,
) {
  // Split a long run into shopfronts three to six tiles wide.
  let x = run.x0
  let index = 0
  const z = run.y + 1
  while (x <= run.x1) {
    const left = run.x1 - x + 1
    let w = 3 + ((seed >>> (index * 3)) % 4)
    if (left - w < 3) w = left
    const r = hash(`${seed}:${x}`)
    const colour = kind === 'alley' ? [0xc89a7a, 0xb8a898, 0xa8b4bc][r % 3] : FACADES[r % FACADES.length]
    const awning = AWNINGS[(r >>> 4) % AWNINGS.length]
    const storeys = 2 + ((r >>> 8) % 3)
    const h = 1.5 + storeys * 1.1
    const cx = x + w / 2
    // Body, set back so its face lines up with the tile's south edge.
    b.box(w, h, 1, colour, cx, 0, z - 0.5)
    b.box(w + 0.06, 0.16, 1.1, new THREE.Color(colour).multiplyScalar(0.8).getHex(), cx, h, z - 0.5)
    b.box(w, 0.12, 0.1, 0xf4f0e8, cx, 1.5, z + 0.03)
    // Upper windows.
    for (let s = 0; s < storeys; s++) {
      for (let k = 0; k < w; k++) {
        const wy = 1.85 + s * 1.1
        b.box(0.5, 0.62, 0.06, 0xffe2a8, x + k + 0.5, wy, z + 0.01, 0, 'glow')
        b.box(0.62, 0.08, 0.12, 0xf4f0e8, x + k + 0.5, wy - 0.04, z + 0.03)
      }
    }
    // Ground floor: shop windows and doors.
    if (kind !== 'alley') {
      for (let k = 0; k < w; k++) {
        const tx = x + k
        if (isDoorway(tx, run.y)) {
          b.box(0.86, 1.18, 0.12, 0x2a2e36, tx + 0.5, 0, z - 0.04)
          b.box(0.62, 1.02, 0.04, 0xffd890, tx + 0.5, 0.04, z + 0.03, 0, 'glow')
          b.box(1, 0.1, 0.3, awning, tx + 0.5, 1.22, z + 0.1)
        } else {
          b.box(0.9, 0.9, 0.04, 0xcfe8f4, tx + 0.5, 0.3, z + 0.02, 0, 'glow')
          b.box(0.98, 0.3, 0.14, new THREE.Color(colour).multiplyScalar(0.75).getHex(), tx + 0.5, 0, z + 0.02)
        }
      }
      // Awning, striped.
      for (let k = 0; k < w * 2; k++) {
        b.add(new THREE.BoxGeometry(0.5, 0.04, 0.55), k % 2 ? awning : 0xf8f4ec, x + k * 0.5 + 0.25, 1.38, z + 0.22, 0, 'solid', 0.45)
      }
      // A shop sign.
      b.box(Math.min(2.4, w - 0.6), 0.32, 0.08, awning, cx, 1.58, z + 0.06)
      b.box(Math.min(2.0, w - 1), 0.12, 0.04, 0xfff4d8, cx, 1.68, z + 0.11, 0, 'glow')
    } else {
      for (let k = 0; k < w; k++) {
        const tx = x + k
        if (isDoorway(tx, run.y)) {
          b.box(0.8, 1.15, 0.1, 0x5a4a3a, tx + 0.5, 0, z - 0.02)
          b.box(0.3, 0.1, 0.06, 0xffd890, tx + 0.5, 1.25, z + 0.04, 0, 'glow')
        } else if ((tx + run.y) % 3 === 0) {
          b.box(0.6, 0.9, 0.5, 0x3a8a5a, tx + 0.5, 0, z + 0.25)
          b.box(0.64, 0.08, 0.54, 0x2a6a4a, tx + 0.5, 0.9, z + 0.25)
        }
      }
      // Fire escape.
      b.box(w * 0.8, 0.05, 0.5, 0x3a3e46, cx, 2.3, z + 0.25)
      b.box(w * 0.8, 0.3, 0.03, 0x3a3e46, cx, 2.35, z + 0.5)
    }
    lights.push({ x: cx, y: 1.6, z: z + 0.6, colour: 0xffe0b0, outdoor: true })
    x += w
    index++
  }
}

function buildInnerWall(
  b: Builder, run: { y: number; x0: number; x1: number }, pal: Palette, seed: number,
  isDoorway: (x: number, y: number) => boolean, kind: string, lights: BuiltPlace['lights'],
) {
  const h = kind === 'rooftop' ? 0.5 : 1.7
  const z = run.y + 1
  for (let x = run.x0; x <= run.x1; x++) {
    const cx = x + 0.5
    if (isDoorway(x, run.y)) {
      b.box(1, h, 0.3, pal.wall, cx, 0, z - 0.85)
      b.box(0.12, 1.25, 0.2, pal.trim, x + 0.1, 0, z - 0.1)
      b.box(0.12, 1.25, 0.2, pal.trim, x + 0.9, 0, z - 0.1)
      b.box(1, 0.14, 0.2, pal.trim, cx, 1.22, z - 0.1)
      b.box(1, h - 1.36, 0.8, pal.wall, cx, 1.36, z - 0.5)
      b.box(0.7, 0.1, 0.06, 0x7ae87a, cx, 1.42, z - 0.08, 0, 'glow') // exit sign
      continue
    }
    b.box(1, h, 1, pal.wall, cx, 0, z - 0.5)
    b.box(1.01, 0.12, 0.06, pal.trim, cx, 0, z + 0.01)
    b.box(1.02, 0.06, 1.02, pal.trim, cx, h, z - 0.5)
    if (kind === 'rooftop') continue
    const r = hash(`${seed}:${x}`)
    // Decorations: windows, pictures, shelves.
    if (r % 4 === 0) {
      b.box(0.66, 0.7, 0.04, 0xbfe4ff, cx, 0.7, z + 0.01, 0, 'glow')
      b.box(0.76, 0.08, 0.1, 0xf4f0e8, cx, 0.66, z + 0.03)
    } else if (r % 4 === 1) {
      b.box(0.5, 0.4, 0.04, pal.trim, cx, 0.85, z + 0.01)
      b.box(0.4, 0.3, 0.02, [0xe8664a, 0x3a9aa0, 0xf2c030, 0x7a52c0][(r >>> 3) % 4], cx, 0.9, z + 0.03)
    } else if (r % 4 === 2 && (kind === 'bar' || kind === 'shop' || kind === 'apartment')) {
      b.box(0.9, 0.05, 0.22, pal.wood, cx, 0.95, z + 0.1)
      for (let k = 0; k < 4; k++) b.box(0.08, 0.22, 0.08, [0x3aa86a, 0xc8a040, 0x8a2a3a, 0x5a8ad8][(r + k) % 4], x + 0.2 + k * 0.2, 1, z + 0.1, 0, kind === 'bar' ? 'glow' : 'solid')
    }
    if (kind === 'bar' && x % 5 === 2) {
      b.box(0.7, 0.18, 0.05, 0xff5a8a, cx, 1.35, z + 0.02, 0, 'glow')
      lights.push({ x: cx, y: 1.3, z: z + 0.5, colour: 0xff7aa0, outdoor: false })
    }
  }
}

// --- Furniture -------------------------------------------------------------------------------

function buildBlock(b: Builder, kind: string, pal: Palette, cx: number, cz: number, w: number, d: number, r: number) {
  switch (kind) {
    case 'bar':
    case 'other':
      if (w === 1 && d === 1) {
        b.cyl(0.36, 0.36, 0.05, pal.wood, cx, 0.5, cz, 14)
        b.cyl(0.05, 0.05, 0.5, 0x2a2a2e, cx, 0, cz, 6)
        b.cyl(0.2, 0.22, 0.03, 0x2a2a2e, cx, 0, cz, 10)
        b.cyl(0.04, 0.04, 0.08, 0xfff0c8, cx + 0.1, 0.55, cz - 0.05, 6, 'glow')
      } else {
        b.box(w - 0.15, 0.06, d - 0.15, pal.wood, cx, 0.5, cz)
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.06, 0.5, 0.06, 0x3a3a3e, cx + dx * (w / 2 - 0.2), 0, cz + dz * (d / 2 - 0.2))
        for (let k = 0; k < w; k++) {
          chair(b, cx - w / 2 + k + 0.5, cz - d / 2 - 0.05, 0, pal.accent)
          chair(b, cx - w / 2 + k + 0.5, cz + d / 2 + 0.05, Math.PI, pal.accent)
        }
      }
      return
    case 'warehouse':
    case 'alley': {
      for (let k = 0; k < w * d; k++) {
        const px = cx - w / 2 + (k % w) + 0.5
        const pz = cz - d / 2 + Math.floor(k / w) + 0.5
        b.box(0.9, 0.12, 0.9, 0xc4a070, px, 0, pz)
        const stack = 1 + ((r >>> k) % 3)
        for (let s = 0; s < stack; s++) b.box(0.8 - s * 0.06, 0.4, 0.8 - s * 0.06, s % 2 ? 0xd8b07a : 0xc8955a, px, 0.12 + s * 0.4, pz, (r >>> (k + s)) % 2 ? 0.1 : -0.06)
      }
      return
    }
    case 'car_park':
      car(b, cx, cz, d > w ? 0 : Math.PI / 2, CAR_PAINT[r % CAR_PAINT.length], Math.max(w, d))
      return
    case 'shop': {
      b.box(w - 0.1, 1.1, d - 0.2, 0xf4f0e8, cx, 0, cz)
      for (let s = 0; s < 3; s++) {
        for (let k = 0; k < w * 3; k++) {
          const colour = [0xe8483e, 0xf2c030, 0x3aa87a, 0x3a7ae8, 0xf08a3a, 0xe4e0d8][(r + k * 7 + s * 3) % 6]
          b.box(0.22, 0.2, d - 0.3, colour, cx - w / 2 + 0.2 + k * 0.32, 0.18 + s * 0.34, cz)
        }
      }
      b.box(w, 0.06, d - 0.12, pal.trim, cx, 1.1, cz)
      return
    }
    case 'clinic':
      b.box(w - 0.1, 0.42, d - 0.1, 0xd8dde0, cx, 0, cz)
      b.box(w - 0.18, 0.14, d - 0.18, 0xf8fbff, cx, 0.42, cz)
      b.box(w - 0.3, 0.1, 0.4, 0xffffff, cx, 0.56, cz - d / 2 + 0.35)
      b.box(w - 0.18, 0.04, (d - 0.18) * 0.6, 0x8ad0e0, cx, 0.56, cz + 0.15)
      b.box(0.06, 1.3, 0.06, 0xb0b8c0, cx + w / 2 - 0.1, 0, cz - d / 2 + 0.1)
      return
    case 'apartment':
      b.box(w - 0.1, 0.3, d - 0.1, 0x5a8ad8, cx, 0, cz)
      b.box(w - 0.1, 0.5, 0.25, 0x4a76c0, cx, 0.3, cz - d / 2 + 0.17)
      b.box(0.2, 0.42, d - 0.1, 0x4a76c0, cx - w / 2 + 0.15, 0.3, cz)
      b.box(0.2, 0.42, d - 0.1, 0x4a76c0, cx + w / 2 - 0.15, 0.3, cz)
      b.box(0.3, 0.2, 0.12, 0xf2c030, cx - 0.3, 0.36, cz - 0.1, 0.2)
      return
    case 'rooftop':
      b.box(w - 0.1, 0.8, d - 0.1, 0xc8ccd0, cx, 0, cz)
      b.cyl(0.3, 0.3, 0.06, 0x5a6068, cx - w / 4, 0.8, cz, 12)
      b.cyl(0.3, 0.3, 0.06, 0x5a6068, cx + w / 4, 0.8, cz, 12)
      return
    case 'park':
    case 'square':
      fountain(b, cx, cz)
      return
    default:
      b.box(w - 0.15, 0.6, d - 0.15, pal.wood, cx, 0, cz)
  }
}

function chair(b: Builder, x: number, z: number, rot: number, colour: number) {
  const s = Math.sin(rot)
  const c = Math.cos(rot)
  b.box(0.3, 0.04, 0.3, colour, x, 0.3, z, rot)
  b.box(0.3, 0.32, 0.04, colour, x - s * 0.14, 0.32, z - c * 0.14, rot)
  b.box(0.04, 0.3, 0.04, 0x3a3a3e, x, 0, z)
}

function counter(b: Builder, kind: string, pal: Palette, x: number, y: number, tileAt: (x: number, y: number) => Tile) {
  const cx = x + 0.5
  const cz = y + 0.5
  if (kind === 'subway') {
    // Platform edge: a ledge above the tracks with a yellow safety line.
    b.box(1, 0.06, 1, 0xd8d0c0, cx, -0.06, cz)
    b.box(1, 0.012, 0.14, 0xf2c030, cx, 0, cz + (tileAt(x, y + 1) === 'road' ? 0.36 : -0.36))
    return
  }
  if (kind === 'office' || kind === 'other') {
    b.box(1, 0.06, 0.8, pal.wood, cx, 0.52, cz)
    b.box(0.06, 0.52, 0.7, 0x8a96a6, x + 0.05, 0, cz)
    b.box(0.5, 0.32, 0.04, 0x2e3240, cx, 0.58, cz - 0.15)
    b.box(0.44, 0.26, 0.02, 0x8ad0ff, cx, 0.61, cz - 0.12, 0, 'glow')
    b.box(0.3, 0.02, 0.1, 0x2e3240, cx, 0.58, cz + 0.08)
    return
  }
  const body = kind === 'bar' ? 0x5a3a26 : kind === 'clinic' ? 0xf4f8f8 : kind === 'apartment' ? 0xf4f0e8 : 0xf4f0e8
  const top = kind === 'bar' ? 0xb07a4a : kind === 'apartment' ? 0x3a3e46 : pal.trim
  b.box(1.01, 0.72, 0.7, body, cx, 0, cz)
  b.box(1.03, 0.06, 0.82, top, cx, 0.72, cz)
  if (kind === 'bar') {
    if (x % 2 === 0) {
      // Taps.
      b.box(0.08, 0.2, 0.08, 0xd8d8dc, cx, 0.78, cz)
      b.box(0.06, 0.14, 0.06, 0xf2b630, cx + 0.16, 0.78, cz + 0.1, 0, 'glow')
    }
    if (tileAt(x, y + 1) === 'floor') {
      b.cyl(0.14, 0.14, 0.05, 0xe84a5a, cx, 0.48, cz + 0.6, 10)
      b.cyl(0.03, 0.03, 0.48, 0x2a2a2e, cx, 0, cz + 0.6, 6)
    }
  } else if (kind === 'shop' && x % 3 === 0) {
    b.box(0.34, 0.22, 0.26, 0x2e3240, cx, 0.78, cz)
    b.box(0.28, 0.12, 0.02, 0x7ae8a0, cx, 0.86, cz + 0.13, 0, 'glow')
  } else if (kind === 'apartment' && x % 2 === 0) {
    b.box(0.5, 0.04, 0.4, 0x8a8e96, cx, 0.78, cz)
  }
}

function tree(b: Builder, x: number, z: number, r: number, planter: boolean) {
  if (planter) {
    b.box(0.72, 0.32, 0.72, 0x9a9aa0, x, 0, z)
    b.box(0.6, 0.04, 0.6, 0x6a4a32, x, 0.32, z)
  }
  b.cyl(0.07, 0.1, 1.1, 0x7a5236, x, 0, z, 6)
  const greens = [0x5ab84a, 0x4aa85a, 0x7ac85a, 0x3a9a5a]
  const g = greens[r % greens.length]
  b.ball(0.55, g, x, 1.4, z, 1)
  b.ball(0.38, new THREE.Color(g).multiplyScalar(1.12).getHex(), x + 0.22, 1.7, z + 0.1, 0)
  b.ball(0.34, new THREE.Color(g).multiplyScalar(0.9).getHex(), x - 0.25, 1.55, z - 0.12, 0)
}

function lampPost(b: Builder, x: number, z: number, lights: BuiltPlace['lights']) {
  b.cyl(0.05, 0.06, 2.3, 0x2e3440, x, 0, z, 6)
  b.box(0.36, 0.05, 0.1, 0x2e3440, x + 0.14, 2.25, z)
  b.box(0.22, 0.06, 0.16, 0xfff0c0, x + 0.26, 2.18, z, 0, 'glow')
  lights.push({ x: x + 0.26, y: 2.05, z, colour: 0xffd08a, outdoor: true })
}

function fountain(b: Builder, x: number, z: number) {
  b.cyl(0.95, 1, 0.32, 0xd8d4cc, x, 0, z, 16)
  b.cyl(0.82, 0.82, 0.04, 0x45b6d8, x, 0.28, z, 16, 'glow')
  b.cyl(0.14, 0.18, 0.7, 0xd8d4cc, x, 0.3, z, 8)
  b.cyl(0.36, 0.2, 0.1, 0xd8d4cc, x, 0.95, z, 12)
  b.ball(0.12, 0xbfefff, x, 1.12, z, 1, 'glow', 1.4)
}

function car(b: Builder, x: number, z: number, rot: number, paint: number, length = 2) {
  const s = Math.sin(rot)
  const c = Math.cos(rot)
  const L = Math.min(length - 0.15, 1.9)
  const at = (along: number, across: number) => [x + s * along + c * across, z + c * along - s * across] as const
  b.box(0.82, 0.36, L, paint, x, 0.12, z, rot)
  b.box(0.72, 0.3, L * 0.5, paint, ...[at(-0.05, 0)[0], 0.48, at(-0.05, 0)[1]] as [number, number, number], rot)
  b.box(0.74, 0.22, L * 0.46, 0x9ad0f0, at(-0.05, 0)[0], 0.52, at(-0.05, 0)[1], rot, 'glass')
  for (const [al, ac] of [[L / 2 - 0.3, 0.38], [L / 2 - 0.3, -0.38], [-L / 2 + 0.3, 0.38], [-L / 2 + 0.3, -0.38]]) {
    const [wx, wz] = at(al, ac)
    b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 10), 0x1e1e22, wx, 0.15, wz, rot, 'solid', 0, Math.PI / 2)
  }
  const [hx, hz] = at(L / 2 + 0.01, 0.26)
  const [hx2, hz2] = at(L / 2 + 0.01, -0.26)
  b.box(0.14, 0.08, 0.04, 0xfff4d0, hx, 0.3, hz, rot, 'glow')
  b.box(0.14, 0.08, 0.04, 0xfff4d0, hx2, 0.3, hz2, rot, 'glow')
}

/** A notable thing, drawn from what it is called. */
function fixture(
  b: Builder, name: string, pal: Palette, x: number, z: number, r: number,
  onRoad: boolean, lights: BuiltPlace['lights'], againstWall: boolean,
) {
  const n = name.toLowerCase()
  const has = (pattern: RegExp) => pattern.test(n)
  if (onRoad || has(/\bvan\b|truck|lorry/)) {
    // A van, parked along the road.
    b.box(1.7, 0.7, 0.86, has(/white/) ? 0xf4f4f0 : 0xf4f4f0, x, 0.14, z)
    b.box(0.5, 0.45, 0.8, 0x9ad0f0, x + 0.62, 0.42, z, 0, 'glass')
    b.box(1.72, 0.08, 0.88, 0x3a6ad8, x, 0.5, z)
    for (const dx of [-0.55, 0.55]) for (const dz of [-0.4, 0.4]) b.add(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 10), 0x1e1e22, x + dx, 0.16, z + dz, 0, 'solid', Math.PI / 2)
    return
  }
  if (has(/\bcar\b|sedan|taxi|cab\b/)) return car(b, x, z, Math.PI / 2, has(/taxi|cab/) ? 0xf2c030 : CAR_PAINT[r % CAR_PAINT.length], 2)
  if (has(/motorbike|motorcycle|scooter|moped|bike/)) {
    b.box(0.9, 0.3, 0.16, 0xe8483e, x, 0.25, z)
    b.add(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 10), 0x1e1e22, x - 0.35, 0.18, z, 0, 'solid', Math.PI / 2)
    b.add(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 10), 0x1e1e22, x + 0.35, 0.18, z, 0, 'solid', Math.PI / 2)
    return
  }
  if (has(/jukebox/)) {
    b.box(0.6, 0.9, 0.42, 0xb0402a, x, 0, z)
    b.cyl(0.3, 0.3, 0.42, 0xffb050, x, 0.75, z, 12, 'glow')
    b.box(0.4, 0.3, 0.04, 0xffe4a0, x, 0.35, z + 0.22, 0, 'glow')
    lights.push({ x, y: 1, z: z + 0.4, colour: 0xffa060, outdoor: false })
    return
  }
  if (has(/pool table|billiard/)) {
    b.box(1.6, 0.1, 0.9, 0x2e8a4a, x, 0.6, z)
    b.box(1.7, 0.6, 1, 0x5a3a26, x, 0, z)
    return
  }
  if (has(/piano/)) {
    b.box(1, 0.9, 0.4, 0x1e1e22, x, 0, z - 0.2)
    b.box(0.9, 0.06, 0.2, 0xf4f4f0, x, 0.6, z + 0.05)
    return
  }
  if (has(/tram|bus stop|shelter|stop\b/)) {
    b.box(1.6, 0.05, 0.5, 0x2e3440, x, 1.6, z)
    b.box(1.5, 1.4, 0.04, 0xbfe4f4, x, 0.2, z - 0.22, 0, 'glass')
    b.box(0.06, 1.6, 0.06, 0x2e3440, x - 0.78, 0, z - 0.22)
    b.box(0.06, 1.6, 0.06, 0x2e3440, x + 0.78, 0, z - 0.22)
    b.box(1, 0.06, 0.3, pal.wood, x, 0.45, z - 0.08)
    b.box(0.5, 0.7, 0.06, 0x3a7ae8, x + 0.5, 0.6, z - 0.18, 0, 'glow')
    lights.push({ x, y: 1.5, z, colour: 0xd0e8ff, outdoor: true })
    return
  }
  if (has(/clock|watch/)) {
    b.box(0.5, 1.6, 0.35, 0x6a4028, x, 0, z - 0.2)
    b.cyl(0.2, 0.2, 0.04, 0xf4ecd0, x, 1.2, z - 0.02, 16)
    b.box(0.03, 0.14, 0.02, 0x1e1e22, x, 1.22, z + 0.02)
    return
  }
  if (has(/booth/) && !has(/pay|phone|ticket/)) {
    b.box(1.1, 0.42, 0.36, 0xc83a4a, x, 0, z - 0.32)
    b.box(1.1, 0.5, 0.14, 0xb02e3e, x, 0.42, z - 0.44)
    b.box(0.9, 0.06, 0.4, 0x8a5634, x, 0.55, z + 0.08)
    b.box(0.08, 0.55, 0.08, 0x2a2a2e, x, 0, z + 0.08)
    return
  }
  if (has(/kiosk|newsstand|stall|cart|booth/)) {
    b.box(1, 0.9, 0.7, 0x3aa87a, x, 0, z)
    b.box(1.1, 0.06, 0.8, 0xf2f0ea, x, 0.9, z)
    for (let k = 0; k < 4; k++) b.add(new THREE.BoxGeometry(0.28, 0.04, 0.9), k % 2 ? 0xe84a5a : 0xf8f4ec, x - 0.42 + k * 0.28, 1.5, z + 0.05, 0, 'solid', 0.25)
    b.box(0.05, 0.6, 0.05, 0x2e3440, x - 0.5, 0.9, z + 0.35)
    b.box(0.05, 0.6, 0.05, 0x2e3440, x + 0.5, 0.9, z + 0.35)
    return
  }
  if (has(/vending|machine|atm|cash/)) {
    b.box(0.7, 1.5, 0.5, has(/atm|cash/) ? 0x5a6068 : 0xe8483e, x, 0, z - 0.1)
    b.box(0.5, 0.8, 0.04, 0xd8f0ff, x, 0.5, z + 0.16, 0, 'glow')
    return
  }
  if (has(/phone|payphone/) && !has(/burner|mobile/)) {
    b.box(0.5, 1.5, 0.3, 0x3a6ad8, x, 0, z - 0.2)
    b.box(0.3, 0.4, 0.06, 0x2e3440, x, 0.9, z - 0.03)
    return
  }
  if (has(/fountain|statue|monument|memorial/)) {
    if (has(/statue|monument|memorial/)) {
      b.box(0.8, 0.6, 0.8, 0xd8d4cc, x, 0, z)
      b.cyl(0.14, 0.2, 0.9, 0x6a8a7a, x, 0.6, z, 8)
      b.ball(0.16, 0x6a8a7a, x, 1.62, z, 1)
    } else fountain(b, x, z)
    return
  }
  if (has(/bench/)) {
    b.box(1.2, 0.06, 0.4, pal.wood, x, 0.4, z)
    b.box(1.2, 0.3, 0.05, pal.wood, x, 0.45, z - 0.18)
    b.box(0.06, 0.4, 0.36, 0x2e3440, x - 0.5, 0, z)
    b.box(0.06, 0.4, 0.36, 0x2e3440, x + 0.5, 0, z)
    return
  }
  if (has(/bin|dumpster|skip|rubbish|trash/)) {
    b.box(1.1, 0.8, 0.7, 0x3a8a5a, x, 0, z)
    b.box(1.14, 0.08, 0.74, 0x2a6a4a, x, 0.8, z)
    return
  }
  if (has(/bed|cot|mattress/)) {
    b.box(0.9, 0.36, 1.6, 0xf4f0e8, x, 0, z)
    b.box(0.86, 0.1, 1, 0x5a8ad8, x, 0.36, z + 0.25)
    b.box(0.6, 0.1, 0.3, 0xffffff, x, 0.36, z - 0.55)
    return
  }
  if (has(/fireplace/)) {
    b.box(1.1, 1, 0.5, 0xe8e0d0, x, 0, z - 0.25)
    b.box(0.6, 0.5, 0.3, 0x2a2018, x, 0.1, z - 0.15)
    b.box(0.4, 0.2, 0.2, 0xff7a3a, x, 0.12, z - 0.12, 0, 'glow')
    b.box(1.25, 0.08, 0.6, 0xd8d0c0, x, 1, z - 0.25)
    lights.push({ x, y: 0.6, z: z + 0.3, colour: 0xff9a50, outdoor: false })
    return
  }
  if (has(/bookshel|bookcase/)) {
    b.box(1, 1.5, 0.35, pal.wood, x, 0, z - 0.3)
    for (let shelf = 0; shelf < 4; shelf++) {
      for (let k = 0; k < 5; k++) b.box(0.14, 0.26, 0.22, [0x8a2a3a, 0x2e5a3a, 0x3a5fa8, 0xc8a040, 0xe8e0d0][(k + shelf) % 5], x - 0.36 + k * 0.18, 0.08 + shelf * 0.36, z - 0.26)
    }
    return
  }
  if (has(/wardrobe/)) {
    b.box(1, 1.6, 0.55, pal.wood, x, 0, z - 0.2)
    b.box(0.02, 1.4, 0.02, 0x2a2018, x, 0.1, z + 0.08)
    return
  }
  if (has(/bath/)) {
    b.box(1.3, 0.45, 0.65, 0xf8fbff, x, 0, z)
    b.box(1.15, 0.05, 0.5, 0x9ad0f0, x, 0.42, z, 0, 'glow')
    b.box(0.08, 0.3, 0.08, 0xc8ccd0, x + 0.55, 0.45, z - 0.22)
    return
  }
  if (has(/\brug\b/)) {
    b.box(1.6, 0.02, 1.1, 0x8a2a3a, x, 0, z)
    b.box(1.3, 0.025, 0.8, 0xc8a040, x, 0, z)
    return
  }
  if (has(/dressing table/)) {
    b.box(0.9, 0.7, 0.4, pal.wood, x, 0, z - 0.25)
    b.box(0.6, 0.6, 0.04, 0xbfe4ff, x, 0.75, z - 0.42, 0, 'glow')
    return
  }
  if (has(/sofa|couch/)) {
    b.box(1.5, 0.3, 0.7, 0xe8664a, x, 0, z)
    b.box(1.5, 0.5, 0.2, 0xd85a40, x, 0.3, z - 0.25)
    return
  }
  if (has(/desk|table|workbench|bench/)) {
    b.box(1.2, 0.06, 0.7, pal.wood, x, 0.55, z)
    for (const dx of [-0.52, 0.52]) for (const dz of [-0.28, 0.28]) b.box(0.05, 0.55, 0.05, 0x3a3a3e, x + dx, 0, z + dz)
    if (has(/desk/)) {
      b.box(0.5, 0.34, 0.04, 0x2e3240, x, 0.61, z - 0.2)
      b.box(0.44, 0.28, 0.02, 0x8ad0ff, x, 0.64, z - 0.17, 0, 'glow')
    } else b.box(0.3, 0.2, 0.24, [0xf2c030, 0xe84a5a, 0x3a7ae8][r % 3], x - 0.2, 0.61, z)
    return
  }
  if (has(/computer|terminal|screen|monitor|tv|television|camera|cctv/)) {
    b.box(0.8, 0.7, 0.5, 0x8a96a6, x, 0, z)
    b.box(0.64, 0.46, 0.06, 0x2e3240, x, 0.72, z - 0.1)
    b.box(0.56, 0.38, 0.02, 0x7ae8ff, x, 0.76, z - 0.06, 0, 'glow')
    return
  }
  if (has(/locker|cabinet|filing|safe|fridge|freezer/)) {
    b.box(0.8, 1.5, 0.5, has(/safe/) ? 0x4a5058 : has(/fridge|freezer/) ? 0xf4f8f8 : 0x8aa0b4, x, 0, z - 0.2)
    b.box(0.04, 0.5, 0.04, 0xd8d8dc, x + 0.3, 0.6, z + 0.07)
    return
  }
  if (has(/stove|oven|grill|cooker|kitchen/)) {
    b.box(0.9, 0.85, 0.6, 0xd8dde0, x, 0, z - 0.1)
    b.cyl(0.12, 0.12, 0.02, 0xff6a3a, x - 0.2, 0.86, z - 0.1, 10, 'glow')
    b.cyl(0.12, 0.12, 0.02, 0x2e3240, x + 0.2, 0.86, z - 0.1, 10)
    return
  }
  if (has(/board|notice|poster|flyer|map|sign|menu|calendar|photo|picture|painting|mirror|window/)) {
    b.box(0.06, 1.2, 0.06, 0x2e3440, x - 0.4, 0, z)
    b.box(0.06, 1.2, 0.06, 0x2e3440, x + 0.4, 0, z)
    b.box(0.9, 0.7, 0.06, has(/mirror|window/) ? 0xbfe4ff : 0xc8a070, x, 0.7, z, 0, has(/mirror|window/) ? 'glow' : 'solid')
    for (let k = 0; k < 4; k++) b.box(0.18, 0.22, 0.02, [0xf4f0e8, 0xf2c030, 0x9ad0f0, 0xf0a0b8][k], x - 0.3 + k * 0.2, 0.9 - (k % 2) * 0.25, z + 0.04)
    return
  }
  if (has(/stage|mic|microphone|speaker|amp/)) {
    b.box(1.3, 0.25, 0.9, 0x2e3240, x, 0, z)
    b.cyl(0.02, 0.02, 1.1, 0x8a8a90, x, 0.25, z, 6)
    b.box(0.4, 0.6, 0.3, 0x1e1e22, x + 0.45, 0.25, z - 0.2)
    lights.push({ x, y: 1.8, z, colour: 0xa070ff, outdoor: false })
    return
  }
  if (has(/crate|box|parcel|package|pallet|barrel|sack|delivery|shipment/)) {
    b.box(0.6, 0.5, 0.6, 0xc8955a, x, 0, z, 0.2)
    b.box(0.4, 0.34, 0.4, 0xd8b07a, x + 0.18, 0.5, z - 0.05, -0.1)
    return
  }
  if (has(/shrine|altar|candle|flowers|wreath/)) {
    b.box(0.8, 0.5, 0.5, 0xf4f0e8, x, 0, z)
    for (let k = 0; k < 3; k++) b.cyl(0.04, 0.04, 0.16, 0xfff0c8, x - 0.2 + k * 0.2, 0.5, z, 6, 'glow')
    b.ball(0.16, 0xf06a8a, x, 0.65, z - 0.1, 0)
    return
  }
  if (has(/plant|tree|planter|pot|flower/)) {
    b.cyl(0.25, 0.2, 0.4, 0xd88a5a, x, 0, z, 8)
    b.ball(0.34, 0x5ab84a, x, 0.65, z, 1)
    return
  }
  if (has(/ticket|turnstile|gate|barrier/)) {
    b.box(0.3, 0.9, 0.6, 0x8a96a6, x - 0.3, 0, z)
    b.box(0.3, 0.9, 0.6, 0x8a96a6, x + 0.3, 0, z)
    b.box(0.2, 0.06, 0.04, 0x7ae87a, x - 0.3, 0.9, z + 0.2, 0, 'glow')
    return
  }
  if (has(/door|hatch|shutter/)) {
    b.box(0.9, 1.3, 0.1, 0x8a96a6, x, 0, z - 0.4)
    for (let k = 0; k < 6; k++) b.box(0.9, 0.02, 0.12, 0x6a7686, x, 0.15 + k * 0.2, z - 0.4)
    return
  }
  if (has(/bar\b|counter|till|register/)) {
    b.box(1, 0.8, 0.6, pal.wood, x, 0, z)
    b.box(0.3, 0.2, 0.26, 0x2e3240, x, 0.8, z)
    return
  }
  if (has(/lamp|light|neon/)) {
    lampPost(b, x, z, lights)
    return
  }
  // Anything else: a small table with something on it, so it reads as "a thing".
  b.box(0.7, 0.06, 0.5, pal.wood, x, 0.55, z)
  b.box(0.06, 0.55, 0.4, 0x3a3a3e, x - 0.28, 0, z)
  b.box(0.06, 0.55, 0.4, 0x3a3a3e, x + 0.28, 0, z)
  if (name) b.box(0.24, 0.16, 0.2, pal.accent, x, 0.61, z, 0.3)
  else if (againstWall) b.box(0.4, 0.3, 0.3, 0xc8955a, x, 0, z, 0.2)
}

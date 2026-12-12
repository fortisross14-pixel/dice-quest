// Floor textures painted on a canvas: one tile each, bright and clean, with a
// little noise so nothing looks like flat plastic. Cached by name.

import * as THREE from 'three'

const SIZE = 128
const cache = new Map<string, THREE.Texture>()

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hex(colour: number, k = 1): string {
  const c = new THREE.Color(colour).multiplyScalar(k)
  return `#${c.getHexString()}`
}

function noise(g: CanvasRenderingContext2D, amount: number, seed: number) {
  const r = rng(seed)
  for (let index = 0; index < 900; index++) {
    const v = r() < 0.5 ? 0 : 255
    g.fillStyle = `rgba(${v},${v},${v},${amount * r()})`
    g.fillRect(r() * SIZE, r() * SIZE, 1 + r() * 2, 1 + r() * 2)
  }
}

type Painter = (g: CanvasRenderingContext2D) => void

const PAINTERS: Record<string, Painter> = {
  /** Warm bar floorboards. */
  planksWarm: (g) => planks(g, 0xa8744a, 4, 11),
  /** Pale oak, homes. */
  planksLight: (g) => planks(g, 0xd9b48a, 4, 12),
  carpet: (g) => {
    g.fillStyle = hex(0x8c9cb0)
    g.fillRect(0, 0, SIZE, SIZE)
    noise(g, 0.12, 3)
    g.strokeStyle = 'rgba(0,0,0,.08)'
    g.strokeRect(0.5, 0.5, SIZE - 1, SIZE - 1)
  },
  tilesWhite: (g) => tiles(g, 0xeef0ee, 0xcfd6d6, 2),
  tilesCream: (g) => tiles(g, 0xf0e6d2, 0xd6c8ae, 2),
  tilesMint: (g) => tiles(g, 0xd8ece6, 0xb4ccc4, 2),
  tilesSubway: (g) => tiles(g, 0xe4dccb, 0xbfb39b, 4),
  concrete: (g) => {
    g.fillStyle = hex(0xbfbcb4)
    g.fillRect(0, 0, SIZE, SIZE)
    noise(g, 0.16, 5)
    g.strokeStyle = 'rgba(0,0,0,.1)'
    g.lineWidth = 2
    g.strokeRect(0, 0, SIZE, SIZE)
  },
  pavement: (g) => {
    g.fillStyle = hex(0xd8d2c6)
    g.fillRect(0, 0, SIZE, SIZE)
    noise(g, 0.1, 7)
    g.strokeStyle = 'rgba(90,80,70,.28)'
    g.lineWidth = 2
    g.strokeRect(1, 1, SIZE - 2, SIZE / 2 - 2)
    g.strokeRect(1, SIZE / 2 + 1, SIZE / 2 - 2, SIZE / 2 - 2)
    g.strokeRect(SIZE / 2 + 1, SIZE / 2 + 1, SIZE / 2 - 2, SIZE / 2 - 2)
  },
  roof: (g) => {
    g.fillStyle = hex(0x9aa3a8)
    g.fillRect(0, 0, SIZE, SIZE)
    noise(g, 0.22, 9)
  },
  asphalt: (g) => {
    g.fillStyle = hex(0x4c5260)
    g.fillRect(0, 0, SIZE, SIZE)
    noise(g, 0.2, 11)
  },
  grass: (g) => {
    g.fillStyle = hex(0x7cc46a)
    g.fillRect(0, 0, SIZE, SIZE)
    const r = rng(13)
    for (let index = 0; index < 260; index++) {
      g.fillStyle = r() < 0.5 ? 'rgba(40,110,40,.25)' : 'rgba(210,240,150,.25)'
      g.fillRect(r() * SIZE, r() * SIZE, 2, 4 + r() * 4)
    }
  },
  path: (g) => {
    g.fillStyle = hex(0xe2cfa4)
    g.fillRect(0, 0, SIZE, SIZE)
    noise(g, 0.16, 15)
  },
  water: (g) => {
    g.fillStyle = hex(0x45b6d8)
    g.fillRect(0, 0, SIZE, SIZE)
    const r = rng(17)
    g.strokeStyle = 'rgba(255,255,255,.35)'
    g.lineWidth = 2
    for (let index = 0; index < 6; index++) {
      const x = r() * SIZE
      const y = r() * SIZE
      g.beginPath()
      g.moveTo(x, y)
      g.quadraticCurveTo(x + 10, y - 5, x + 22, y)
      g.stroke()
    }
  },
  track: (g) => {
    g.fillStyle = hex(0x6a5e52)
    g.fillRect(0, 0, SIZE, SIZE)
    noise(g, 0.25, 19)
    g.fillStyle = hex(0x8a6a4a)
    for (let x = 6; x < SIZE; x += 32) g.fillRect(x, 0, 16, SIZE)
  },
}

function planks(g: CanvasRenderingContext2D, base: number, rows: number, seed: number) {
  const r = rng(seed)
  const h = SIZE / rows
  for (let row = 0; row < rows; row++) {
    g.fillStyle = hex(base, 0.9 + r() * 0.18)
    g.fillRect(0, row * h, SIZE, h)
    g.fillStyle = 'rgba(60,30,10,.35)'
    g.fillRect(0, row * h, SIZE, 2)
    const cut = r() * SIZE
    g.fillRect(cut, row * h, 2, h)
  }
  noise(g, 0.08, seed + 1)
}

function tiles(g: CanvasRenderingContext2D, base: number, grout: number, count: number) {
  g.fillStyle = hex(grout)
  g.fillRect(0, 0, SIZE, SIZE)
  const step = SIZE / count
  const r = rng(count * 7 + base)
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      g.fillStyle = hex(base, 0.97 + r() * 0.05)
      g.fillRect(x * step + 2, y * step + 2, step - 4, step - 4)
    }
  }
}

export function floorTexture(name: string): THREE.Texture {
  let texture = cache.get(name)
  if (texture) return texture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const g = canvas.getContext('2d')!
  ;(PAINTERS[name] ?? PAINTERS.concrete)(g)
  texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  cache.set(name, texture)
  return texture
}

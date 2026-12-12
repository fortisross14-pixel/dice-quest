// The 3D view: a fixed, angled camera looking north over the current place.
// The camera is orthographic with no turn, so the ground lines up exactly with
// the flat map drawn on top (see Stage.tsx): ground point (x, z) appears at
// (x, z · sin pitch) in map units, and things standing up rise by height · cos pitch.

import * as THREE from 'three'
import type { Location } from '../engine/types'
import { animateRig, createCharacter, personMaterial, poseGuard, type Look, type Rig } from './people'
import { buildPlace, type BuiltPlace, type LotInfo } from './world'

export const PITCH = (52 * Math.PI) / 180
export const SQUASH = Math.sin(PITCH)
/** How tall people stand, in tiles. */
export const PERSON_SCALE = 1
/** How high a person's head is drawn above their tile, in map units (before squash). */
export const HEAD_RISE = (1.75 * PERSON_SCALE * Math.cos(PITCH)) / SQUASH

export interface PersonView {
  id: string
  look: Look
  x: number
  y: number
  downed: boolean
  guard: boolean
  /** Turn towards this point when standing still. */
  faceX?: number
  faceY?: number
}

interface Person {
  rig: Rig
  lookKey: string
  x: number
  z: number
  tx: number
  tz: number
  heading: number
  phase: number
  stride: number
  turning: boolean
  view: PersonView
}

export type TimeOfDay = 'day' | 'evening' | 'night' | 'dawn'

export function timeOfDay(minute: number): TimeOfDay {
  const h = minute / 60
  if (h >= 21 || h < 5.5) return 'night'
  if (h < 7.5) return 'dawn'
  if (h >= 17.5) return 'evening'
  return 'day'
}

export class CityScene {
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-10, 10, 7, -7, 0.1, 200)
  private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1)
  private sun = new THREE.DirectionalLight(0xffffff, 2)
  private place: BuiltPlace | null = null
  private placeKey = ''
  private people = new Map<string, Person>()
  private lamps: THREE.PointLight[] = []
  // THREE.Clock is deprecated since r183; Timer pauses cleanly while the tab is hidden.
  private timer = new THREE.Timer()
  private time: TimeOfDay = 'day'
  private frame = 0
  private dirty = true
  private lastDraw = 0
  private disposed = false

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: false })
    // Pixel ratio is a fill-rate budget: phones report 3, which is nine times the pixels.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.shadowMap.enabled = true
    // PCF is soft since r182 (PCFSoftShadowMap only falls back to it, with a warning).
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.scene.add(this.hemi, this.sun, this.sun.target)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.02
    for (let index = 0; index < 6; index++) {
      const lamp = new THREE.PointLight(0xffd08a, 0, 5, 1.6)
      this.lamps.push(lamp)
      this.scene.add(lamp)
    }
    this.timer.connect(document)
    this.renderer.setAnimationLoop(() => this.tick())
  }

  /** Build the place again only when it changes (a door opening counts). */
  setPlace(here: Location, doorsKey: string, lots: LotInfo[] = []) {
    const key = `${here.id}|${doorsKey}|${lots.map((lot) => lot.name).join(',')}`
    if (key === this.placeKey) return
    this.placeKey = key
    if (this.place) {
      this.scene.remove(this.place.group)
      this.place.group.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return
        child.geometry.dispose()
        // Materials made for this place; the people's shared material and cached sign
        // and floor textures stay.
        const material = child.material as THREE.Material
        if (material !== personMaterial) material.dispose()
      })
    }
    this.place = buildPlace(here, lots)
    this.scene.add(this.place.group)
    this.dirty = true
    // People who left are dropped by setPeople; positions snap on a new place.
    for (const person of this.people.values()) {
      person.x = person.tx
      person.z = person.tz
    }
    this.applyTime()
  }

  setTime(minute: number) {
    const next = timeOfDay(minute)
    if (next === this.time && this.frame > 0) return
    this.time = next
    this.applyTime()
  }

  private applyTime() {
    const place = this.place
    if (!place) return
    this.dirty = true
    const outdoor = place.outdoor
    const t = this.time
    const W = place.width
    const H = place.height
    const centre = new THREE.Vector3(W / 2, 0, H / 2)
    let sky = 0xbfdcf0
    let hemiSky = 0xeaf4ff
    let hemiGround = 0xa89a84
    let hemiI = 1.35
    let sunColour = 0xfff2dc
    let sunI = 2.5
    let sunDir = new THREE.Vector3(-5, 12, 7)
    let glow = 0.25
    let lampI = 0
    if (outdoor) {
      if (t === 'evening') {
        sky = 0xf2c8a8; hemiSky = 0xffd8b8; hemiGround = 0x7a5a6a; hemiI = 1.05; sunColour = 0xffb070; sunI = 2.1; sunDir = new THREE.Vector3(-10, 6, 5); glow = 0.8; lampI = 1.2
      } else if (t === 'night') {
        sky = 0x1c2a4a; hemiSky = 0x6a86c8; hemiGround = 0x2a2a3a; hemiI = 0.75; sunColour = 0x9ab0e8; sunI = 0.55; sunDir = new THREE.Vector3(6, 10, 4); glow = 1.4; lampI = 4.5
      } else if (t === 'dawn') {
        sky = 0xd8c8e0; hemiSky = 0xf0d8e8; hemiGround = 0x6a6a7a; hemiI = 1.1; sunColour = 0xffc8a0; sunI = 1.6; sunDir = new THREE.Vector3(10, 6, 6); glow = 0.6; lampI = 1
      }
    } else {
      sky = 0x232838
      hemiSky = 0xfff4e6; hemiGround = 0x8a7462; hemiI = 1.25; sunColour = 0xfff0dc; sunI = 1.8; sunDir = new THREE.Vector3(-4, 12, 6)
      glow = t === 'night' ? 1 : 0.45
      lampI = t === 'night' || t === 'evening' ? 2.2 : 0.8
      if (t === 'night') { hemiI = 1.0; sunI = 1.3; sunColour = 0xffe0b8 }
    }
    this.scene.background = new THREE.Color(sky)
    this.hemi.color.setHex(hemiSky)
    this.hemi.groundColor.setHex(hemiGround)
    this.hemi.intensity = hemiI
    this.sun.color.setHex(sunColour)
    this.sun.intensity = sunI
    this.sun.target.position.copy(centre)
    this.sun.position.copy(centre).add(sunDir.normalize().multiplyScalar(30))
    const cam = this.sun.shadow.camera
    const half = Math.max(W, H) * 0.75
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half
    cam.near = 1; cam.far = 70
    cam.updateProjectionMatrix()
    place.glow.emissiveIntensity = glow
    for (const sign of place.signs) sign.emissiveIntensity = outdoor ? (t === 'night' ? 0.75 : t === 'evening' ? 0.45 : 0.12) : 0.3
    // Night lights: the strongest few spots, spread over the place.
    const spots = place.lights.slice()
    const picked: typeof spots = []
    while (picked.length < this.lamps.length && spots.length) {
      let best = 0
      let bestScore = -1
      spots.forEach((spot, index) => {
        const nearest = picked.length ? Math.min(...picked.map((p) => Math.hypot(p.x - spot.x, p.z - spot.z))) : 99
        if (nearest > bestScore) { bestScore = nearest; best = index }
      })
      picked.push(spots.splice(best, 1)[0])
    }
    this.lamps.forEach((lamp, index) => {
      const spot = picked[index]
      lamp.intensity = spot ? lampI : 0
      if (spot) {
        lamp.position.set(spot.x, spot.y, spot.z)
        lamp.color.setHex(spot.colour)
      }
    })
  }

  /** Fit the camera to a map area given in tile units, as the flat map's viewBox does. */
  setView(minX: number, minY: number, width: number, height: number, pxWidth: number, pxHeight: number) {
    if (pxWidth <= 0 || pxHeight <= 0) return
    this.renderer.setSize(pxWidth, pxHeight, false)
    const viewH = height * SQUASH
    const scale = Math.min(pxWidth / width, pxHeight / viewH)
    const halfW = pxWidth / scale / 2
    const halfH = pxHeight / scale / 2
    const cx = minX + width / 2
    const cz = minY + height / 2
    const forward = new THREE.Vector3(0, -Math.sin(PITCH), -Math.cos(PITCH))
    const target = new THREE.Vector3(cx, 0, cz)
    this.camera.position.copy(target).addScaledVector(forward, -60)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(target)
    this.camera.left = -halfW
    this.camera.right = halfW
    this.camera.top = halfH
    this.camera.bottom = -halfH
    this.camera.near = 1
    this.camera.far = 140
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  setPeople(list: PersonView[]) {
    const keep = new Set(list.map((view) => view.id))
    for (const [id, person] of this.people) {
      if (keep.has(id)) continue
      this.scene.remove(person.rig.root)
      disposeRig(person.rig)
      this.people.delete(id)
      this.dirty = true
    }
    for (const view of list) {
      const lookKey = JSON.stringify(view.look)
      let person = this.people.get(view.id)
      if (person && person.lookKey !== lookKey) {
        this.scene.remove(person.rig.root)
        disposeRig(person.rig)
        this.people.delete(view.id)
        person = undefined
      }
      const tx = view.x + 0.5
      const tz = view.y + 0.5
      if (!person) {
        const rig = createCharacter(view.look)
        rig.root.scale.setScalar(PERSON_SCALE)
        this.scene.add(rig.root)
        person = { rig, lookKey, x: tx, z: tz, tx, tz, heading: 0, phase: Math.random() * 6, stride: 0, turning: false, view }
        this.people.set(view.id, person)
      }
      person.tx = tx
      person.tz = tz
      person.view = view
      this.dirty = true
      // Far jumps (a new place, a scene cut) are not walked.
      if (Math.hypot(person.x - tx, person.z - tz) > 3) {
        person.x = tx
        person.z = tz
      }
    }
  }

  private tick() {
    if (this.disposed) return
    this.timer.update()
    const t = this.timer.getElapsed()
    this.frame++
    // Redraw at full speed only while someone moves; standing about, a few
    // times a second is enough for breathing and water, and spares slow computers.
    let busy = this.dirty
    for (const person of this.people.values()) {
      if (Math.hypot(person.tx - person.x, person.tz - person.z) > 0.02 || person.stride > 0.02 || person.turning) busy = true
    }
    if (!busy && t - this.lastDraw < 0.25) return
    const dt = Math.min(t - this.lastDraw, 0.1)
    this.dirty = false
    this.lastDraw = t
    if (this.place?.water) this.place.water.offset.set(t * 0.03, t * 0.015)
    for (const person of this.people.values()) {
      const dx = person.tx - person.x
      const dz = person.tz - person.z
      const dist = Math.hypot(dx, dz)
      const speed = 11 // tiles a second, to keep up with the step timer
      const moving = dist > 0.02
      if (moving) {
        const step = Math.min(dist, speed * dt)
        person.x += (dx / dist) * step
        person.z += (dz / dist) * step
        person.heading = turnTowards(person.heading, Math.atan2(dx, dz), dt * 14)
      } else {
        person.x = person.tx
        person.z = person.tz
        const v = person.view
        if (v.faceX !== undefined && v.faceY !== undefined) {
          const fx = v.faceX + 0.5 - person.x
          const fz = v.faceY + 0.5 - person.z
          if (Math.hypot(fx, fz) > 0.1) person.heading = turnTowards(person.heading, Math.atan2(fx, fz), dt * 5)
        } else person.heading = turnTowards(person.heading, 0, dt * 3)
      }
      person.stride += ((moving ? 1 : 0) - person.stride) * Math.min(1, dt * 10)
      person.phase += dt * (moving ? 16 : 0)
      const rig = person.rig
      person.turning = Math.abs(person.heading - rig.root.rotation.y) > 0.002
      rig.root.position.set(person.x, 0, person.z)
      rig.root.rotation.y = person.heading
      if (person.view.downed) {
        rig.root.rotation.x = -Math.PI / 2
        rig.root.position.y = 0.12
        animateRig(rig, 0, 0, 0)
      } else {
        rig.root.rotation.x = 0
        animateRig(rig, person.phase, person.stride, t + person.phase)
        if (person.view.guard && !moving) poseGuard(rig)
      }
    }
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    this.timer.dispose()
    this.renderer.dispose()
  }
}

/** A person's meshes are built for them alone; the material is shared and kept. */
function disposeRig(rig: Rig): void {
  rig.root.traverse((child) => {
    if (child instanceof THREE.Mesh) child.geometry.dispose()
  })
}

function turnTowards(from: number, to: number, amount: number): number {
  let diff = to - from
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return from + Math.max(-amount, Math.min(amount, diff))
}

/** WebGL is there and works. */
export function canDraw3d(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

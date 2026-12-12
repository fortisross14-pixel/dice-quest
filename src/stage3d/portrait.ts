// Small 3D portraits: head and shoulders of a person, drawn once into an image
// and kept. One hidden renderer serves them all.

import * as THREE from 'three'
import { createCharacter, type Look } from './people'

const SIZE = 112
const cache = new Map<string, string>()
let renderer: THREE.WebGLRenderer | null = null
let broken = false
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(19, 1, 0.1, 20)

function setUp(): THREE.WebGLRenderer | null {
  if (renderer || broken) return renderer
  try {
    const canvas = document.createElement('canvas')
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(1)
    renderer.setSize(SIZE, SIZE, false)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    scene.add(new THREE.HemisphereLight(0xf4f8ff, 0x8a7a6a, 1.5))
    const key = new THREE.DirectionalLight(0xfff2e0, 2.2)
    key.position.set(1.5, 2.5, 3)
    scene.add(key)
    camera.position.set(0.35, 1.62, 2.6)
    camera.lookAt(0, 1.42, 0)
  } catch {
    broken = true
    renderer = null
  }
  return renderer
}

/** A picture of this person's face, as an image address; null if 3D cannot be drawn. */
export function portraitOf(look: Look): string | null {
  const key = JSON.stringify(look)
  const hit = cache.get(key)
  if (hit) return hit
  const r = setUp()
  if (!r) return null
  const rig = createCharacter(look)
  rig.root.rotation.y = 0.28
  rig.armL.rotation.z = -0.07
  rig.armR.rotation.z = 0.07
  scene.add(rig.root)
  r.render(scene, camera)
  const url = r.domElement.toDataURL('image/png')
  scene.remove(rig.root)
  rig.root.traverse((child) => {
    if (child instanceof THREE.Mesh) child.geometry.dispose()
  })
  cache.set(key, url)
  return url
}

// A line-up of generated townspeople, for checking the models. Open under `npm run dev`: /preview/people.html
import * as THREE from 'three'
import { createCharacter, lookFor, animateRig } from '../src/stage3d/people'
import { randomCast } from '../src/content/town'
import { createGame } from '../src/engine/state'
import { PREMADES, WORLD } from '../src/content/world'

const seed = Number(new URLSearchParams(location.search).get('seed') ?? 7)
const game = createGame({ sheet: PREMADES[0].sheet, world: WORLD, seed, campaignId: 'preview', cast: randomCast(seed) })
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(window.devicePixelRatio)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xcfe0ea)
scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x8a7a68, 1.4))
const sun = new THREE.DirectionalLight(0xfff2dc, 2.4)
sun.position.set(4, 8, 6)
sun.castShadow = true
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: 0xb8b4aa }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const actors = Object.values(game.actors)
const rigs = actors.map((actor, index) => {
  const rig = createCharacter(lookFor(actor))
  rig.root.position.set((index % 8) * 0.9 - 3.2, 0, Math.floor(index / 8) * -1.4)
  scene.add(rig.root)
  return rig
})
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100)
camera.position.set(0, 3.2, 7.5)
camera.lookAt(0, 0.9, -0.6)
renderer.setAnimationLoop((time) => {
  rigs.forEach((rig, index) => animateRig(rig, time / 300 + index, index % 3 === 0 ? 1 : 0, time / 1000))
  renderer.render(scene, camera)
})
;(window as unknown as { ready: boolean }).ready = true

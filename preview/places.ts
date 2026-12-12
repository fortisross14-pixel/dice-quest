// Every kind of place in 3D, for checking the look: /preview/places.html?kind=bar&minute=1300
import { PREFABS } from '../src/engine/prefabs'
import { CityScene } from '../src/stage3d/scene'
import { lookFor } from '../src/stage3d/people'
import type { Actor, Location } from '../src/engine/types'

const params = new URLSearchParams(location.search)
const kind = params.get('kind') ?? 'street'
const minute = Number(params.get('minute') ?? 720)
const rows = PREFABS[kind]
const THINGS: Record<string, string[]> = {
  bar: ['Jukebox', 'Brass clock', 'Corner booth', 'Corkboard', 'Pool table', 'Stage'],
  street: ['Parked van', 'Tram stop', 'Noodle counter', 'Bench', 'Bins', 'Phone box'],
  square: ['Statue', 'Newsstand', 'Fountain', 'Bench', 'Campaign stall', 'Noticeboard'],
  alley: ['Dumpster', 'Crates', 'Back door', 'Motorbike', 'Fire escape', 'Puddle'],
  apartment: ['Bed', 'Sofa', 'Desk', 'Fridge', 'Stove', 'Window'],
  office: ['Desk', 'Filing cabinet', 'Computer', 'Water cooler', 'Safe', 'Noticeboard'],
  warehouse: ['Pallets', 'Forklift', 'Crates', 'Shipping manifest', 'Locker', 'Roller shutter'],
  shop: ['Till', 'Fridge', 'Rack of papers', 'Lottery machine', 'Plant', 'Back door'],
  subway: ['Ticket machine', 'Map of the lines', 'Bench', 'Vending machine', 'Bin', 'Turnstiles'],
  car_park: ['Black sedan', 'Ticket machine', 'Pay booth', 'Taxi', 'Barrier', 'Camera'],
  clinic: ['Reception desk', 'Bed', 'Medicine cabinet', 'Computer', 'Plant', 'Vending machine'],
  rooftop: ['Water tank', 'Pigeon coop', 'Satellite dish', 'Deck chairs', 'Hatch', 'Plant pots'],
  park: ['Bandstand', 'Bench', 'Statue', 'Ice-cream cart', 'Bin', 'Memorial'],
  other: ['Table', 'Board', 'Desk', 'Crates', 'Plant', 'Screen'],
}
const exits: Record<string, { x: number; y: number }> = {}
const objects: Location['objects'] = []
const spots: { x: number; y: number }[] = []
rows.forEach((row, y) => [...row].forEach((ch, x) => {
  if (ch === 'A' || ch === 'B' || ch === 'C') exits[`loc_${ch}`] = { x, y }
  if (/[1-6]/.test(ch)) objects.push({ id: `o${ch}`, name: THINGS[kind]?.[Number(ch) - 1] ?? 'Thing', description: '', pos: { x, y } } as Location['objects'][number])
  if (/[a-h@]/.test(ch)) spots.push({ x, y })
}))
const here = { id: `loc_${kind}`, name: kind, district: '', kind, description: '', exits: Object.keys(exits), objects, visited: true, generated: false, hub: false, map: { rows, exits } } as Location
const scene = new CityScene(document.getElementById('c') as HTMLCanvasElement)
scene.setPlace(here, 'x')
scene.setTime(minute)
const fit = () => scene.setView(-0.9, -0.9, 21.8, 15.8, innerWidth, innerHeight)
fit()
addEventListener('resize', fit)
scene.setPeople(spots.map((spot, index) => ({
  id: `p${index}`,
  look: lookFor({ id: `p${index}${kind}`, look: '', role: '', description: '', gender: undefined } as unknown as Actor),
  x: spot.x, y: spot.y, downed: false, guard: false,
})))

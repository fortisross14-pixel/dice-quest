import { describe, expect, it } from 'vitest'
import { produce } from 'immer'
import {
  approachTile, arriveParty, canStop, distance, findPath, isWalkable, key, moveActor, parseMap, samePoint, standingNear,
} from '../src/engine/map'
import { MAP_HEIGHT, MAP_WIDTH, PREFABS } from '../src/engine/prefabs'
import { buildLocation, knownPlaces } from '../src/engine/state'
import { LOCATION_KINDS, applyTool } from '../src/engine/tools'
import type { Location, Point } from '../src/engine/types'
import { newGame } from './helpers'

function sample(kind: string, exits: number, objects: number): Location {
  return buildLocation(
    {
      id: `loc_test_${kind}`, name: kind, district: 'Ropewalk', kind, description: '',
      exits: Array.from({ length: exits }, (_, index) => `loc_exit_${index}`),
      objects: Array.from({ length: objects }, (_, index) => ({ name: `Thing ${index}`, description: '' })),
    },
    false,
  )
}

function reachable(location: Location, from: Point): Set<string> {
  const seen = new Set<string>()
  const map = parseMap(location.map.rows)
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (samePoint({ x, y }, from) || findPath(location, from, { x, y })) seen.add(key({ x, y }))
    }
  }
  return seen
}

describe('map layouts', () => {
  it('has a layout for every kind of place the game master can create', () => {
    for (const kind of LOCATION_KINDS) expect(PREFABS[kind], kind).toBeDefined()
  })

  for (const [kind, rows] of Object.entries(PREFABS)) {
    it(`${kind}: is well formed and fully connected`, () => {
      // Rooms are 20 by 14 (small shops less); streets bigger. Every row the same width.
      expect(rows.length).toBeGreaterThanOrEqual(10)
      for (const row of rows) expect(row, row).toHaveLength(rows[0].length)
      if (!['street', 'square', 'shop_small', 'mansion', 'mansion_upper'].includes(kind)) {
        expect(rows).toHaveLength(MAP_HEIGHT)
        expect(rows[0]).toHaveLength(MAP_WIDTH)
      }
      expect(rows.join('').split('@')).toHaveLength(2)

      const map = parseMap(rows)
      expect(map.doors.length).toBeGreaterThanOrEqual(2)
      expect(map.fixtures.length).toBeGreaterThanOrEqual(4)
      expect(map.spots.length).toBeGreaterThanOrEqual(4)

      // With every door in use, the party can walk from the entry to each door,
      // and can get within two steps of every fixture and standing spot.
      const location = sample(kind, map.doors.length, map.fixtures.length)
      const open = reachable(location, map.entry)
      for (const door of map.doors) expect(open.has(key(door)), `door ${key(door)}`).toBe(true)
      for (const target of [...map.fixtures, ...map.spots]) {
        const near = [...open].some((tile) => {
          const [x, y] = tile.split(',').map(Number)
          return distance({ x, y }, target) <= 2
        })
        expect(near, `nothing reachable near ${key(target)}`).toBe(true)
      }
    })
  }

  it('gives each exit its own door until doors run out, then shares', () => {
    const location = sample('apartment', 5, 2)
    const doors = Object.values(location.map.exits).map(key)
    expect(doors).toHaveLength(5)
    expect(new Set(doors).size).toBe(parseMap(location.map.rows).doors.length)
  })

  it('puts extra objects on open floor when the fixtures are used up', () => {
    const location = sample('car_park', 1, 9)
    const map = parseMap(location.map.rows)
    const spots = location.objects.map((object) => object.pos!)
    expect(new Set(spots.map(key)).size).toBe(9)
    for (const pos of spots.slice(map.fixtures.length)) expect(map.tiles[pos.y][pos.x]).toBe('floor')
  })

  it('treats an unused door as wall', () => {
    const location = sample('bar', 1, 0)
    const map = parseMap(location.map.rows)
    expect(isWalkable(location, map.doors[0])).toBe(true)
    expect(isWalkable(location, map.doors[1])).toBe(false)
  })
})

describe('people on the map', () => {
  it('starts with everyone on their own walkable tile', () => {
    const state = newGame()
    const here = state.locations[state.currentLocationId]
    const present = Object.values(state.actors).filter((actor) => actor.locationId === here.id)
    expect(present.length).toBe(4)
    expect(new Set(present.map((actor) => key(actor.pos!))).size).toBe(4)
    for (const actor of present) expect(isWalkable(here, actor.pos!)).toBe(true)
    // Every authored location has a map, and people elsewhere are placed too.
    for (const location of Object.values(state.locations)) expect(location.map.rows.length).toBeGreaterThanOrEqual(10)
    expect(state.actors.npc_noor_halabi.pos).not.toBeNull()
  })

  it('walks the player around walls, never onto furniture or other people', () => {
    const state = newGame()
    const here = state.locations[state.currentLocationId]
    const mara = state.actors.npc_mara_voss
    const moved = produce(state, (draft) => {
      expect(moveActor(draft, 'pc', { x: 0, y: 0 })).toBeNull()
      expect(moveActor(draft, 'pc', mara.pos!)).toBeNull()
      const path = moveActor(draft, 'pc', { x: 17, y: 2 })!
      expect(path.length).toBeGreaterThan(5)
      for (const step of path) expect(isWalkable(here, step)).toBe(true)
      // Each step is to a neighbouring tile.
      let last = state.actors.pc.pos!
      for (const step of path) {
        expect(distance(last, step)).toBe(1)
        last = step
      }
    })
    expect(moved.actors.pc.pos).toEqual({ x: 17, y: 2 })
    expect(state.actors.pc.pos).not.toEqual({ x: 17, y: 2 })
  })

  it('finds a place to stand next to a person, across the counter if need be', () => {
    const state = newGame()
    const mara = state.actors.npc_mara_voss
    const tile = approachTile(state, 'pc', mara.pos!)!
    expect(distance(tile, mara.pos!)).toBeLessThanOrEqual(2)
    expect(canStop(state, state.locations[state.currentLocationId], tile, 'pc')).toBe(true)
    const near = produce(state, (draft) => void moveActor(draft, 'pc', tile))
    expect(standingNear(near, 'pc').actors.map((actor) => actor.id)).toContain('npc_mara_voss')
  })

  it('arrives through the door that leads back where the party came from', () => {
    const state = produce(newGame(), (draft) => {
      expect(applyTool(draft, 'travel', { location: 'loc_ropewalk_alley' }).ok).toBe(true)
    })
    const alley = state.locations.loc_ropewalk_alley
    const door = alley.map.exits.loc_stopped_clock
    expect(distance(state.actors.pc.pos!, door)).toBeLessThanOrEqual(1)
    expect(state.actors.pc.locationId).toBe('loc_ropewalk_alley')
  })

  it('places new people and things made by the game master', () => {
    const state = produce(newGame(), (draft) => {
      applyTool(draft, 'create_npc', {
        name: 'Iris Bell', role: 'courier', description: '', wants: '', tier: 'minor',
        strengths: ['reflex'], trained: ['driving'], knack: 'none', attitude: 'neutral',
      })
      applyTool(draft, 'add_object', { name: 'Dropped wallet', description: 'Brown leather.' })
      applyTool(draft, 'create_location', {
        name: 'Cellar', kind: 'warehouse', district: 'Ropewalk', description: 'Damp.', objects: [{ name: 'Safe', description: '' }],
      })
      applyTool(draft, 'set_actor_location', { actor: 'Old Anselm', location: 'away' })
    })
    const here = state.locations[state.currentLocationId]
    const iris = Object.values(state.actors).find((actor) => actor.name === 'Iris Bell')!
    expect(iris.pos && canStop(state, here, iris.pos, iris.id)).toBe(true)
    expect(here.objects.find((object) => object.name === 'Dropped wallet')!.pos).not.toBeNull()
    expect(here.map.exits.loc_cellar).toBeDefined()
    expect(state.locations.loc_cellar.map.exits[here.id]).toBeDefined()
    expect(state.locations.loc_cellar.objects[0].pos).not.toBeNull()
    expect(state.actors.npc_old_anselm.pos).toBeNull()
  })

  it('lets the party reach district hubs from anywhere, but not unknown places', () => {
    const state = newGame()
    expect(knownPlaces(state).map((place) => place.id)).toContain('loc_gate_nine')
    const next = produce(state, (draft) => {
      const unknown = Object.values(draft.locations).find((place) => place.building?.street === 'loc_brine_road')!
      expect(applyTool(draft, 'travel', { location: unknown.id }).ok).toBe(false)
      expect(applyTool(draft, 'travel', { location: 'loc_gate_nine' }).ok).toBe(true)
      arriveParty(draft, null)
    })
    expect(next.currentLocationId).toBe('loc_gate_nine')
    expect(next.clock.minute).toBe(state.clock.minute + 30)
  })
})

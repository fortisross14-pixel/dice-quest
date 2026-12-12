import { describe, expect, it } from 'vitest'
import { STREETS } from '../src/content/city'
import { LOT_DOORS, atWork, whereNow } from '../src/engine/city'
import { isWalkable, parseMap } from '../src/engine/map'
import { knownPlaces } from '../src/engine/state'
import { townGame } from './helpers'

describe('the city grid', () => {
  it('lays out twelve streets, each with eight buildings behind its doors', () => {
    const state = townGame()
    const streets = Object.values(state.locations).filter((location) => location.grid)
    expect(streets).toHaveLength(STREETS.length)
    for (const street of streets) {
      const lots = Object.keys(street.map.exits).filter((id) => state.locations[id].building)
      expect(lots, street.name).toHaveLength(LOT_DOORS.length)
      for (const id of lots) {
        const building = state.locations[id]
        expect(building.building!.street).toBe(street.id)
        expect(building.exits).toContain(street.id)
        expect(isWalkable(street, street.map.exits[id])).toBe(true)
      }
    }
  })

  it('joins streets to their neighbours along the rows and across them', () => {
    const state = townGame()
    const tallow = state.locations.loc_tallow_street
    expect(tallow.exits).toEqual(expect.arrayContaining(['loc_paper_street', 'loc_hawser_lane', 'loc_clocktower_square', 'loc_stopped_clock', 'loc_home']))
    for (const street of Object.values(state.locations).filter((location) => location.grid)) {
      for (const exit of street.exits.filter((id) => state.locations[id].grid)) expect(state.locations[exit].exits, `${street.name} ↔ ${exit}`).toContain(street.id)
      // A road that leads nowhere is road, not a door.
      const doors = parseMap(street.map.rows).doors
      expect(doors.length).toBe(Object.keys(street.map.exits).length)
    }
  })

  it('puts every street on the city map, and buildings once you know them', () => {
    const state = townGame()
    const known = knownPlaces(state).map((place) => place.id)
    for (const spec of STREETS) expect(known).toContain(spec.id)
    const someone = Object.values(state.actors).find((actor) => actor.persona?.homeId && actor.persona.homeId !== state.currentLocationId)!
    expect(known).not.toContain(someone.persona!.homeId)
    someone.persona!.known!.residence = true
    expect(knownPlaces(state).map((place) => place.id)).toContain(someone.persona!.homeId)
  })
})

describe('people and their buildings', () => {
  it('gives every resident a home, and every job with a building a workplace and a shift', () => {
    for (const seed of [1, 2, 3, 777]) {
      const state = townGame(seed)
      const people = Object.values(state.actors).filter((actor) => actor.persona)
      for (const actor of people) {
        const persona = actor.persona!
        expect(state.locations[persona.homeId!]?.building, actor.name).toBeDefined()
        expect(persona.profile!.residence).toContain(state.locations[persona.homeId!].name)
        if (persona.workId) {
          expect(persona.shift!.days.length).toBeGreaterThan(0)
          expect(persona.profile!.job).toContain(' at ')
        }
      }
      expect(people.filter((actor) => actor.persona!.workId && state.locations[actor.persona!.workId].building).length).toBeGreaterThan(people.length / 3)
    }
  })

  it('moves people through the day: at work in their shift, home asleep at night', () => {
    const state = townGame(5)
    const worker = Object.values(state.actors).find((actor) => actor.persona?.workId && actor.persona.shift && actor.persona.shift.from < actor.persona.shift.to)!
    const shift = worker.persona!.shift!
    // Day 4 is a Monday; find a working day.
    let day = 4
    while (!shift.days.includes((day - 1 + 4) % 7)) day++
    state.clock = { day, minute: (shift.from + 1) * 60 }
    expect(atWork(worker, state.clock.day, state.clock.minute)).toBe(true)
    expect(whereNow(state, worker)).toBe(worker.persona!.workId)
    state.clock = { day, minute: 3 * 60 }
    expect(whereNow(state, worker)).toBe(worker.persona!.homeId)
  })
})

// The city as a street grid: twelve streets, each a crossroads with eight
// buildings, joined end to end and across. Every building is a place you can go
// into, and every resident lives in one of them and works in another, or has
// no work. Built once at the start of a game, from the seed.

import { BUILDING_TYPES, DISTRICT_MIX, FIXED_BUILDINGS, NAME_FIRSTS, NAME_SURNAMES, NAME_THINGS, RENTALS, STREETS, UPSTAIRS_OBJECTS, type BuildingType } from '../content/city'
import { MEET_AT, absolute, sameSlot, slotAt, weekdayIndex } from './calendar'
import { freeTimePlan, isOpenOnDay, shiftsFor, staffPerShift } from './crowd'
import type { Workplace } from '../content/townsfolk'
import { parseMap } from './map'
import { nextFloat } from './rng'
import { buildLocation, uniqueId } from './state'
import type { Actor, GameState, Location, Point, RngState } from './types'

/** Night for habits: 20:00 to 05:00 (as engine/people.ts). */
const isNightTime = (minute: number) => minute >= 20 * 60 || minute < 5 * 60

/** Which door of a street goes where. */
export const LOT_DOORS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const
const ROAD_DOORS = { N: [0, -1], S: [0, 1], W: [-1, 0], X: [1, 0] } as const

export function buildingType(id: string | undefined): BuildingType | undefined {
  return BUILDING_TYPES.find((type) => type.id === id)
}

const pick = <T,>(rng: RngState, list: readonly T[]): T => list[Math.floor(nextFloat(rng) * list.length)]

function doorPoint(location: Location, letter: string): Point | null {
  const index = [...location.map.rows.join('')].indexOf(letter)
  if (index < 0) return null
  const width = location.map.rows[0].length
  return { x: index % width, y: Math.floor(index / width) }
}

function fillName(rng: RngState, pattern: string, street: string, taken: Set<string>): string {
  for (let attempt = 0; attempt < 12; attempt++) {
    const surname = pick(rng, NAME_SURNAMES)
    const name = pattern
      .replace('{street}', street.replace(/^The /, ''))
      .replace('{surname2}', pick(rng, NAME_SURNAMES.filter((other) => other !== surname)))
      .replace('{surname}', surname)
      .replace('{first}', pick(rng, NAME_FIRSTS))
      .replace('{thing2}', pick(rng, NAME_THINGS))
      .replace('{thing}', pick(rng, NAME_THINGS))
      .replace('{n}', String(2 + Math.floor(nextFloat(rng) * 60)))
    if (!taken.has(name)) {
      taken.add(name)
      return name
    }
  }
  const fallback = `${street} no. ${taken.size + 1}`
  taken.add(fallback)
  return fallback
}

/** Lays out the streets and their buildings. Pass a draft of a new game. */
export function buildCity(state: GameState): void {
  const rng = state.rng
  const names = new Set(Object.values(state.locations).map((location) => location.name))
  const at = new Map<string, string>()
  for (const spec of STREETS) {
    let street = state.locations[spec.id]
    if (!street) {
      street = buildLocation({
        id: spec.id, name: spec.name, district: spec.district, kind: spec.kind ?? 'street', description: spec.description ?? '',
        exits: [], objects: [{ name: 'Bus stop', description: 'A shelter, a timetable and a bench with a view of the whole street.' }, { name: 'Bins', description: 'Overflowing. Collection day was yesterday.' }],
        hub: true,
      }, false)
      state.locations[spec.id] = street
    } else if (street.kind === 'street' || street.kind === 'square') {
      // Lay the base world's street out again as a crossroads.
      street.map = { rows: [], exits: {} }
      const again = buildLocation({ id: street.id, name: street.name, district: street.district, kind: street.kind, description: street.description, exits: [], objects: street.objects.map((object) => ({ name: object.name, description: object.description })), hub: true }, false)
      street.map = again.map
      street.objects = again.objects
      street.exits = []
    }
    street.hub = true
    street.grid = { col: spec.col, row: spec.row }
    at.set(`${spec.col},${spec.row}`, spec.id)
  }

  for (const spec of STREETS) {
    const street = state.locations[spec.id]
    const lots: (string | null)[] = LOT_DOORS.map(() => null)
    // Buildings of the base world keep their street, in door order.
    for (const [id, fixed] of Object.entries(FIXED_BUILDINGS)) {
      const building = state.locations[id]
      if (!building || fixed.street !== spec.id) continue
      building.building = { type: fixed.type, street: spec.id }
      lots[lots.indexOf(null)] = id
    }
    // The rest are the street's own buildings (content/city.ts), in door order;
    // a street that lists fewer than its doors fills up from its district's mix.
    const mix = DISTRICT_MIX[spec.district] ?? ['flats', 'grocer', 'cafe', 'office']
    const free = lots.filter((lot) => lot === null).length
    const types = [...spec.lots]
    while (types.length < free) types.push(pick(rng, mix))
    for (const typeId of types.slice(0, free)) {
      const type = buildingType(typeId) ?? BUILDING_TYPES[0]
      const name = fillName(rng, pick(rng, type.names), street.name, names)
      const id = uniqueId('loc', name, (candidate) => candidate in state.locations)
      const building = buildLocation({
        id, name, district: spec.district, kind: type.kind, description: pick(rng, type.description),
        exits: [spec.id], objects: type.objects,
      }, true)
      building.building = { type: type.id, street: spec.id }
      state.locations[id] = building
      lots[lots.indexOf(null)] = id
    }

    // Doors: each lot's own letter; the road ends lead to the next streets.
    street.map.exits = {}
    const exits: string[] = []
    lots.forEach((id, index) => {
      if (!id) return
      const door = doorPoint(street, LOT_DOORS[index])
      if (!door) return
      street.map.exits[id] = door
      exits.push(id)
      const building = state.locations[id]
      if (!building.exits.includes(spec.id)) {
        building.exits.push(spec.id)
        const free = parseMap(building.map.rows).doors.find((point) => !Object.values(building.map.exits).some((used) => used.x === point.x && used.y === point.y))
        if (free) building.map.exits[spec.id] = { ...free }
      }
    })
    const rows = [...street.map.rows]
    for (const [letter, [dx, dy]] of Object.entries(ROAD_DOORS)) {
      const next = at.get(`${spec.col + dx},${spec.row + dy}`)
      const door = doorPoint(street, letter)
      if (!door) continue
      if (next) {
        street.map.exits[next] = door
        exits.push(next)
      } else {
        // The road carries on out of the city's edge: road, not a door.
        const row = rows[door.y]
        rows[door.y] = row.slice(0, door.x) + (street.kind === 'square' ? '.' : ':') + row.slice(door.x + 1)
      }
    }
    street.map.rows = rows
    street.exits = exits
  }

  // Big houses have an upstairs.
  for (const house of Object.values(state.locations).filter((location) => location.building?.type === 'mansion')) {
    const id = `${house.id}_upstairs`
    const upstairs = buildLocation({ id, name: `${house.name}, upstairs`, district: house.district, kind: 'mansion_upper', description: 'The upstairs landing: thick carpet, closed doors, a long window over the park.', exits: [house.id], objects: UPSTAIRS_OBJECTS }, false)
    upstairs.building = { type: 'mansion_upper', street: house.building!.street }
    upstairs.floorOf = house.id
    state.locations[id] = upstairs
    house.exits.push(id)
    const door = parseMap(house.map.rows).doors.find((point) => !Object.values(house.map.exits).some((used) => used.x === point.x && used.y === point.y))
    if (door) house.map.exits[id] = { ...door }
  }

  // One home to let in every district, known from the start (the papers carry the ads).
  for (const [district, wanted] of Object.entries(RENTALS)) {
    const options = Object.values(state.locations).filter((location) => location.district === district && location.building?.type === wanted.type && location.id !== 'loc_home' && (!wanted.street || location.building.street === wanted.street))
    const home = options[0]
    if (!home) continue
    home.rental = { weekly: wanted.weekly }
    home.known = true
  }
}

/** Every business with the shifts that keep it staffed, for the townsfolk generator. */
export function workplacesOf(state: GameState): Workplace[] {
  const out: Workplace[] = []
  for (const location of Object.values(state.locations)) {
    const type = location.building?.type
    if (!type || location.id === 'loc_home') continue
    const shifts = shiftsFor(type)
    if (!shifts.length || (buildingType(type)?.homes ?? 0) > 0 && type !== 'motel' && type !== 'tower') continue
    if (type === 'empty' || type === 'flats' || type === 'house' || type === 'mansion') continue
    const days = [0, 1, 2, 3, 4, 5, 6].filter((day) => isOpenOnDay(type, day))
    // One entry per person: a workplace with the one shift they cover.
    for (const shift of shifts) {
      for (let n = 0; n < staffPerShift(type); n++) out.push({ id: location.id, type, district: location.district, street: location.building!.street, shifts: [{ ...shift, days }] })
    }
  }
  return out
}

/** Street ids by district. */
export function streetsByDistrict(state: GameState): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const location of Object.values(state.locations)) if (location.grid) (out[location.district] ??= []).push(location.id)
  return out
}

/** Every home the player has: their first room, and what they rent (with its upstairs). */
export function playerHomes(state: GameState): Set<string> {
  const homes = new Set(['loc_home', ...Object.keys(state.rentals ?? {}), ...Object.entries(state.owned ?? {}).filter(([, own]) => !own.letOut).map(([id]) => id)])
  for (const location of Object.values(state.locations)) if (location.floorOf && homes.has(location.floorOf)) homes.add(location.id)
  return homes
}

/** The street a place is on (itself, for a street). */
export function streetOf(state: GameState, locationId: string): Location | undefined {
  const location = state.locations[locationId]
  if (!location) return undefined
  if (location.grid) return location
  return location.building ? state.locations[location.building.street] : undefined
}

/** "Rourke's Laundrette, Hawser Lane". */
export function address(state: GameState, locationId: string): string {
  const location = state.locations[locationId]
  if (!location) return ''
  const street = streetOf(state, locationId)
  return street && street.id !== location.id ? `${location.name}, ${street.name}` : location.name
}

// --- People and their buildings ------------------------------------------------------

const JOBLESS = /retired|unemployed|out of work|heir|trust fund|drifter|homeless|between jobs/

/** Where someone works, from what they do: the best-fitting building, nearest first. */
function workplaceFor(state: GameState, actor: Actor, near: string, taken: Map<string, number>): string | null {
  const persona = actor.persona!
  const job = `${persona.profile?.job ?? ''} ${actor.role}`.toLowerCase()
  if (JOBLESS.test(job) && !/bar|shop|stall/.test(job)) return null
  const hangout = state.locations[persona.home]
  // Someone who hangs out in a building that fits their job works there.
  const fits = (location: Location) => {
    const type = buildingType(location.building?.type)
    return !!type && type.jobs.test(job)
  }
  if (hangout && fits(hangout)) return hangout.id
  // A job named after a place ("owner of the Stopped Clock"), or one done out in
  // the open (a cart, a stall, a gate, a lobby), is done where they hang out.
  const named = Object.values(state.locations).find((location) => location.building && job.includes(location.name.toLowerCase().replace(/^the /, '')))
  if (named) return named.id
  if (hangout && /cart|stall|kiosk|gate|guard|lobby|greeter|busker|vendor|runner|lookout|market/.test(job)) return hangout.id
  const district = hangout?.district ?? state.locations[near]?.district
  const options = Object.values(state.locations).filter(fits)
  // No building of their trade (a runner, a fixer, a guard on the plaza): their
  // work is wherever they hang out.
  if (!options.length) return null
  options.sort((a, b) => Number(b.district === district) - Number(a.district === district) || (taken.get(a.id) ?? 0) - (taken.get(b.id) ?? 0))
  return options[0].id
}

function homeFor(state: GameState, actor: Actor, work: string | null, used: Map<string, number>): string | null {
  const persona = actor.persona!
  const words = `${persona.profile?.residence ?? ''}`.toLowerCase()
  const homes = Object.values(state.locations).filter((location) => (buildingType(location.building?.type)?.homes ?? 0) > 0 && location.id !== 'loc_home' && !location.rental)
  const space = (location: Location) => (used.get(location.id) ?? 0) < (buildingType(location.building?.type)?.homes ?? 0)
  const anchor = state.locations[work ?? persona.home] ?? state.locations[persona.home]
  const wanted = /motel/.test(words) ? 'motel' : /glass|tower|apartment in glasshouse/.test(words) ? 'tower' : /house/.test(words) ? 'house' : null
  // Their class decides the kind of home (a mansion, a house, a flat, a motel room);
  // then the district they belong to.
  const district = state.locations[persona.home]?.district ?? anchor?.district
  const cls = persona.cls
  const rank = (location: Location) => {
    const home = buildingType(location.building?.type)
    return (cls && home?.cls === cls ? 5 : 0) +
      (cls && home?.cls && home.cls !== cls && (cls === 'rich' || home.cls === 'rich') ? -6 : 0) +
      (wanted && location.building?.type === wanted ? 2 : 0) +
      (location.district === district ? 3 : 0)
  }
  const choice = homes.filter(space).sort((a, b) => rank(b) - rank(a))[0] ?? homes[0]
  return choice?.id ?? null
}

/** A shift for a job at a building: day work on weekdays, night work late in the week. */
function shiftFor(state: GameState, actor: Actor, workId: string): { days: number[]; from: number; to: number } {
  const type = buildingType(state.locations[workId].building?.type)
  const [open] = type?.hours ?? [9, 17]
  const night = open >= 15 || actor.persona?.schedule === 'night' || /night/.test(`${actor.role} ${actor.persona?.profile?.job ?? ''}`.toLowerCase())
  const seed = [...actor.id].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  if (night) {
    const from = Math.max(open, 18)
    return { days: [2, 3, 4, 5, 6], from, to: (from + 8) % 24 }
  }
  // Day work starts early and is over by four, so the late afternoon (when a
  // stranger arrives in town) finds people out and about.
  const from = Math.min(8, open === 0 ? 7 + (seed % 2) : Math.max(open, 7))
  const to = Math.min(from + 8, 16)
  const office = type?.id === 'office' || type?.id === 'library'
  return { days: office ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5].filter((day) => day !== seed % 6), from, to }
}

/** Gives every resident a home and, unless they have no job, a workplace and a shift. Pass a draft. */
export function settleTown(state: GameState): void {
  const workers = new Map<string, number>()
  const residents = new Map<string, number>()
  const people = Object.values(state.actors).filter((actor) => actor.kind === 'npc' && actor.persona)
  for (const actor of people) {
    const persona = actor.persona!
    // Townsfolk come with their workplace and shift; the cast's follow from their jobs.
    const preset = persona.workId && persona.shift ? persona.workId : null
    const work = preset ?? workplaceFor(state, actor, state.currentLocationId, workers)
    persona.workId = work
    if (work) {
      workers.set(work, (workers.get(work) ?? 0) + 1)
      if (!preset) persona.shift = shiftFor(state, actor, work)
      // A steady job they offer is at their own workplace.
      if (persona.hiring && state.locations[persona.hiring.placeId]?.grid) persona.hiring.placeId = work
    }
    const home = homeFor(state, actor, work, residents)
    if (home) {
      persona.homeId = home
      residents.set(home, (residents.get(home) ?? 0) + 1)
    }
    if (persona.profile) {
      if (home) persona.profile.residence = `${state.locations[home].building?.type === 'house' ? 'a house' : 'a flat'} at ${address(state, home)}`
      if (work && !persona.profile.job.includes(' at ')) persona.profile.job = `${persona.profile.job} at ${address(state, work)}`
    }
  }
}

function inShift(shift: { days: number[]; from: number; to: number }, day: number, minute: number): boolean {
  const hour = minute / 60
  const today = weekdayIndex(day)
  if (shift.from < shift.to) return shift.days.includes(today) && hour >= shift.from && hour < shift.to
  // A night shift: the evening it starts, or the small hours after.
  if (hour >= shift.from) return shift.days.includes(today)
  return hour < shift.to && shift.days.includes((today + 6) % 7)
}

/** Is this person at work now? */
export function atWork(actor: Actor, day: number, minute: number): boolean {
  const persona = actor.persona
  return !!persona?.workId && !!persona.shift && inShift(persona.shift, day, minute)
}

/** Has this person free time now: not working, not asleep, not out of action? */
function isFree(state: GameState, id: string): boolean {
  const actor = state.actors[id]
  const persona = actor.persona
  if (!persona || actor.conditions.includes('downed') || state.flags[`gone_${id}`] || state.party.memberIds.includes(id)) return false
  const { day, minute } = state.clock
  if (atWork(actor, day, minute)) return false
  const hour = minute / 60
  const lateRiser = persona.schedule === 'night' || (persona.shift && persona.shift.from >= 18)
  return !(lateRiser ? hour >= 5 && hour < 12 : hour >= 1 && hour < 7)
}

/**
 * Where someone is at this hour: at work in their shift, asleep at home at night
 * (late risers in the morning), and otherwise where they like to be, or home.
 */
export function whereNow(state: GameState, actor: Actor): string | null {
  const persona = actor.persona
  if (!persona) return actor.locationId
  const plan = planNow(state, actor.id)
  if (plan) return plan.placeId
  const { day, minute } = state.clock
  if (atWork(actor, day, minute)) return persona.workId!
  const hour = minute / 60
  const lateRiser = persona.schedule === 'night' || (persona.shift && persona.shift.from >= 18)
  const asleep = lateRiser ? hour >= 5 && hour < 12 : hour >= 1 && hour < 7
  if (asleep) return persona.homeId ?? null
  if (persona.folk) {
    // The city's rhythm: open places fill as they should at this hour.
    const plan = freeTimePlan(state, (id) => isFree(state, id))
    return plan.get(actor.id) ?? persona.homeId ?? null
  }
  const out = persona.schedule === 'any' || (persona.schedule === 'night' ? isNightTime(minute) : !isNightTime(minute))
  if (out) return persona.home
  return persona.homeId ?? null
}

/** A plan this person has with the party right now, if any: they will be there, waiting. */
export function planNow(state: GameState, actorId: string): NonNullable<GameState['plans']>[string] | undefined {
  const current = slotAt(state.clock.day, state.clock.minute)
  const clock = absolute(state.clock.day, state.clock.minute)
  return Object.values(state.plans ?? {}).find((plan) => plan.personId === actorId && plan.status === 'planned' && sameSlot(current, plan) &&
    clock >= absolute(plan.day, plan.minute ?? MEET_AT[plan.slot]) - 60)
}

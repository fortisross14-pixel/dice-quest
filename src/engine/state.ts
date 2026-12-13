import { buildCity, settleTown, streetsByDistrict, workplacesOf } from './city'
import { decayNeeds } from './needs'
import { updateSchedules } from './people'
import { townsfolk } from '../content/townsfolk'
import { applyCast, castToNpcs, type CastSpec } from './cast'
import { freshFactions } from './world'
import { seedStorylines } from './storylines'
import { actorFromSheet, derivedMaxHp, derivedMaxStrain, type CharacterSheet } from './character'
import { arriveParty, layoutLocation, placeActor } from './map'
import { ATTRIBUTES, CREATION, clamp, type AttributeId, type KnackId, type SkillId } from './rules'
import {
  SAVE_VERSION,
  type Actor, type Chip, type GameState, type Item, type Location, type LogBlock,
} from './types'

export type NpcTier = 'minor' | 'capable' | 'dangerous'

export interface NpcSpec {
  id?: string
  name: string
  role: string
  description: string
  wants: string
  tier: NpcTier
  strengths: AttributeId[]
  trained: SkillId[]
  knack: KnackId | null
  attitude: number
  locationId: string | null
  /** Which standing spot of the map to use: 0 is spot "a". */
  spot?: number
}

export interface LocationSpec {
  id: string
  name: string
  district: string
  kind: string
  description: string
  exits: string[]
  objects: { name: string; description: string }[]
  hub?: boolean
}

/** The authored starting world, supplied by src/content. */
export interface WorldContent {
  districts: string[]
  startLocationId: string
  locations: LocationSpec[]
  npcs: NpcSpec[]
}

const TIERS: Record<NpcTier, { level: number; base: number; strong: number }> = {
  minor: { level: 1, base: 0, strong: 1 },
  capable: { level: 2, base: 0, strong: 2 },
  dangerous: { level: 4, base: 1, strong: 3 },
}

export function slug(text: string): string {
  const cleaned = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned.slice(0, 32) || 'x'
}

export function uniqueId(prefix: string, name: string, taken: (id: string) => boolean): string {
  const base = `${prefix}_${slug(name)}`
  let id = base
  for (let n = 2; taken(id); n++) id = `${base}_${n}`
  return id
}

export function buildNpc(spec: NpcSpec, id: string): Actor {
  const tier = TIERS[spec.tier]
  const attributes = {} as Record<AttributeId, number>
  for (const attribute of ATTRIBUTES) {
    attributes[attribute] = spec.strengths.includes(attribute) ? tier.strong : tier.base
  }
  const base = { attributes, level: tier.level, talents: [], knack: spec.knack }
  // Toughness: a capable person fights like a level 2 but has a level 1's health,
  // so a brawl with one takes a handful of hits (tests/balance.test.ts). Only the
  // dangerous get the full health of their level.
  const maxHp = derivedMaxHp(spec.tier === 'dangerous' ? base : { ...base, level: 1 })
  const maxStrain = derivedMaxStrain(base)
  return {
    ...base,
    id,
    name: spec.name,
    kind: 'npc',
    role: spec.role,
    description: spec.description,
    wants: spec.wants,
    trained: [...new Set(spec.trained)].slice(0, 5),
    hp: maxHp,
    maxHp,
    strain: maxStrain,
    maxStrain,
    conditions: [],
    attitude: clamp(spec.attitude, -2, 2),
    locationId: spec.locationId,
    pos: null,
    met: false,
  }
}

export function buildLocation(spec: LocationSpec, generated: boolean): Location {
  const location: Location = {
    id: spec.id,
    name: spec.name,
    district: spec.district,
    kind: spec.kind,
    description: spec.description,
    exits: [...spec.exits],
    objects: spec.objects.map((object, index) => ({
      id: `${spec.id.replace(/^loc_/, 'obj_')}_${slug(object.name)}_${index}`,
      name: object.name,
      description: object.description,
      pos: null,
    })),
    visited: false,
    generated,
    hub: spec.hub ?? false,
    map: { rows: [], exits: {} },
  }
  layoutLocation(location)
  return location
}

export function createGame(options: {
  sheet: CharacterSheet
  world: WorldContent
  seed: number
  campaignId: string
  /** This game's town: its people, background and opening. */
  cast: CastSpec
  /** The townsfolk who fill the city. Off only for small test scenes. */
  crowd?: boolean
}): GameState {
  const { sheet, world, cast } = options
  const start = cast.start in Object.fromEntries(world.locations.map((spec) => [spec.id, true])) ? cast.start : world.startLocationId
  const player = actorFromSheet(sheet, 'pc')
  player.locationId = start

  const actors: Record<string, Actor> = { [player.id]: player }
  const spots: { id: string; spot?: number }[] = []
  // The cast carries the story; the townsfolk (added once the city is built) fill it.
  const { specs, ids } = castToNpcs(cast)
  for (const spec of specs) {
    const id = spec.id ?? uniqueId('npc', spec.name, (candidate) => candidate in actors)
    actors[id] = buildNpc(spec, id)
    spots.push({ id, spot: spec.spot })
  }
  const locations: Record<string, Location> = {}
  for (const spec of world.locations) locations[spec.id] = buildLocation(spec, false)
  locations[start].visited = true

  const inventory: Item[] = []
  for (const name of sheet.gear) addItem(inventory, name, '', 1)

  const state: GameState = {
    version: SAVE_VERSION,
    campaignId: options.campaignId,
    rng: { seed: options.seed | 0 },
    clock: { day: 1, minute: 16 * 60 + 30 },
    playerId: player.id,
    party: { memberIds: [player.id], money: CREATION.startingMoney, inventory, lastLongRestDay: 0 },
    actors,
    locations,
    districts: [...world.districts],
    currentLocationId: start,
    quests: {},
    facts: [],
    journal: [],
    hook: sheet.hook,
    log: [],
    nextLogId: 1,
    choices: [],
    flags: {},
    town: null,
    offers: {},
    combat: null,
    heat: {},
    factions: freshFactions(),
    encounter: null,
    agenda: [],
    jobs: {},
    storylines: {},
  }
  // The player's needs and temperament start here.
  decayNeeds(state)
  if (sheet.temperament) state.actors[player.id].temperament = { ...sheet.temperament }
  buildCity(state)
  applyCast(state, cast, ids)
  // The townsfolk: staff for every business, shift by shift, then residents.
  const folk = options.crowd === false ? [] : townsfolk(options.seed, cast.people, workplacesOf(state), streetsByDistrict(state))
  const folkNpcs = castToNpcs({ ...cast, people: folk })
  for (const spec of folkNpcs.specs) state.actors[spec.id!] = buildNpc(spec, spec.id!)
  applyCast(state, { ...cast, people: folk }, folkNpcs.ids)
  settleTown(state)
  seedStorylines(state)
  for (const { id, spot } of spots) {
    const actor = state.actors[id]
    if (actor.locationId) placeActor(state, actor, actor.locationId, spot)
  }
  // Everyone where their day puts them at the start, so nobody walks off at once.
  updateSchedules(state)
  arriveParty(state, null)
  return state
}

/**
 * Places the party can travel to from anywhere: every street, places already
 * visited, and the homes and workplaces of people whose address or job the
 * party has found out.
 */
export function knownPlaces(state: GameState): Location[] {
  const learned = new Set<string>()
  for (const actor of Object.values(state.actors)) {
    const persona = actor.persona
    if (!persona) continue
    if (persona.homeId && persona.known?.residence) learned.add(persona.homeId)
    if (persona.workId && persona.known?.job) learned.add(persona.workId)
  }
  // Your own places are always on the map.
  learned.add('loc_home')
  for (const id of Object.keys(state.rentals ?? {})) learned.add(id)
  return Object.values(state.locations).filter((location) => location.hub || location.visited || location.known || learned.has(location.id))
}

// --- Lookups -----------------------------------------------------------------

function normalise(text: string): string {
  return text.trim().replace(/^\[|\]$/g, '').toLowerCase()
}

/** Finds an actor by id or by name. The game master may use either. */
export function resolveActor(state: GameState, ref: string): Actor | undefined {
  const key = normalise(ref)
  if (!key || key === 'none') return undefined
  if (key === 'player' || key === 'you' || key === 'pc') return state.actors[state.playerId]
  if (state.actors[key]) return state.actors[key]
  const all = Object.values(state.actors)
  return (
    all.find((actor) => actor.name.toLowerCase() === key) ??
    all.find((actor) => actor.name.toLowerCase().split(/\s+/).includes(key))
  )
}

export function resolveLocation(state: GameState, ref: string): Location | undefined {
  const key = normalise(ref)
  if (!key || key === 'none') return undefined
  if (key === 'here') return state.locations[state.currentLocationId]
  if (state.locations[key]) return state.locations[key]
  return Object.values(state.locations).find((location) => location.name.toLowerCase() === key)
}

export function presentActors(state: GameState): Actor[] {
  return Object.values(state.actors).filter(
    (actor) => actor.locationId === state.currentLocationId && !state.party.memberIds.includes(actor.id),
  )
}

/** Everyone sharing a location with the party counts as met from then on. */
export function markPresentMet(state: GameState): void {
  for (const actor of Object.values(state.actors)) {
    if (actor.locationId === state.currentLocationId) actor.met = true
  }
}

export function partyMembers(state: GameState): Actor[] {
  return state.party.memberIds.map((id) => state.actors[id])
}

// --- Small mutations (pass a draft) --------------------------------------------

/** How much story the game keeps. Older lines drop off; the journal keeps the important parts. */
export const LOG_LIMIT = 300

export function pushLog(state: GameState, block: DistributiveOmit<LogBlock, 'id'>): void {
  state.log.push({ ...block, id: state.nextLogId++ } as LogBlock)
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT)
}

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never

export function pushChips(state: GameState, chips: Chip[]): void {
  if (chips.length === 0) return
  const last = state.log[state.log.length - 1]
  if (last?.kind === 'chips') last.chips.push(...chips)
  else pushLog(state, { kind: 'chips', chips })
}

export function advanceClock(state: GameState, minutes: number): void {
  const total = state.clock.minute + Math.max(0, Math.round(minutes))
  state.clock.day += Math.floor(total / 1440)
  state.clock.minute = total % 1440
}

export function addItem(inventory: Item[], name: string, description: string, quantity: number): Item {
  const existing = inventory.find((item) => item.name.toLowerCase() === name.trim().toLowerCase())
  if (existing) {
    existing.quantity = Math.min(99, existing.quantity + quantity)
    if (description && !existing.description) existing.description = description
    return existing
  }
  const item: Item = {
    id: uniqueId('item', name, (candidate) => inventory.some((other) => other.id === candidate)),
    name: name.trim(),
    description: description.trim(),
    quantity: Math.min(99, quantity),
  }
  inventory.push(item)
  return item
}

// --- Display helpers -----------------------------------------------------------

export function formatTime(minute: number): string {
  const h = Math.floor(minute / 60)
  const m = minute % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function formatClock(clock: GameState['clock']): string {
  return `Day ${clock.day}, ${formatTime(clock.minute)}`
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

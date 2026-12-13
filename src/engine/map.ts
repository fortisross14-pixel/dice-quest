// Where things stand. Every location has a tile map; people, notable things
// and ways out have a tile on it. Nothing here calls the AI.

import { MAP_HEIGHT, MAP_WIDTH, PREFABS } from './prefabs'
import type { Actor, GameState, Location, Point, SceneObject } from './types'

export type Tile =
  | 'void' | 'wall' | 'floor' | 'road' | 'grass' | 'water'
  | 'counter' | 'block' | 'pillar' | 'fixture' | 'door'

export interface ParsedMap {
  width: number
  height: number
  tiles: Tile[][]
  /** Ways out, in the order they are handed to exits. */
  doors: Point[]
  /** Standing spots for people, in the order they are filled. */
  spots: Point[]
  /** Fixture tiles for notable things, in the order they are filled. */
  fixtures: Point[]
  entry: Point
}

const TILE_BY_CHAR: Record<string, Tile> = {
  ' ': 'void', '#': 'wall', '.': 'floor', ':': 'road', ',': 'grass', '~': 'water',
  '=': 'counter', 'o': 'block', '^': 'pillar', '@': 'floor',
}

const parsed = new Map<string, ParsedMap>()

export function parseMap(rows: readonly string[]): ParsedMap {
  const key = rows.join('\n')
  const cached = parsed.get(key)
  if (cached) return cached
  const marks: { char: string; point: Point }[] = []
  let entry: Point | null = null
  const tiles = rows.map((row, y) =>
    [...row].map((char, x): Tile => {
      if (char === '@') entry = { x, y }
      if (/[1-9a-zA-Z]/.test(char) && char !== 'o') {
        marks.push({ char, point: { x, y } })
        if (/[1-9]/.test(char)) return 'fixture'
        return /[A-Z]/.test(char) ? 'door' : 'floor'
      }
      return TILE_BY_CHAR[char] ?? 'floor'
    }),
  )
  const pick = (pattern: RegExp) =>
    marks.filter((mark) => pattern.test(mark.char)).sort((a, b) => a.char.localeCompare(b.char)).map((mark) => mark.point)
  const result: ParsedMap = {
    width: Math.max(...rows.map((row) => row.length)),
    height: rows.length,
    tiles,
    doors: pick(/[A-Z]/),
    spots: pick(/[a-z]/),
    fixtures: pick(/[1-9]/),
    entry: entry ?? { x: Math.floor(MAP_WIDTH / 2), y: Math.floor(MAP_HEIGHT / 2) },
  }
  parsed.set(key, result)
  return result
}

export const key = (point: Point): string => `${point.x},${point.y}`
export const samePoint = (a: Point | null, b: Point | null): boolean => !!a && !!b && a.x === b.x && a.y === b.y
/** Distance in steps when diagonal steps are allowed. */
export const distance = (a: Point, b: Point): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** The layout for a kind of place. Generated places are mirrored half the time for variety. */
export function buildRows(kind: string, id: string, generated: boolean): string[] {
  const rows = PREFABS[kind] ?? PREFABS.other
  return generated && hash(id) % 2 === 1 ? rows.map((row) => [...row].reverse().join('')) : [...rows]
}

/** The kind of tile at a point of a location's map. */
export function tileOf(location: Location, point: Point): Tile {
  return tileAt(parseMap(location.map.rows), point)
}

function tileAt(map: ParsedMap, point: Point): Tile {
  return map.tiles[point.y]?.[point.x] ?? 'void'
}

function doorInUse(location: Location, point: Point): boolean {
  return Object.values(location.map.exits).some((exit) => samePoint(exit, point))
}

/** Can someone walk across this tile? */
export function isWalkable(location: Location, point: Point): boolean {
  const tile = tileAt(parseMap(location.map.rows), point)
  if (tile === 'floor' || tile === 'road' || tile === 'grass') return true
  return tile === 'door' && doorInUse(location, point)
}

// --- Laying out a location -----------------------------------------------------

export const NEIGHBOURS: Point[] = [
  { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
  { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 },
]

function allTiles(map: ParsedMap): Point[] {
  const points: Point[] = []
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) points.push({ x, y })
  return points
}

/** A free floor tile as far as possible from everything in `avoid`. */
function spreadTile(location: Location, avoid: Point[]): Point | null {
  const map = parseMap(location.map.rows)
  let best: Point | null = null
  let bestScore = -1
  for (const point of allTiles(map)) {
    if (tileAt(map, point) !== 'floor' || avoid.some((other) => samePoint(other, point))) continue
    const score = Math.min(8, ...avoid.map((other) => distance(other, point)))
    if (score > bestScore) {
      best = point
      bestScore = score
    }
  }
  return best
}

function reserved(location: Location): Point[] {
  const map = parseMap(location.map.rows)
  return [map.entry, ...map.doors, ...location.objects.flatMap((object) => (object.pos ? [object.pos] : []))]
}

/** Gives a way out its door. Doors are shared once a place has more exits than doors. */
export function ensureExit(location: Location, exitId: string): void {
  if (location.map.exits[exitId]) return
  const doors = parseMap(location.map.rows).doors
  if (doors.length === 0) return
  const free = doors.find((door) => !doorInUse(location, door))
  location.map.exits[exitId] = { ...(free ?? doors[Object.keys(location.map.exits).length % doors.length]) }
}

/** Puts a notable thing on the next free fixture, or on open floor when the fixtures are used up. */
export function placeObject(location: Location, object: SceneObject): void {
  const map = parseMap(location.map.rows)
  const taken = location.objects.flatMap((other) => (other.id !== object.id && other.pos ? [other.pos] : []))
  const fixture = map.fixtures.find((point) => !taken.some((other) => samePoint(other, point)))
  const spot = fixture ?? spreadTile(location, [...reserved(location), ...map.spots])
  object.pos = spot ? { ...spot } : null
}

/** Builds the map of a location from its kind, then places its things and ways out. */
export function layoutLocation(location: Location): void {
  location.map = { rows: buildRows(location.kind, location.id, location.generated), exits: {} }
  for (const object of location.objects) object.pos = null
  for (const object of location.objects) placeObject(location, object)
  for (const exitId of location.exits) ensureExit(location, exitId)
}

// --- People on the map ---------------------------------------------------------

export function actorsAt(state: GameState, locationId: string): Actor[] {
  return Object.values(state.actors).filter((actor) => actor.locationId === locationId && actor.pos)
}

function looseObjectAt(location: Location, point: Point): boolean {
  return location.objects.some((object) => samePoint(object.pos, point))
}

/** Can this actor end a move here? Walkable, not a doorway, and nobody and nothing else on the tile. */
export function canStop(state: GameState, location: Location, point: Point, actorId: string): boolean {
  if (!isWalkable(location, point) || looseObjectAt(location, point)) return false
  if (tileAt(parseMap(location.map.rows), point) === 'door') return false
  return !actorsAt(state, location.id).some((actor) => actor.id !== actorId && samePoint(actor.pos, point))
}

/** Stands a person somewhere sensible in a location: a named spot if one is free. */
export function placeActor(state: GameState, actor: Actor, locationId: string, spotIndex?: number): void {
  const location = state.locations[locationId]
  const map = parseMap(location.map.rows)
  const others = actorsAt(state, locationId).filter((other) => other.id !== actor.id).map((other) => other.pos!)
  const free = (point: Point | undefined) => !!point && !others.some((other) => samePoint(other, point))
  const wanted = spotIndex === undefined ? undefined : map.spots[spotIndex]
  const spot = free(wanted) ? wanted : map.spots.find(free) ?? spreadTile(location, [...reserved(location), ...others])
  actor.locationId = locationId
  actor.pos = spot ? { ...spot } : null
}

/** Walkable tiles in order of walking distance from `from`, with the path to each. */
function flood(location: Location, from: Point): Map<string, Point[]> {
  const paths = new Map<string, Point[]>([[key(from), []]])
  const queue: Point[] = [from]
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]
    const path = paths.get(key(current))!
    for (const step of NEIGHBOURS) {
      const next = { x: current.x + step.x, y: current.y + step.y }
      if (paths.has(key(next)) || !isWalkable(location, next)) continue
      // No cutting corners: a diagonal step needs both tiles beside it clear.
      if (step.x !== 0 && step.y !== 0) {
        if (!isWalkable(location, { x: current.x + step.x, y: current.y })) continue
        if (!isWalkable(location, { x: current.x, y: current.y + step.y })) continue
      }
      paths.set(key(next), [...path, next])
      queue.push(next)
    }
  }
  return paths
}

/** The shortest walk between two tiles: every step after `from`, ending on `to`. Null if there is none. */
export function findPath(location: Location, from: Point, to: Point): Point[] | null {
  if (!isWalkable(location, to)) return null
  return flood(location, from).get(key(to)) ?? null
}

function nearestStop(state: GameState, location: Location, from: Point, actorId: string): Point | null {
  if (canStop(state, location, from, actorId)) return from
  for (const [tile] of flood(location, from)) {
    const [x, y] = tile.split(',').map(Number)
    if (canStop(state, location, { x, y }, actorId)) return { x, y }
  }
  return null
}

/** Puts someone just inside the entrance: where a person waits for the party. Pass a draft. */
export function placeAtEntrance(state: GameState, actor: Actor, locationId: string): void {
  const location = state.locations[locationId]
  actor.locationId = locationId
  actor.pos = null
  const map = parseMap(location.map.rows)
  const spot = nearestStop(state, location, map.entry, actor.id)
  actor.pos = spot ? { ...spot } : { ...map.entry }
}

/** Puts the party just inside the door they came through, or at the usual entry point. */
export function arriveParty(state: GameState, fromId: string | null): void {
  const location = state.locations[state.currentLocationId]
  const map = parseMap(location.map.rows)
  const door = fromId ? location.map.exits[fromId] : undefined
  for (const id of state.party.memberIds) {
    const member = state.actors[id]
    member.locationId = location.id
    member.pos = null
  }
  for (const id of state.party.memberIds) {
    const member = state.actors[id]
    const spot = nearestStop(state, location, door ?? map.entry, id) ?? nearestStop(state, location, map.entry, id)
    member.pos = spot ? { ...spot } : { ...map.entry }
  }
}

/**
 * Where an actor would stand to deal with something at `target`: the closest
 * tile they can walk to, no more than `reach` steps from it. Two steps lets
 * people talk across a bar counter.
 */
export function approachTile(state: GameState, actorId: string, target: Point, reach = 2): Point | null {
  const actor = state.actors[actorId]
  const location = actor.locationId ? state.locations[actor.locationId] : undefined
  if (!actor.pos || !location) return null
  let best: Point | null = null
  let bestScore = Infinity
  for (const [tile, path] of flood(location, actor.pos)) {
    const [x, y] = tile.split(',').map(Number)
    const gap = distance({ x, y }, target)
    if (gap > reach || gap === 0 || !canStop(state, location, { x, y }, actorId)) continue
    const score = gap * 100 + path.length
    if (score < bestScore) {
      best = { x, y }
      bestScore = score
    }
  }
  return best
}

/** Walks an actor to a tile. Returns the path taken, or null if they cannot get there. */
export function moveActor(state: GameState, actorId: string, to: Point): Point[] | null {
  const actor = state.actors[actorId]
  const location = actor?.locationId ? state.locations[actor.locationId] : undefined
  if (!actor?.pos || !location) return null
  if (samePoint(actor.pos, to)) return []
  if (!canStop(state, location, to, actorId)) return null
  const path = findPath(location, actor.pos, to)
  if (!path) return null
  actor.pos = { x: to.x, y: to.y }
  return path
}

/** People and things within two steps of an actor: what they are standing next to. */
export function standingNear(state: GameState, actorId: string): { actors: Actor[]; objects: SceneObject[] } {
  const actor = state.actors[actorId]
  if (!actor?.pos || !actor.locationId) return { actors: [], objects: [] }
  const here = actor.pos
  const location = state.locations[actor.locationId]
  return {
    actors: actorsAt(state, location.id).filter((other) => other.id !== actorId && distance(other.pos!, here) <= 2),
    objects: location.objects.filter((object) => object.pos && distance(object.pos, here) <= 2),
  }
}

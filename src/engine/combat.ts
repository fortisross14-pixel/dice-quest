// Turn-based fights on the location's map: who acts when, how far people can
// move, who can hit whom, and how hard. Pure rules: the play layer rolls the
// dice in front of the player and writes the story.

import { NEIGHBOURS, canStop, distance, isWalkable, key, samePoint, tileOf } from './map'
import { rollDie } from './rng'
import { proficiencyBonus, type AttributeId, type SkillId } from './rules'
import type { Actor, CombatState, GameState, Location, Point, WeaponId } from './types'

/** Tiles a person can move on their turn. */
export const SPEED = 6

export interface Weapon {
  name: string
  count: number
  sides: number
  /** 1 means it only reaches the next tile. */
  range: number
  skill: SkillId
  attribute: AttributeId
}

export const WEAPONS: Record<WeaponId, Weapon> = {
  fists: { name: 'fists', count: 1, sides: 4, range: 1, skill: 'brawl', attribute: 'brawn' },
  knife: { name: 'knife', count: 1, sides: 6, range: 1, skill: 'brawl', attribute: 'brawn' },
  bat: { name: 'bat', count: 1, sides: 8, range: 1, skill: 'brawl', attribute: 'brawn' },
  pistol: { name: 'pistol', count: 2, sides: 6, range: 8, skill: 'firearms', attribute: 'reflex' },
  shotgun: { name: 'shotgun', count: 2, sides: 8, range: 4, skill: 'firearms', attribute: 'reflex' },
}

/** What someone fights with: their own weapon, or for the party, the best thing they carry. */
export function weaponOf(state: GameState, actor: Actor): WeaponId {
  if (actor.weapon) return actor.weapon
  if (!state.party.memberIds.includes(actor.id)) return 'fists'
  const names = state.party.inventory.map((item) => item.name.toLowerCase()).join(' | ')
  if (/shotgun/.test(names)) return 'shotgun'
  if (/pistol|revolver|handgun|\bgun\b/.test(names)) return 'pistol'
  if (/\bbat\b|crowbar|pipe|baton|club/.test(names)) return 'bat'
  if (/knife|blade|razor|switchblade|knuckle/.test(names)) return 'knife'
  return 'fists'
}

/** True if nothing solid stands between two tiles. Furniture gives cover but does not block. */
export function lineOfSight(location: Location, from: Point, to: Point): boolean {
  let x = from.x
  let y = from.y
  const dx = Math.abs(to.x - x)
  const dy = -Math.abs(to.y - y)
  const sx = x < to.x ? 1 : -1
  const sy = y < to.y ? 1 : -1
  let error = dx + dy
  while (!(x === to.x && y === to.y)) {
    const doubled = 2 * error
    if (doubled >= dy) {
      error += dy
      x += sx
    }
    if (doubled <= dx) {
      error += dx
      y += sy
    }
    if (x === to.x && y === to.y) break
    const tile = tileOf(location, { x, y })
    if (tile === 'wall' || tile === 'void' || (tile === 'door' && !isWalkable(location, { x, y }))) return false
  }
  return true
}

const COVER_TILES = new Set(['counter', 'block', 'pillar', 'fixture'])

/** +2 if the target has furniture between them and a shooter. */
export function coverBonus(location: Location, attacker: Point, target: Point): number {
  if (distance(attacker, target) <= 1) return 0
  const towards = { x: attacker.x - target.x, y: attacker.y - target.y }
  for (const step of NEIGHBOURS) {
    if (step.x * towards.x + step.y * towards.y <= 0) continue
    if (COVER_TILES.has(tileOf(location, { x: target.x + step.x, y: target.y + step.y }))) return 2
  }
  return 0
}

export function defenseOf(state: GameState, target: Actor, attacker: Actor): { value: number; cover: number } {
  const location = state.locations[state.currentLocationId]
  const ranged = WEAPONS[weaponOf(state, attacker)].range > 1
  const cover = ranged && attacker.pos && target.pos ? coverBonus(location, attacker.pos, target.pos) : 0
  const hunkered = state.combat?.hunkered.includes(target.id) ? 2 : 0
  const prone = target.conditions.includes('prone') && !ranged ? -2 : 0
  return { value: 10 + target.attributes.reflex + hunkered + cover + prone, cover }
}

export function attackBonus(state: GameState, attacker: Actor): number {
  const weapon = WEAPONS[weaponOf(state, attacker)]
  return attacker.attributes[weapon.attribute] + (attacker.trained.includes(weapon.skill) ? proficiencyBonus(attacker.level) : 0)
}

/** The chance to hit, 5% to 95%, for a hover. */
export function hitChance(state: GameState, attacker: Actor, target: Actor): number {
  const need = defenseOf(state, target, attacker).value - attackBonus(state, attacker)
  return Math.max(5, Math.min(95, (21 - need) * 5))
}

export function inReach(state: GameState, attacker: Actor, target: Actor, from: Point | null = attacker.pos): boolean {
  if (!from || !target.pos) return false
  const weapon = WEAPONS[weaponOf(state, attacker)]
  const gap = distance(from, target.pos)
  if (gap === 0 || gap > weapon.range) return false
  return weapon.range === 1 || lineOfSight(state.locations[state.currentLocationId], from, target.pos)
}

/** Every tile someone can end a move on this turn, with the steps it costs. */
export function reachable(state: GameState, actorId: string, steps: number): Map<string, { point: Point; cost: number; path: Point[] }> {
  const actor = state.actors[actorId]
  const location = state.locations[state.currentLocationId]
  const result = new Map<string, { point: Point; cost: number; path: Point[] }>()
  if (!actor.pos || steps <= 0) return result
  const blocked = new Set(
    Object.values(state.actors)
      .filter((other) => other.id !== actorId && other.locationId === location.id && other.pos)
      .map((other) => key(other.pos!)),
  )
  const seen = new Map<string, Point[]>([[key(actor.pos), []]])
  const queue: Point[] = [actor.pos]
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]
    const path = seen.get(key(current))!
    if (path.length >= steps) continue
    for (const step of NEIGHBOURS) {
      const next = { x: current.x + step.x, y: current.y + step.y }
      if (seen.has(key(next)) || blocked.has(key(next)) || !isWalkable(location, next)) continue
      if (step.x !== 0 && step.y !== 0) {
        if (!isWalkable(location, { x: current.x + step.x, y: current.y })) continue
        if (!isWalkable(location, { x: current.x, y: current.y + step.y })) continue
      }
      seen.set(key(next), [...path, next])
      queue.push(next)
    }
  }
  for (const [tile, path] of seen) {
    if (path.length === 0) continue
    const point = path[path.length - 1]
    if (canStop(state, location, point, actorId)) result.set(tile, { point, cost: path.length, path })
  }
  return result
}

/** Still fighting: here, standing, in the fight. */
export function isActive(state: GameState, id: string): boolean {
  const actor = state.actors[id]
  return !!actor && actor.hp > 0 && !actor.conditions.includes('downed') && actor.locationId === state.currentLocationId && !!state.combat?.order.includes(id)
}

export function activeEnemies(state: GameState): Actor[] {
  return (state.combat?.enemies ?? []).filter((id) => isActive(state, id)).map((id) => state.actors[id])
}

export function activeParty(state: GameState): Actor[] {
  return state.party.memberIds.filter((id) => isActive(state, id)).map((id) => state.actors[id])
}

/** Whose turn it is, or null outside a fight. */
export function currentFighter(state: GameState): Actor | null {
  const combat = state.combat
  return combat ? state.actors[combat.order[combat.turn]] ?? null : null
}

export function isPartyTurn(state: GameState): boolean {
  const actor = currentFighter(state)
  return !!actor && state.party.memberIds.includes(actor.id)
}

/** Rolls initiative and opens the fight. With `first`, that person acts first (they started it). Pass a draft. */
export function openCombat(state: GameState, enemies: string[], first?: string): { rolls: { id: string; roll: number }[] } {
  const fighters = [...state.party.memberIds, ...enemies.filter((id) => !state.party.memberIds.includes(id))]
  const rolls = fighters.map((id) => ({ id, roll: rollDie(state.rng, 20) + state.actors[id].attributes.reflex }))
  rolls.sort((a, b) => b.roll - a.roll || a.id.localeCompare(b.id))
  const order = rolls.map((entry) => entry.id)
  if (first && order.includes(first)) {
    order.splice(order.indexOf(first), 1)
    order.unshift(first)
  }
  const combat: CombatState = { round: 1, order, turn: 0, moved: 0, acted: false, enemies: [...enemies], hunkered: [], shaken: [] }
  state.combat = combat
  return { rolls }
}

/** Moves to the next person who can still act. Returns false if the round wrapped to a new one. Pass a draft. */
export function advanceTurn(state: GameState): void {
  const combat = state.combat
  if (!combat) return
  for (let tries = 0; tries < combat.order.length; tries++) {
    combat.turn += 1
    if (combat.turn >= combat.order.length) {
      combat.turn = 0
      combat.round += 1
    }
    const id = combat.order[combat.turn]
    combat.moved = 0
    combat.acted = false
    combat.hunkered = combat.hunkered.filter((other) => other !== id)
    if (isActive(state, id)) return
  }
}

/** The best tile to move to this turn to get at a target: in reach if possible, otherwise as close as possible. */
export function approachForAttack(state: GameState, attackerId: string, targetId: string, steps: number): { point: Point; cost: number; path: Point[] } | null {
  const attacker = state.actors[attackerId]
  const target = state.actors[targetId]
  if (!target.pos || !attacker.pos) return null
  let best: { point: Point; cost: number; path: Point[] } | null = null
  let bestScore = inReach(state, attacker, target) ? 0 : distance(attacker.pos, target.pos) * 10
  const location = state.locations[state.currentLocationId]
  for (const option of reachable(state, attackerId, steps).values()) {
    const can = inReach(state, attacker, target, option.point)
    const cover = can && WEAPONS[weaponOf(state, attacker)].range > 1 ? coverBonus(location, target.pos, option.point) : 0
    const score = can ? option.cost * 0.1 - cover : distance(option.point, target.pos) * 10 + option.cost * 0.1
    if (score < bestScore) {
      best = option
      bestScore = score
    }
  }
  return best
}

/** The nearest door, for running away. */
export function nearestExit(state: GameState, from: Point): { id: string; point: Point } | null {
  const here = state.locations[state.currentLocationId]
  let best: { id: string; point: Point } | null = null
  for (const id of here.exits) {
    const point = here.map.exits[id]
    if (point && (!best || distance(from, point) < distance(from, best.point))) best = { id, point }
  }
  return best
}

export function nextTo(a: Point | null, b: Point | null): boolean {
  return !!a && !!b && !samePoint(a, b) && distance(a, b) <= 1
}

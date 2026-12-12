// The world turning: heat in each district, the factions' standing and plans,
// experience and levels. Pure rules; the play layer tells the story.

import { derivedMaxHp, derivedMaxStrain } from './character'
import { clamp } from './rules'
import { setAttitude } from './people'
import { FACTION_IDS, type FactionId, type FactionState, type GameState } from './types'

export const HEAT_MAX = 10
/** At this heat, police stop the party when it arrives in the district. */
export const HEAT_PATROL = 7
/** At this heat, officials in the district are wary of the party. */
export const HEAT_WARY = 4

export function freshFactions(): Record<FactionId, FactionState> {
  return Object.fromEntries(FACTION_IDS.map((id) => [id, { standing: 0, clock: 0 }])) as Record<FactionId, FactionState>
}

export function districtHeat(state: GameState, district?: string): number {
  return state.heat[district ?? state.locations[state.currentLocationId].district] ?? 0
}

/** Raises heat where the party is. Returns the new value. Pass a draft. */
export function raiseHeat(state: GameState, amount: number, district?: string): number {
  const where = district ?? state.locations[state.currentLocationId].district
  state.heat[where] = clamp((state.heat[where] ?? 0) + amount, 0, HEAT_MAX)
  return state.heat[where]
}

export function heatLabel(value: number): string {
  if (value >= HEAT_PATROL) return 'police looking for you'
  if (value >= HEAT_WARY) return 'people are talking'
  if (value >= 1) return 'noticed'
  return 'quiet'
}

/** Shifts a faction's view of the party, and its members' attitudes with it. Pass a draft. */
export function shiftFaction(state: GameState, faction: FactionId, step: number): number {
  const entry = state.factions[faction]
  const before = entry.standing
  entry.standing = clamp(before + step, -3, 3)
  const moved = entry.standing - before
  if (moved !== 0) {
    for (const actor of Object.values(state.actors)) {
      if (actor.faction === faction && actor.kind === 'npc') setAttitude(actor, clamp(actor.attitude + Math.sign(moved), -2, 2))
    }
  }
  return moved
}

// --- Experience ------------------------------------------------------------------

/** Total experience needed for each level. */
export const LEVEL_XP: Record<number, number> = { 2: 10, 3: 25, 4: 45, 5: 70, 6: 100 }
export const MAX_LEVEL = 6

export const XP = {
  job: 4,
  fightWon: 3,
  secret: 1,
  critical: 1,
  questDone: 3,
}

/** Gives the player experience. Returns the levels gained. Pass a draft. */
export function gainXp(state: GameState, amount: number): number[] {
  const player = state.actors[state.playerId]
  player.xp = (player.xp ?? 0) + amount
  const gained: number[] = []
  while (player.level < MAX_LEVEL && player.xp >= LEVEL_XP[player.level + 1]) {
    player.level += 1
    gained.push(player.level)
    const oldMax = player.maxHp
    player.maxHp = derivedMaxHp(player)
    player.hp += player.maxHp - oldMax
    const oldStrain = player.maxStrain
    player.maxStrain = derivedMaxStrain(player)
    player.strain += player.maxStrain - oldStrain
    player.pendingTalents = (player.pendingTalents ?? 0) + 1
    if (player.level === 3 || player.level === 5) player.pendingSkills = (player.pendingSkills ?? 0) + 1
  }
  return gained
}

export function nextLevelXp(state: GameState): number | null {
  const player = state.actors[state.playerId]
  return player.level >= MAX_LEVEL ? null : LEVEL_XP[player.level + 1]
}

// People as the party knows them: by name once introduced, by their look
// before that. And where people are at each time of day.

import { placeActor } from './map'
import type { Actor, GameState } from './types'

export function isNightTime(minute: number): boolean {
  return minute >= 20 * 60 || minute < 5 * 60
}

/** The name the player sees: the real one once known, otherwise their look. */
export function displayName(actor: Actor): string {
  if (actor.known === false && actor.look) return actor.look
  return actor.name
}

/** The same, starting with a capital: "A wiry man in a leather jacket". */
export function DisplayName(actor: Actor): string {
  const name = displayName(actor)
  return name[0].toUpperCase() + name.slice(1)
}

/** "the wiry man" for an unknown person in the middle of a sentence; the name otherwise. */
export function refName(actor: Actor): string {
  if (actor.known === false && actor.look) return actor.look.replace(/^(a|an) /i, 'the ')
  return actor.name
}

export function learnName(actor: Actor): boolean {
  if (actor.known !== false) return false
  actor.known = true
  return true
}

function wantsToBeHome(actor: Actor, minute: number): boolean {
  const schedule = actor.persona?.schedule ?? 'any'
  if (schedule === 'any') return true
  return schedule === 'night' ? isNightTime(minute) : !isNightTime(minute)
}

/**
 * Moves people with day or night habits in and out of their usual places.
 * People in a fight, or busy with the party's job, stay put. Pass a draft.
 * Returns who arrived at and who left the party's location.
 */
export function updateSchedules(state: GameState, keep: string[] = []): { arrived: Actor[]; left: Actor[] } {
  const arrived: Actor[] = []
  const left: Actor[] = []
  const fighting = new Set(state.combat?.order ?? [])
  for (const actor of Object.values(state.actors)) {
    const persona = actor.persona
    if (!persona || actor.kind !== 'npc' || fighting.has(actor.id) || keep.includes(actor.id)) continue
    if (actor.conditions.includes('downed') || state.flags[`gone_${actor.id}`]) continue
    const home = wantsToBeHome(actor, state.clock.minute)
    if (home && actor.locationId !== persona.home) {
      placeActor(state, actor, persona.home)
      if (persona.home === state.currentLocationId) arrived.push(actor)
    } else if (!home && actor.locationId === persona.home) {
      if (actor.locationId === state.currentLocationId) left.push(actor)
      actor.locationId = null
      actor.pos = null
    }
  }
  return { arrived, left }
}

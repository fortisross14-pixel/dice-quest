import { WORLD } from '../content/world'
import { arriveParty, layoutLocation, placeActor } from '../engine/map'
import { buildLocation, buildNpc } from '../engine/state'
import { freshFactions } from '../engine/world'
import { SAVE_VERSION, type GameState } from '../engine/types'

/** The oldest save format this build can still open. */
export const OLDEST_SAVE_VERSION = 1

/**
 * Brings a save from an earlier build up to date. Version 1 had no maps:
 * version 2 gives every place a layout, everyone a position, and adds the
 * district hubs. Version 3 drops the AI game master's conversation and the
 * cost ledger, and adds story flags. Version 4 adds generated towns, offers and fights.
 */
export function migrateState(saved: GameState): GameState {
  // A save from a newer build is refused, never half-loaded: fields this build does not know would be lost.
  if (saved.version > SAVE_VERSION) throw new Error('This save comes from a newer version of Dice Quest. Reload the page to get the latest version, then try again.')
  if (saved.version === SAVE_VERSION) return saved
  let state = structuredClone(saved)
  if (state.version < 2) state = toVersion2(state)
  if (state.version < 3) state = toVersion3(state)
  if (state.version < 4) state = toVersion4(state)
  if (state.version < 5) state = toVersion5(state)
  return toVersion6(state)
}

/** Version 6 adds the agenda, steady jobs and storylines. */
function toVersion6(state: GameState): GameState {
  state.agenda = state.agenda ?? []
  state.jobs = state.jobs ?? {}
  state.storylines = state.storylines ?? {}
  state.version = SAVE_VERSION
  return state
}

/** Version 5 adds heat, factions and police stops. */
function toVersion5(state: GameState): GameState {
  state.heat = state.heat ?? {}
  state.factions = state.factions ?? freshFactions()
  state.encounter = state.encounter ?? null
  state.version = 5
  return state
}

/** Version 4 adds generated towns, job offers and fights. Older games keep their hand-written cast. */
function toVersion4(state: GameState): GameState {
  state.town = state.town ?? null
  state.offers = state.offers ?? {}
  state.combat = state.combat ?? null
  state.version = 4
  return state
}

function toVersion3(state: GameState): GameState {
  const old = state as GameState & { chapter?: unknown; spend?: unknown; demo?: unknown }
  delete old.chapter
  delete old.spend
  delete old.demo
  state.choices = []
  state.flags = state.flags ?? {}
  const has = (name: string) => state.party.inventory.some((item) => item.name.toLowerCase() === name)
  if (has('brown envelope') || has('stopped wristwatch')) state.flags.envelope_given = 1
  if (has('stopped wristwatch')) state.flags.envelope_opened = 1
  if (state.facts.some((fact) => /stutter/i.test(fact.text))) state.flags.stutter = 1
  state.version = 3
  return state
}

function toVersion2(state: GameState): GameState {

  for (const location of Object.values(state.locations)) {
    location.hub = WORLD.locations.find((spec) => spec.id === location.id)?.hub ?? false
    layoutLocation(location)
  }
  for (const spec of WORLD.locations) {
    if (!state.locations[spec.id]) state.locations[spec.id] = buildLocation(spec, false)
  }
  for (const spec of WORLD.npcs) {
    if (spec.id && !state.actors[spec.id]) state.actors[spec.id] = buildNpc(spec, spec.id)
  }
  for (const actor of Object.values(state.actors)) actor.pos = null
  for (const actor of Object.values(state.actors)) {
    if (actor.locationId && state.locations[actor.locationId] && !state.party.memberIds.includes(actor.id)) {
      placeActor(state, actor, actor.locationId, WORLD.npcs.find((spec) => spec.id === actor.id)?.spot)
    }
  }
  arriveParty(state, null)
  state.version = 2
  return state
}

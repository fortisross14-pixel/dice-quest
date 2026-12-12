import { WORLD } from '../content/world'
import { arriveParty, layoutLocation, placeActor } from '../engine/map'
import { buildLocation, buildNpc } from '../engine/state'
import { SAVE_VERSION, type GameState } from '../engine/types'

/** The oldest save format this build can still open. */
export const OLDEST_SAVE_VERSION = 1

/**
 * Brings a save from an earlier build up to date. Version 1 had no maps:
 * version 2 gives every place a layout, everyone a position, and adds the
 * district hubs.
 */
export function migrateState(saved: GameState): GameState {
  if (saved.version >= SAVE_VERSION) return saved
  const state = structuredClone(saved)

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
  state.version = SAVE_VERSION
  return state
}

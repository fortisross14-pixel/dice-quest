// Suggested actions, worked out by the engine from what is in the scene.
// They are already intents, so clicking one costs no AI request.

import { distance } from '../engine/map'
import { presentActors } from '../engine/state'
import type { Choice, GameState } from '../engine/types'

export function suggestChoices(state: GameState): Choice[] {
  const choices: Choice[] = []
  const here = state.locations[state.currentLocationId]
  const me = state.actors[state.playerId]
  const near = <T extends { pos: { x: number; y: number } | null }>(list: T[]) =>
    [...list].sort((a, b) => (a.pos && me.pos ? distance(a.pos, me.pos) : 99) - (b.pos && me.pos ? distance(b.pos, me.pos) : 99))

  // Story first.
  if (state.currentLocationId === 'loc_stopped_clock' && !state.flags.envelope_given && state.actors.npc_mara_voss?.locationId === here.id) {
    choices.push({
      label: 'Ask Mara what was left for you',
      intent: { kind: 'say', to: 'npc_mara_voss', tone: 'ask', line: 'I was told something was left for me here.' },
    })
  }
  if (state.party.inventory.some((item) => item.name === 'Brown envelope')) {
    choices.push({ label: 'Open the envelope', intent: { kind: 'action', verb: 'use', item: 'Brown envelope' } })
  }

  for (const person of near(presentActors(state)).filter((actor) => actor.attitude > -2)) {
    if (choices.length >= 2) break
    if (choices.some((choice) => choice.intent.kind === 'say' && choice.intent.to === person.id)) continue
    choices.push({ label: `Talk to ${person.name}`, intent: { kind: 'say', to: person.id, tone: 'chat', line: '' } })
  }
  const unseen = near(here.objects).find((object) => !state.flags[`seen_${object.id}`])
  if (unseen && choices.length < 3) {
    choices.push({ label: `Look at the ${unseen.name.toLowerCase()}`, intent: { kind: 'action', verb: 'examine', target: unseen.id } })
  }
  const exit = here.exits.map((id) => state.locations[id]).find((place) => place && !place.visited) ?? state.locations[here.exits[0]]
  if (exit && choices.length < 4) {
    choices.push({ label: `Go to ${exit.name}`, intent: { kind: 'action', verb: 'go', target: exit.id } })
  }
  return choices.slice(0, 4)
}

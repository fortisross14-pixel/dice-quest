// Suggested actions, worked out by the engine from what is in the scene.
// They are already intents, so clicking one costs no AI request.

import { distance } from '../engine/map'
import { presentActors } from '../engine/state'
import { DisplayName, refName } from '../engine/people'
import { formatWhen } from '../engine/calendar'
import { offerReady, offerWhen } from './social'
import { recruitBlocker } from '../engine/party'
import type { Choice, GameState } from '../engine/types'

export function suggestChoices(state: GameState): Choice[] {
  const choices: Choice[] = []
  const here = state.locations[state.currentLocationId]
  const me = state.actors[state.playerId]
  const near = <T extends { pos: { x: number; y: number } | null }>(list: T[]) =>
    [...list].sort((a, b) => (a.pos && me.pos ? distance(a.pos, me.pos) : 99) - (b.pos && me.pos ? distance(b.pos, me.pos) : 99))

  // A police stop leaves only a few options.
  if (state.encounter) {
    const officer = state.encounter.officers[0]
    return [
      { label: 'Talk your way out of it', intent: { kind: 'say', to: officer, tone: 'persuade', line: 'There must be some mistake.' } },
      { label: 'Go along with it', intent: { kind: 'action', verb: 'comply' } },
      { label: 'Run for it', intent: { kind: 'action', verb: 'flee' } },
    ]
  }

  // Jobs first: an answer owed, a job ready, or the wait for one.
  for (const offer of Object.values(state.offers)) {
    const giver = state.actors[offer.giverId]
    if (offer.status === 'offered' && giver.locationId === here.id) {
      choices.push({ label: 'Take the job', intent: { kind: 'action', verb: 'accept', target: giver.id } })
      choices.push({ label: 'Turn it down', intent: { kind: 'action', verb: 'decline', target: giver.id } })
    }
    if (offer.status !== 'accepted') continue
    const when = offerWhen(offer)
    if (offer.placeId === here.id && offerReady(state, offer)) {
      choices.push({ label: `Do the job: ${offer.summary.toLowerCase()}`, intent: { kind: 'action', verb: 'work', target: giver.id } })
    } else if (offer.placeId === here.id && when) {
      choices.push({ label: `Wait until ${formatWhen(state, when)} for the job`, intent: { kind: 'action', verb: 'wait', item: 'next commitment' } })
    } else if (here.exits.includes(offer.placeId) || state.locations[offer.placeId].hub || state.locations[offer.placeId].visited) {
      choices.push({ label: `Go to ${state.locations[offer.placeId].name} for ${refName(giver)}'s job${when ? ` (${formatWhen(state, when)})` : ''}`, intent: { kind: 'action', verb: 'go', target: offer.placeId } })
    }
  }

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
    if (person.known === false) {
      choices.push({ label: `Ask ${refName(person)} their name`, intent: { kind: 'say', to: person.id, tone: 'ask', line: 'What\'s your name?', asksName: true, topic: 'name' } })
    } else if (person.persona?.known && !person.persona.known.job) {
      choices.push({ label: `Ask ${person.name.split(' ')[0]} what they do`, intent: { kind: 'say', to: person.id, tone: 'ask', line: 'So what do you do?', topic: 'job' } })
    } else {
      choices.push({ label: `Talk to ${DisplayName(person)}`, intent: { kind: 'say', to: person.id, tone: 'chat', line: '' } })
    }
  }
  const joiner = presentActors(state).find((actor) => !recruitBlocker(state, actor))
  if (joiner && choices.length < 3) {
    choices.push({ label: `Ask ${DisplayName(joiner)} to join you`, intent: { kind: 'action', verb: 'recruit', target: joiner.id } })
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

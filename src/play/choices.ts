// Suggested actions, worked out by the engine from what is in the scene.
// They are already intents, so clicking one costs no AI request.

import { distance } from '../engine/map'
import { presentActors } from '../engine/state'
import { DisplayName, refName, relOf } from '../engine/people'
import { formatWhen } from '../engine/calendar'
import { offerReady, offerWhen } from './social'
import { now, sameSlot } from '../engine/calendar'
import { jobFrom, nextShift, shiftNow } from '../engine/work'
import { recruitBlocker } from '../engine/party'
import type { Choice, GameState } from '../engine/types'
import { PLAN_KINDS, PLAN_TYPES } from '../content/plans'
import { keenOn, optionLabel, planHere } from './plans'
import { isPast } from '../engine/calendar'

export function suggestChoices(state: GameState): Choice[] {
  const choices: Choice[] = []
  const here = state.locations[state.currentLocationId]
  const me = state.actors[state.playerId]
  const near = <T extends { pos: { x: number; y: number } | null }>(list: T[]) =>
    [...list].sort((a, b) => (a.pos && me.pos ? distance(a.pos, me.pos) : 99) - (b.pos && me.pos ? distance(b.pos, me.pos) : 99))

  // A police stop leaves only a few options.
  if (state.encounter?.kind === 'mugging') {
    const mugger = state.encounter.officers[0]
    return [
      { label: 'Hand over your money', intent: { kind: 'action', verb: 'comply' } },
      { label: 'Talk them down', intent: { kind: 'say', to: mugger, tone: 'persuade', line: 'Easy. You don\'t want to do this.' } },
      { label: 'Scare them off', intent: { kind: 'say', to: mugger, tone: 'threaten', line: 'Walk away while you still can.' } },
      { label: 'Run for it', intent: { kind: 'action', verb: 'flee' } },
      { label: 'Fight', intent: { kind: 'action', verb: 'attack', target: mugger } },
    ]
  }
  if (state.encounter) {
    const officer = state.encounter.officers[0]
    return [
      { label: 'Talk your way out of it', intent: { kind: 'say', to: officer, tone: 'persuade', line: 'There must be some mistake.' } },
      { label: 'Go along with it', intent: { kind: 'action', verb: 'comply' } },
      { label: 'Run for it', intent: { kind: 'action', verb: 'flee' } },
    ]
  }

  // Plans with people: times just offered, someone waiting, or somewhere to be.
  const proposal = state.proposal
  if (proposal) {
    proposal.options.forEach((option, index) => {
      const label = optionLabel(state, option)
      choices.push({ label: `${label[0].toUpperCase()}${label.slice(1)}`, intent: { kind: 'action', verb: 'arrange', target: proposal.personId, item: String(index) } })
    })
    choices.push({ label: 'None of those work', intent: { kind: 'action', verb: 'arrange', target: proposal.personId, item: 'none' } })
  }
  const waiting = planHere(state)
  if (waiting) {
    const person = state.actors[waiting.personId]
    const type = PLAN_TYPES[waiting.kind]
    if (waiting.status === 'planned') choices.push({ label: `Meet ${person.name.split(' ')[0]} (${type.noun})`, intent: { kind: 'action', verb: 'arrange', target: person.id, item: 'meet' } })
    choices.push({ label: `${type.verb} with ${person.name.split(' ')[0]}`, intent: { kind: 'action', verb: 'arrange', target: person.id, item: 'start' } })
  }
  for (const plan of Object.values(state.plans ?? {})) {
    if (plan.status !== 'planned' || plan.placeId === here.id || isPast(state, plan) || plan.day !== now(state).day) continue
    const place = state.locations[plan.placeId]
    choices.push({ label: `Go to ${place.name} to meet ${state.actors[plan.personId].name.split(' ')[0]} (${formatWhen(state, plan)})`, intent: { kind: 'action', verb: 'go', target: plan.placeId } })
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

  // Steady work: a job offered, a shift due now, the next shift.
  for (const person of presentActors(state)) {
    const hiring = person.persona?.hiring
    if (hiring?.offered && !jobFrom(state, person.id)) {
      choices.push({ label: `Take the job: ${hiring.title.toLowerCase()}`, intent: { kind: 'say', to: person.id, tone: 'ask', line: 'I\'ll take the job.', request: 'job' } })
    }
  }
  const shift = shiftNow(state)
  if (shift) choices.push({ label: `Work your shift: ${shift.title.toLowerCase()}`, intent: { kind: 'action', verb: 'work' } })
  else {
    const next = nextShift(state)
    if (next && next.job.placeId !== here.id && next.when.day === now(state).day) {
      choices.push({ label: `Go to ${state.locations[next.job.placeId].name} for your ${next.when.slot} shift`, intent: { kind: 'action', verb: 'go', target: next.job.placeId } })
    }
  }

  // Storylines the party knows about.
  for (const story of Object.values(state.storylines ?? {})) {
    if (!story.known || story.status !== 'active') continue
    const here = (id?: string) => (id ? state.actors[id]?.locationId === state.currentLocationId : false)
    if (story.placeId === state.currentLocationId && sameSlot(now(state), story)) {
      choices.push({ label: story.kind === 'election' ? 'Watch the vote' : `Go in: ${story.title}`, intent: { kind: 'action', verb: 'attend' } })
    }
    if (story.kind === 'wedding' && !story.progress.invited) {
      const couple = [story.roles.partnerA, story.roles.partnerB].find(here)
      if (couple) choices.push({ label: `Ask ${refName(state.actors[couple])} for an invitation`, intent: { kind: 'say', to: couple, tone: 'ask', line: 'Any chance of an invitation?', request: 'invite' } })
    }
    if (story.kind === 'election') {
      if (!story.progress.side) {
        const candidate = [story.roles.candidateA, story.roles.candidateB].find(here)
        if (candidate) choices.push({ label: story.sides ? `Back the '${story.sides[candidate === story.roles.candidateA ? 0 : 1]}' side with ${refName(state.actors[candidate])}` : `Join ${refName(state.actors[candidate])}'s campaign`, intent: { kind: 'say', to: candidate, tone: 'ask', line: 'I want to help your campaign.', request: 'campaign' } })
      } else {
        const voter = presentActors(state).find((actor) => `v_${actor.id}` in story.progress && story.progress[`v_${actor.id}`] !== story.progress.side)
        if (voter) choices.push({ label: `Ask ${refName(voter)} for their vote`, intent: { kind: 'say', to: voter.id, tone: 'persuade', line: 'Who are you voting for?', request: 'vote' } })
      }
    }
    if (story.kind === 'feud') {
      const rival = [story.roles.rivalA, story.roles.rivalB].find((id) => here(id) && !story.progress[`calm_${id}`])
      if (rival) choices.push({ label: `Talk ${refName(state.actors[rival])} down`, intent: { kind: 'say', to: rival, tone: 'persuade', line: 'It isn\'t worth it.', request: 'mediate' } })
    }
    if (story.kind === 'eviction' && here(story.roles.tenant)) {
      choices.push({ label: `Give $50 to ${refName(state.actors[story.roles.tenant])}`, intent: { kind: 'say', to: story.roles.tenant, tone: 'ask', line: 'Here, take this.', request: 'donate', amount: 50 } })
    }
    if (story.kind === 'missing' && story.progress.located && story.placeId === state.currentLocationId) {
      choices.push({ label: `Search here for ${story.thing ?? refName(state.actors[story.roles.missing])}`, intent: { kind: 'action', verb: 'attend' } })
    }
    if (story.kind === 'crime' || story.kind === 'missing') {
      const witness = Object.entries(story.roles).find(([role, id]) => (role.startsWith('witness') || role === 'victim') && here(id) && !story.progress[`clue_${id}`])?.[1]
      if (witness) choices.push({ label: `Ask ${refName(state.actors[witness])} what they saw`, intent: { kind: 'say', to: witness, tone: 'ask', line: 'What did you see that night?', request: 'info' } })
    }
    if (story.kind === 'business' && here(story.roles.owner)) {
      choices.push({ label: story.odds !== undefined ? `Bet $100 with ${refName(state.actors[story.roles.owner])}` : `Invest $100 in ${refName(state.actors[story.roles.owner])}'s venture`, intent: { kind: 'say', to: story.roles.owner, tone: 'ask', line: 'Count me in for a hundred.', request: 'invest', amount: 100 } })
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
  // Someone you've got to know: suggest doing something together, their kind of thing if you know it.
  const friend = near(presentActors(state)).find((actor) => actor.known !== false && (actor.persona?.talks ?? 0) >= 2 && relOf(actor).personal >= 45 && actor.kind === 'npc' &&
    !Object.values(state.plans ?? {}).some((plan) => plan.personId === actor.id && plan.status === 'planned') && state.proposal?.personId !== actor.id)
  if (friend && choices.length < 4) {
    const kind = PLAN_KINDS.find((id) => id !== 'fix' && keenOn(friend, id) === 1) ?? 'coffee'
    choices.push({ label: `Invite ${friend.name.split(' ')[0]} for ${PLAN_TYPES[kind].noun}`, intent: { kind: 'say', to: friend.id, tone: 'ask', line: `Fancy ${PLAN_TYPES[kind].noun} some time?`, request: 'hangout', detail: PLAN_TYPES[kind].noun } })
  }
  const joiner = presentActors(state).find((actor) => !recruitBlocker(state, actor))
  if (joiner && choices.length < 3) {
    choices.push({ label: `Ask ${DisplayName(joiner)} to join you`, intent: { kind: 'action', verb: 'recruit', target: joiner.id } })
  }
  // Someone here knows something about a person you have been talking to: ask them.
  for (const person of presentActors(state)) {
    if (person.known === false || (person.persona?.talks ?? 0) < 1 || choices.length >= 4) continue
    const entry = person.persona?.gossip.find((item) => !item.told && (state.actors[item.about]?.persona?.talks ?? 0) > 0 && state.actors[item.about]?.known !== false)
    if (!entry) continue
    const subject = state.actors[entry.about]
    choices.push({ label: `Ask ${person.name.split(' ')[0]} about ${subject.name.split(' ')[0]}`, intent: { kind: 'say', to: person.id, tone: 'ask', line: `What do you know about ${subject.name}?`, about: subject.id } })
    break
  }
  const talker = presentActors(state).find((actor) => actor.known !== false && Object.values(state.storylines ?? {}).some((story) => !story.known && story.status === 'active' && story.knownBy.includes(actor.id)))
  if (talker && choices.length < 4) {
    choices.push({ label: `Ask ${refName(talker)} what's going on in town`, intent: { kind: 'say', to: talker.id, tone: 'ask', line: 'Anything going on around here?', topic: 'news' } })
  }
  const unseen = near(here.objects).find((object) => !state.flags[`seen_${object.id}`])
  if (unseen && choices.length < 3) {
    choices.push({ label: `Look at the ${unseen.name.toLowerCase()}`, intent: { kind: 'action', verb: 'examine', target: unseen.id } })
  }
  const exit = here.exits.map((id) => state.locations[id]).find((place) => place && !place.visited) ?? state.locations[here.exits[0]]
  if (exit && choices.length < 4) {
    choices.push({ label: `Go to ${exit.name}`, intent: { kind: 'action', verb: 'go', target: exit.id } })
  }
  return choices.slice(0, 5)
}

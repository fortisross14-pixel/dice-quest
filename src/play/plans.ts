// Doing things with people. Asking is a roll, harder or easier by how they feel
// about you and whether it is their kind of thing. A yes comes with a few times
// and places to choose from; at the time they wait at the door, join you, and
// you do it together. That is worth far more than any chat.

import { ACTIVITIES, PARKS } from '../content/activities'
import { PLAN_TYPES, planFromWords, type PlanKind } from '../content/plans'
import { MEET_AT, formatWhen, hhmm, isPast, minutesUntil, now, sameSlot, type When } from '../engine/calendar'
import { planNow } from '../engine/city'
import { atWork, playerHomes } from '../engine/city'
import { isOpen } from '../engine/crowd'
import { addSkillPoints, changeNeeds, tasteEffect } from '../engine/needs'
import { joinParty, leaveParty } from '../engine/party'
import { DisplayName, learn, refName, relOf, romanticallyOpen } from '../engine/people'
import type { DifficultyId } from '../engine/rules'
import { advanceClock } from '../engine/state'
import type { Actor, GameState, Plan, Proposal } from '../engine/types'
import type { Play } from './play'
import { askDifficulty, askScore, toneSkill } from './requests'
import { spec } from './resolve'
import { addCommitment, closeCommitment, history, relShift } from './social'
import { giveXp, jot } from './world'

/** The meeting time in each slot, for opening hours and shifts. */
const MIDDLE = MEET_AT

const cap = (text: string) => text[0].toUpperCase() + text.slice(1)
const first = (actor: Actor) => actor.name.split(' ')[0]

/**
 * Whether this is their kind of thing: 1 keen, 0 fine, -1 not really. From
 * their job and traits, and otherwise from who they are (fixed per person).
 */
export function keenOn(person: Actor, kind: PlanKind): -1 | 0 | 1 {
  const type = PLAN_TYPES[kind]
  const profile = person.persona?.profile
  const about = `${person.role} ${profile?.job ?? ''} ${(profile?.traits ?? []).join(' ')} ${person.persona?.schedule ?? ''}`.toLowerCase()
  if (type.dislikes.test(about)) return -1
  if (type.likes.test(about)) return 1
  let hash = 0
  for (const char of `${person.id}:${kind}`) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 5 === 0 ? -1 : hash % 5 === 4 ? 1 : 0
}

/** Why they can't make a time, if they can't. */
function busyWith(state: GameState, person: Actor, when: When): { reason: 'work' | 'story' | 'plan'; title?: string; storyId?: string } | null {
  if (atWork(person, when.day, MIDDLE[when.slot])) return { reason: 'work' }
  const story = Object.values(state.storylines ?? {}).find((entry) => entry.status === 'active' && sameSlot(entry, when) && Object.values(entry.roles).includes(person.id))
  if (story) return { reason: 'story', title: story.title, storyId: story.id }
  if (Object.values(state.plans ?? {}).some((plan) => plan.personId === person.id && plan.status === 'planned' && sameSlot(plan, when))) return { reason: 'plan' }
  return null
}

/** Where to do it at that time: their own haunt if it fits, else somewhere near them, open then. */
function placeFor(state: GameState, kind: PlanKind, person: Actor, when: When): string | null {
  const type = PLAN_TYPES[kind]
  const minute = MIDDLE[when.slot]
  const fits = (id: string) => {
    const place = state.locations[id]
    if (!place) return false
    if (type.parks && PARKS.includes(id)) return true
    const building = place.building?.type
    return !!building && !!type.types?.includes(building) && isOpen(building, when.day, minute)
  }
  if (type.home) {
    const home = [...playerHomes(state)].find((id) => state.locations[id] && !state.locations[id].floorOf)
    if (home && kind === 'fix') return home
  }
  const all = Object.values(state.locations).filter((place) => fits(place.id))
  if (!all.length) return null
  const haunt = person.persona?.home
  if (haunt && fits(haunt)) return haunt
  const district = state.locations[person.persona?.homeId ?? '']?.district ?? state.locations[state.currentLocationId].district
  const near = all.filter((place) => place.district === district)
  return [...(near.length ? near : all)].sort((a, b) => a.name.localeCompare(b.name))[0].id
}

/** Up to three times and places that suit both of you, in the next few days. */
function optionsFor(state: GameState, kind: PlanKind, person: Actor): { options: Proposal['options']; clash?: { title: string; storyId: string; when: When } } {
  const type = PLAN_TYPES[kind]
  const options: Proposal['options'] = []
  let clash: { title: string; storyId: string; when: When } | undefined
  const today = now(state).day
  for (let day = today; day <= today + 4 && options.length < 3; day++) {
    for (const slot of type.slots) {
      if (options.length >= 3) break
      const when = { day, slot }
      if (isPast(state, when) || minutesUntil(state, when) < 30) continue
      if (state.agenda.some((entry) => entry.status === 'planned' && sameSlot(entry, when))) continue
      const busy = busyWith(state, person, when)
      if (busy) {
        if (busy.reason === 'story' && !clash) clash = { title: busy.title!, storyId: busy.storyId!, when }
        continue
      }
      const placeId = placeFor(state, kind, person, when)
      if (placeId && !options.some((option) => option.day === day)) options.push({ day, slot, placeId })
    }
  }
  return { options, clash }
}

function optionLabel(state: GameState, option: Proposal['options'][number]): string {
  return `${formatWhen(state, option)} at ${hhmm(MEET_AT[option.slot])}, ${state.locations[option.placeId].name}`
}

/** Asks someone to do something together, or out on a date. */
export async function askPlan(play: Play, actorId: string, person: Actor, request: { detail?: string; romantic: boolean; tone: string; reply?: string; replyFail?: string }): Promise<void> {
  const state = play.state
  const name = DisplayName(person)
  const already = Object.values(state.plans ?? {}).find((plan) => plan.personId === person.id && plan.status === 'planned')
  if (already) return play.system(`You already have ${PLAN_TYPES[already.kind].noun} with ${person.name}, ${formatWhen(state, already)} at ${state.locations[already.placeId].name}.`)
  if (request.romantic && !romanticallyOpen(person, state.actors[actorId])) {
    play.update((draft) => {
      learn(draft.actors[person.id], 'orientation')
    })
    play.speech(name, '"That\'s sweet. You\'re not my type, though. Not in that way."')
    history(play, person.id, 'Turned down a date, kindly.')
    return
  }
  const kind = planFromWords(request.detail, request.romantic)
  const type = PLAN_TYPES[kind]
  const keen = keenOn(person, kind)
  const social = person.persona?.profile?.social
  const score = request.romantic ? askScore(person, { personal: 1, romantic: 2 }) : askScore(person, { personal: 1 })
  const size = (keen === 1 ? -15 : keen === -1 ? 20 : 0) + (social === 'open' || social === 'warm' ? -10 : social === 'guarded' ? 10 : social === 'reserved' ? 5 : 0) + (request.romantic ? 10 : 0)
  const reason = request.romantic ? `Ask ${refName(person)} out for ${type.noun}` : `Ask ${refName(person)} for ${type.noun}`
  const result = await play.check(spec(actorId, toneSkill(request.tone), askDifficulty(score, size), reason, person.id))
  if (!result.success) {
    play.speech(name, request.replyFail || (keen === -1 ? `"${cap(type.noun)}? Not really my thing, sorry."` : request.romantic ? '"I don\'t think so. Not like that."' : '"Maybe another time."'))
    if (request.romantic) relShift(play, person.id, 'romantic', -3)
    return
  }
  const { options, clash } = optionsFor(play.state, kind, person)
  if (!options.length) {
    play.speech(name, `"I'd like that, but my week's packed${clash ? `: ${clash.title.toLowerCase()} and everything` : ''}. Ask me again in a few days."`)
    return
  }
  const yes = keen === 1 ? `"I'd love ${type.noun}.` : keen === -1 ? `"${cap(type.noun)}... not really my thing, but go on then.` : '"Sure, why not.'
  // "Tomorrow, Sunday or Monday morning at 09:00, at Iris's Café" when it is all one place.
  const onePlace = options.every((option) => option.placeId === options[0].placeId)
  const times = options.map((option) => (onePlace ? `${formatWhen(play.state, option)} at ${hhmm(MEET_AT[option.slot])}` : optionLabel(play.state, option)))
  const joined = times.length === 1 ? times[0] : `${times.slice(0, -1).join(', ')} or ${times[times.length - 1]}`
  const list = onePlace ? `${joined}, at ${play.state.locations[options[0].placeId].name}` : joined
  const busyNote = clash ? ` Not ${formatWhen(play.state, clash.when)}, though: ${clash.title.toLowerCase()}.` : ''
  play.speech(name, `${yes} I could do ${list}.${busyNote}"`)
  if (clash) {
    play.update((draft) => {
      const story = draft.storylines[clash.storyId]
      if (story && !story.known) {
        story.known = true
        story.notes.push({ day: draft.clock.day, text: `${person.name} mentioned it.` })
      }
    })
  }
  play.update((draft) => {
    draft.proposal = { personId: person.id, kind, romantic: request.romantic, options }
  })
  if (request.romantic) relShift(play, person.id, 'romantic', 3)
  else relShift(play, person.id, 'personal', 2, true)
}

/** Picks one of the offered times, turns them all down, meets up, or gets on with it. */
export async function arrange(play: Play, actorId: string, personId: string | undefined, item: string | undefined): Promise<void> {
  const choice = (item ?? '').trim().toLowerCase()
  if (choice === 'meet' || choice === 'start') {
    const plan = planHere(play.state, personId)
    if (!plan) return play.system('Nobody is waiting here for you right now.')
    if (choice === 'meet' && plan.status === 'planned') return meet(play, plan)
    return doPlan(play, actorId, plan)
  }
  if (choice === 'cancel') {
    const plan = Object.values(play.state.plans ?? {}).find((entry) => entry.personId === personId && entry.status === 'planned')
    if (!plan) return play.system('There is nothing arranged to call off.')
    play.update((draft) => {
      draft.plans![plan.id].status = 'cancelled'
    })
    closeCommitment(play, plan.id, 'cancelled')
    relShift(play, plan.personId, 'personal', -3)
    history(play, plan.personId, `You called off ${PLAN_TYPES[plan.kind].noun}.`)
    return play.system(`Called off: ${PLAN_TYPES[plan.kind].noun} with ${play.state.actors[plan.personId].name}.`)
  }
  const proposal = play.state.proposal
  if (!proposal) return play.system('Nobody has offered you a time to choose from.')
  const person = play.state.actors[proposal.personId]
  if (choice === 'none' || choice === 'no') {
    play.update((draft) => {
      draft.proposal = null
    })
    return play.speech(DisplayName(person), '"No worries. Another time, then."')
  }
  const index = Number.parseInt(choice, 10)
  const option = proposal.options[Number.isFinite(index) ? Math.max(0, Math.min(proposal.options.length - 1, index)) : 0]
  const type = PLAN_TYPES[proposal.kind]
  const plan: Plan = { id: `plan_${option.day}_${option.slot}_${person.id}`, personId: person.id, kind: proposal.kind, romantic: proposal.romantic, day: option.day, slot: option.slot, minute: MEET_AT[option.slot], placeId: option.placeId, status: 'planned' }
  play.update((draft) => {
    draft.plans = { ...(draft.plans ?? {}), [plan.id]: plan }
    draft.proposal = null
    // Now you know where it is: it goes on your city map.
    draft.locations[option.placeId].known = true
  })
  const label = optionLabel(play.state, option)
  addCommitment(play, { day: option.day, slot: option.slot, title: `${type.verb} with ${person.name}${proposal.romantic ? ' (a date)' : ''}`, placeId: option.placeId, kind: 'plan', refId: plan.id })
  play.speech(DisplayName(person), `"${cap(label)}. See you there."`)
  play.system(`In your agenda: ${type.noun} with ${person.name}, ${label}. They'll wait for you at the entrance.`)
  history(play, person.id, `Arranged ${type.noun}${proposal.romantic ? ' (a date)' : ''}, ${label}.`)
}

/** The plan waiting for the party here and now. */
export function planHere(state: GameState, personId?: string): Plan | undefined {
  const current = now(state)
  return Object.values(state.plans ?? {}).find((plan) =>
    (!personId || plan.personId === personId) &&
    (plan.status === 'met' ? sameSlot(current, plan) : plan.status === 'planned' && planNow(state, plan.personId)?.id === plan.id) &&
    plan.placeId === state.currentLocationId &&
    state.actors[plan.personId]?.locationId === state.currentLocationId)
}

/** They join you until you are done. */
function meet(play: Play, plan: Plan): void {
  const person = play.state.actors[plan.personId]
  play.update((draft) => {
    joinParty(draft, plan.personId)
    draft.plans![plan.id].status = 'met'
  })
  play.speech(DisplayName(person), `"There you are. Ready?"`)
  play.log({ kind: 'chips', chips: [{ tone: 'good', text: `${person.name} is with you for ${PLAN_TYPES[plan.kind].noun}` }] })
}

/** Does it together: the time, the cost, a roll for how it goes, and what it does for you both. */
async function doPlan(play: Play, actorId: string, plan: Plan): Promise<void> {
  if (plan.status === 'planned') meet(play, plan)
  const type = PLAN_TYPES[plan.kind]
  const person = play.state.actors[plan.personId]
  const name = DisplayName(person)
  if (type.cost) {
    if (play.state.party.money >= type.cost) play.tool('change_money', { direction: 'lose', amount: type.cost, reason: `${cap(type.noun)} with ${first(person)}` })
    else {
      play.narrate(`You come up short. ${first(person)} pays, and says it's fine.`)
      relShift(play, person.id, 'personal', -3, true)
    }
  }
  const keen = keenOn(person, plan.kind)
  const difficulty: DifficultyId = keen === 1 ? 'easy' : keen === -1 ? 'hard' : relOf(person).personal >= 60 ? 'easy' : 'moderate'
  const result = await play.check(spec(actorId, type.skill, difficulty, `${type.verb} with ${refName(person)}`, person.id))
  const activity = type.activityId ? ACTIVITIES.find((entry) => entry.id === type.activityId) : undefined
  play.update((draft) => {
    advanceClock(draft, type.minutes)
    const player = draft.actors[draft.playerId]
    const needs = { ...(activity?.needs ?? {}), ...(type.needs ?? {}) }
    const taste = tasteEffect(player, type.pastimes, type.minutes)
    changeNeeds(player, { ...needs, fun: (needs.fun ?? 0) + taste.fun + (result.success ? 10 : 0), energy: (needs.energy ?? 0) + taste.energy, social: (needs.social ?? 0) + 20 })
    if (activity?.skills?.[0] && activity.points) addSkillPoints(player, activity.skills[0], activity.points)
  })
  play.narrate(result.success ? type.good : type.bad)
  const great = result.grade === 'critical_success'
  const romantic = plan.romantic || (type.dateable && romanticallyOpen(person, play.state.actors[actorId]) && relOf(person).romantic >= 20)
  if (result.success) {
    relShift(play, person.id, 'personal', great ? 18 : 12)
    if (romantic) relShift(play, person.id, 'romantic', plan.romantic ? (great ? 20 : 15) : 6)
    if (type.business) relShift(play, person.id, 'business', type.business)
  } else {
    relShift(play, person.id, 'personal', 3)
    if (plan.romantic) relShift(play, person.id, 'romantic', 2)
  }
  play.update((draft) => {
    leaveParty(draft, plan.personId, false)
    draft.plans![plan.id].status = 'done'
  })
  closeCommitment(play, plan.id, 'done')
  const where = play.state.locations[plan.placeId].name
  history(play, person.id, `${cap(type.noun)} together at ${where}${plan.romantic ? ' (a date)' : ''}: ${result.success ? 'it went well' : 'a bit awkward'}.`)
  jot(play, `${cap(type.noun)} with ${person.name} at ${where}.`)
  giveXp(play, 1)
  play.speech(name, result.success ? '"We should do that again."' : '"Well. That was... something."')
}

/** Plans whose time has gone by: stood up, or met and never got round to it. Each turn. */
export function checkPlans(play: Play): void {
  const current = now(play.state)
  for (const plan of Object.values(play.state.plans ?? {})) {
    if (plan.status !== 'planned' && plan.status !== 'met') continue
    const person = play.state.actors[plan.personId]
    const type = PLAN_TYPES[plan.kind]
    if (isPast(play.state, plan)) {
      if (plan.status === 'met') {
        play.update((draft) => {
          leaveParty(draft, plan.personId, false)
          draft.plans![plan.id].status = 'done'
        })
        play.system(`${person.name} heads off. You never got round to ${type.noun}.`)
        relShift(play, person.id, 'personal', -4)
        closeCommitment(play, plan.id, 'done')
        continue
      }
      play.update((draft) => {
        draft.plans![plan.id].status = 'missed'
      })
      closeCommitment(play, plan.id, 'missed')
      play.system(`You stood ${person.name} up: ${type.noun}, ${formatWhen(play.state, plan)}. They waited.`)
      relShift(play, person.id, 'personal', -10)
      if (plan.romantic) relShift(play, person.id, 'romantic', -8)
      history(play, person.id, `You stood them up (${type.noun}).`)
      continue
    }
    const key = `plan_seen_${plan.id}`
    if (plan.status === 'planned' && sameSlot(current, plan) && play.state.currentLocationId === plan.placeId && person.locationId === plan.placeId && !play.state.flags[key]) {
      play.update((draft) => {
        draft.flags[key] = 1
      })
      play.narrate(`${person.name} is waiting by the entrance.`)
    }
  }
}

/** For the AI and the suggestions: the plan this minute, and the times on offer. */
export function planNotes(state: GameState): string[] {
  const lines: string[] = []
  const proposal = state.proposal
  if (proposal) {
    lines.push(`PLAN OPTIONS ${state.actors[proposal.personId].name} [${proposal.personId}] just offered for ${PLAN_TYPES[proposal.kind].noun}: ${proposal.options.map((option, index) => `${index}) ${optionLabel(state, option)}`).join('; ')}. To pick one: verb "arrange", target them, item its number; "none" turns them all down.`)
  }
  const plan = planHere(state)
  if (plan) lines.push(`PLAN NOW: ${PLAN_TYPES[plan.kind].noun} with [${plan.personId}] here, ${plan.status === 'met' ? 'they are with the party' : 'they are waiting at the entrance'}. Verb "arrange" with item "meet" to meet them, "start" to do it.`)
  const upcoming = Object.values(state.plans ?? {}).filter((entry) => entry.status === 'planned' && !isPast(state, entry))
  if (upcoming.length) lines.push(`ARRANGED: ${upcoming.map((entry) => `${PLAN_TYPES[entry.kind].noun} with [${entry.personId}], ${formatWhen(state, entry)} at ${state.locations[entry.placeId].name}`).join('; ')}. "arrange" with item "cancel" calls one off.`)
  return lines
}

export { optionLabel }

// Flirting, kissing, dates, and what happens when partners find out about
// each other. Every step is a roll: easy with someone who already likes you,
// close to impossible with someone who barely knows you.

import { nextSlot, formatWhen, now, sameSlot } from '../engine/calendar'
import { DisplayName, learn, relOf, romanticallyOpen } from '../engine/people'
import { nextFloat } from '../engine/rng'
import type { DifficultyId } from '../engine/rules'
import type { Actor } from '../engine/types'
import type { Play } from './play'
import { spec } from './resolve'
import { addCommitment, closeCommitment, history, relShift } from './social'
import { weddingScandal } from './storylines'
import { jot } from './world'

function attraction(actor: Actor): number {
  const rel = relOf(actor)
  return rel.romantic * 0.6 + rel.personal * 0.4
}

function notInterested(play: Play, person: Actor): void {
  play.update((draft) => {
    learn(draft.actors[person.id], 'orientation')
  })
  play.speech(DisplayName(person), '"That\'s sweet. You\'re not my type, though. Not in that way."')
  history(play, person.id, 'Turned down your advances, kindly.')
}

export async function flirt(play: Play, actorId: string, person: Actor, reply?: string, replyFail?: string): Promise<void> {
  if (!romanticallyOpen(person, play.state.actors[actorId])) return notInterested(play, person)
  const score = attraction(person)
  const difficulty: DifficultyId = score >= 60 ? 'easy' : score >= 40 ? 'moderate' : score >= 25 ? 'hard' : 'very_hard'
  const result = await play.check(spec(actorId, 'persuasion', difficulty, `Charm ${DisplayName(person)}`, person.id))
  if (result.success) {
    play.speech(DisplayName(person), reply || '"You\'re trouble, aren\'t you?" A smile that lasts a beat too long.')
    relShift(play, person.id, 'romantic', result.grade === 'critical_success' ? 20 : 12)
    relShift(play, person.id, 'personal', 3, true)
    play.update((draft) => {
      learn(draft.actors[person.id], 'orientation')
    })
    return
  }
  play.speech(DisplayName(person), replyFail || '"Smooth." They don\'t mean it.')
  relShift(play, person.id, 'romantic', result.grade === 'critical_failure' ? -10 : -4)
  if (result.grade === 'critical_failure') relShift(play, person.id, 'personal', -10)
}

export async function kiss(play: Play, actorId: string, person: Actor): Promise<void> {
  if (!romanticallyOpen(person, play.state.actors[actorId])) {
    play.speech(DisplayName(person), '"Whoa. No."')
    relShift(play, person.id, 'personal', -15)
    play.update((draft) => {
      learn(draft.actors[person.id], 'orientation')
    })
    return
  }
  const romantic = relOf(person).romantic
  const difficulty: DifficultyId = romantic >= 70 ? 'easy' : romantic >= 55 ? 'moderate' : romantic >= 40 ? 'hard' : romantic >= 25 ? 'very_hard' : 'extreme'
  const result = await play.check(spec(actorId, 'persuasion', difficulty, `Kiss ${DisplayName(person)}`, person.id))
  if (!result.success) {
    play.narrate(`${DisplayName(person)} turns away at the last second. ${result.grade === 'critical_failure' ? 'There is a slap. People turn to look.' : 'An awkward laugh.'}`)
    relShift(play, person.id, 'romantic', -10)
    relShift(play, person.id, 'personal', result.grade === 'critical_failure' ? -20 : -8)
    history(play, person.id, 'You tried to kiss them. It did not go well.')
    return
  }
  play.narrate(`${DisplayName(person)} kisses you back.`)
  relShift(play, person.id, 'romantic', 20)
  history(play, person.id, 'You kissed.')
  weddingScandal(play, person.id)
  if (relOf(play.state.actors[person.id]).romantic >= 75 && !person.persona?.partner) {
    play.update((draft) => {
      draft.actors[person.id].persona!.partner = true
    })
    play.log({ kind: 'chips', chips: [{ tone: 'good', text: `You and ${person.name} are together` }] })
    jot(play, `You and ${person.name} are seeing each other.`)
  }
}

/** Asks someone out: a date tomorrow evening at their usual place. */
export async function askOut(play: Play, actorId: string, person: Actor): Promise<void> {
  const existing = play.state.agenda.find((entry) => entry.kind === 'date' && entry.refId === person.id && entry.status === 'planned')
  if (existing) {
    if (sameSlot(now(play.state), existing) && play.state.currentLocationId === existing.placeId) return goOnDate(play, person, existing.refId!)
    return play.system(`You already have a date with ${person.name}, ${formatWhen(play.state, existing)}.`)
  }
  if (!romanticallyOpen(person, play.state.actors[actorId])) return notInterested(play, person)
  const romantic = relOf(person).romantic
  if (romantic < 25) {
    play.speech(DisplayName(person), '"A date? We hardly know each other."')
    return
  }
  const result = await play.check(spec(actorId, 'persuasion', romantic >= 50 ? 'easy' : 'moderate', `Ask ${DisplayName(person)} out`, person.id))
  if (!result.success) {
    play.speech(DisplayName(person), '"Maybe. Ask me again some time."')
    return
  }
  const when = nextSlot(play.state, 'evening', 1)
  const place = person.persona?.home ?? play.state.currentLocationId
  play.speech(DisplayName(person), `"All right. ${formatWhen(play.state, when)[0].toUpperCase()}${formatWhen(play.state, when).slice(1)}. Don't be late."`)
  addCommitment(play, { day: when.day, slot: when.slot, title: `Date with ${person.name}`, placeId: place, kind: 'date', refId: person.id })
  history(play, person.id, `Agreed to a date, ${formatWhen(play.state, when)}.`)
}

function goOnDate(play: Play, person: Actor, refId: string): void {
  const cost = Math.min(30, play.state.party.money)
  if (cost) play.tool('change_money', { direction: 'lose', amount: cost, reason: 'Dinner' })
  play.narrate(`Cheap wine, a table by the window, and two hours that feel like ten minutes.`)
  relShift(play, person.id, 'romantic', 15)
  relShift(play, person.id, 'personal', 10)
  closeCommitment(play, refId, 'done')
  history(play, person.id, 'You went on a date.')
}

/** Partners find out about each other sooner or later. Called once per new day. */
export function jealousy(play: Play): void {
  const partners = Object.values(play.state.actors).filter((actor) => actor.persona?.partner)
  if (partners.length < 2) return
  for (const partner of partners) {
    let roll = 1
    play.update((draft) => {
      roll = nextFloat(draft.rng)
    })
    const jealous = partner.persona?.profile?.traits.includes('jealous') ? 0.15 : 0
    if (roll > 0.15 + jealous + 0.05 * (partners.length - 2)) continue
    const rival = partners.find((other) => other.id !== partner.id)!
    play.update((draft) => {
      const actor = draft.actors[partner.id]
      actor.persona!.partner = false
    })
    relShift(play, partner.id, 'romantic', -45)
    relShift(play, partner.id, 'personal', -25)
    history(play, partner.id, `Found out about you and ${rival.name}. It's over.`)
    play.narrate(`Your phone lights up: ${partner.name} knows about ${rival.name}. The messages get shorter and angrier, and then they stop.`)
    jot(play, `${partner.name} found out about ${rival.name} and ended it.`)
    return
  }
}

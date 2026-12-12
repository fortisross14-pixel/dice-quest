// The town's people: learning names, hearing gossip, being offered work,
// taking it on, and people coming and going with the time of day.

import { isNightTime, learnName, DisplayName, refName, updateSchedules } from '../engine/people'
import { placeActor } from '../engine/map'
import { EVENT_TEXT, leaveParty, react, type Reaction } from '../engine/party'
import { DISLIKES, LEAVE_LINE, LIKES } from '../content/companions'
import { giveXp, factionShift, jot } from './world'
import { XP } from '../engine/world'
import type { Actor, GameState, Offer } from '../engine/types'
import type { Play } from './play'
import { bringTrouble, startFight } from './combat'
import { spec } from './resolve'

export function offerOf(state: GameState, giverId: string): Offer | undefined {
  return Object.values(state.offers).find((offer) => offer.giverId === giverId)
}

/** Is it the right time and place for this job? */
export function offerReady(state: GameState, offer: Offer): boolean {
  if (offer.status !== 'accepted' || state.currentLocationId !== offer.placeId) return false
  return offer.when === 'night' ? isNightTime(state.clock.minute) : !isNightTime(state.clock.minute)
}

function whenText(offer: Offer): string {
  return offer.when === 'night' ? 'after dark' : 'during the day'
}

/** What happens after someone has answered: introductions, gossip, a job offer. */
export function afterTalk(play: Play, personId: string, options: { asksName: boolean; about?: string; hostile: boolean }): void {
  const person = play.state.actors[personId]
  if (!person.persona) return

  if (options.asksName && person.known === false) {
    play.speech(DisplayName(person), person.persona.intro)
    play.update((draft) => {
      learnName(draft.actors[personId])
    })
    play.log({ kind: 'system', text: `You now know them as ${person.name}.` })
    jot(play, `You met ${person.name}, ${person.role}.`)
  }

  if (!options.hostile && person.attitude >= -1) {
    const told = gossip(play, personId, options.about)
    if (!told) pitch(play, personId)
  }

  play.update((draft) => {
    const persona = draft.actors[personId].persona
    if (persona) persona.talks += 1
  })
}

/** Tells the party something true about someone they have talked to. Returns true if it did. */
function gossip(play: Play, personId: string, about?: string): boolean {
  const person = play.state.actors[personId]
  const entries = person.persona?.gossip ?? []
  const candidates = entries.filter((entry) => !entry.told && (play.state.actors[entry.about]?.persona?.talks ?? 0) > 0)
  const entry = candidates.find((candidate) => candidate.about === about) ?? (about ? undefined : candidates[0])
  if (!entry) return false
  const subject = play.state.actors[entry.about]
  play.speech(DisplayName(person), entry.line)
  play.update((draft) => {
    const draftEntry = draft.actors[personId].persona!.gossip.find((other) => other.about === entry.about)!
    draftEntry.told = true
    const target = draft.actors[entry.about]
    target.known = true
    if (target.persona) target.persona.secretKnown = true
  })
  play.tool('record_fact', { subject: subject.name, fact: `${person.name} warned you about ${subject.name}: ${subject.persona?.secret ?? entry.line}` })
  jot(play, `${person.name} warned you about ${subject.name}.`)
  giveXp(play, XP.secret)
  return true
}

/** Offers a job once the party has talked to someone a little. */
function pitch(play: Play, personId: string): void {
  const person = play.state.actors[personId]
  const offer = offerOf(play.state, personId)
  if (!offer || offer.status !== 'hidden' || person.attitude < 0) return
  if ((person.persona?.talks ?? 0) < 1) return
  play.speech(DisplayName(person), offer.pitch)
  play.update((draft) => {
    draft.offers[offer.id].status = 'offered'
  })
}

/** Takes a job someone offered. */
export function acceptOffer(play: Play, offer: Offer): void {
  const giver = play.state.actors[offer.giverId]
  const place = play.state.locations[offer.placeId]
  play.update((draft) => {
    const draftOffer = draft.offers[offer.id]
    draftOffer.status = 'accepted'
    draftOffer.acceptedDay = draft.clock.day
    learnName(draft.actors[offer.giverId])
  })
  play.speech(giver.name, offer.kind === 'legal' ? '"Good. See you there."' : `"Knew you were all right. ${place.name}, ${whenText(offer)}. Don't be late."`)
  play.tool('update_quest', { quest: offer.summary, action: 'start', note: `${giver.name}: at ${place.name}, ${whenText(offer)}. $${offer.reward}.` })
  jot(play, `You agreed to a job for ${giver.name}: ${offer.summary.toLowerCase()}.`)
}

export function declineOffer(play: Play, offer: Offer): void {
  const giver = play.state.actors[offer.giverId]
  play.update((draft) => {
    draft.offers[offer.id].status = 'declined'
  })
  if (offer.kind !== 'legal') play.note('refused_crime')
  play.speech(DisplayName(giver), offer.kind === 'criminal' ? '"Suit yourself. Offer won\'t come twice."' : '"No harm in asking."')
}

/** Does the job: one roll decides it. A dangerous job gone wrong becomes a fight. */
export async function doOffer(play: Play, actorId: string, offer: Offer): Promise<void> {
  const giver = play.state.actors[offer.giverId]
  const result = await play.check(spec(actorId, offer.skill, offer.difficulty, offer.summary))
  if (result.success) {
    play.narrate(offer.successText)
    play.tool('change_money', { direction: 'gain', amount: offer.reward, reason: offer.summary })
    play.tool('set_attitude', { actor: giver.id, change: 'better', reason: 'Did the job' })
    play.tool('update_quest', { quest: offer.summary, action: 'complete', note: 'Done, and paid.' })
    play.update((draft) => {
      draft.offers[offer.id].status = 'done'
    })
    play.note(offer.kind === 'legal' ? 'honest_job' : 'crime_job')
    jot(play, `You did the job for ${giver.name} and were paid $${offer.reward}.`)
    giveXp(play, XP.job)
    if (giver.faction) factionShift(play, giver.faction, 1, `you did a job for ${giver.name}`)
    if (offer.kind !== 'legal') {
      play.tool('record_fact', { subject: giver.name, fact: `You did a ${offer.kind} job for ${giver.name}: ${offer.summary}.` })
    }
    return
  }
  play.narrate(offer.failureText)
  play.update((draft) => {
    draft.offers[offer.id].status = 'failed'
  })
  if (offer.kind !== 'legal') play.note('crime_job')
  jot(play, `The job for ${giver.name} went wrong.`)
  play.tool('update_quest', { quest: offer.summary, action: 'fail', note: 'It went wrong.' })
  if (offer.kind === 'legal') {
    const half = Math.floor(offer.reward / 2)
    if (half > 0) play.tool('change_money', { direction: 'gain', amount: half, reason: 'Half pay' })
    play.tool('set_attitude', { actor: giver.id, change: 'worse', reason: 'Botched the job' })
    return
  }
  play.tool('record_fact', { subject: giver.name, fact: `A ${offer.kind} job for ${giver.name} went wrong: ${offer.summary}.` })
  if (offer.dangerous) {
    const trouble = bringTrouble(play, [
      { name: 'Dock guard', look: 'a big guard with a torch and a bat', role: 'night security' },
      { name: 'Second guard', look: 'a younger guard with a bat', role: 'night security' },
    ])
    startFight(play, trouble, trouble[0])
  }
}

/** People come and go with the time; jobs wait for no one. Pass the play after a turn. */
export function afterTime(play: Play): void {
  const state = play.state
  // Whoever gave an accepted job waits at the place when it is time.
  const keep: string[] = []
  for (const offer of Object.values(state.offers)) {
    if (offer.status !== 'accepted') continue
    const time = offer.when === 'night' ? isNightTime(state.clock.minute) : !isNightTime(state.clock.minute)
    if (time) keep.push(offer.giverId)
  }
  let moves: { arrived: Actor[]; left: Actor[] } = { arrived: [], left: [] }
  play.update((draft) => {
    moves = updateSchedules(draft, keep)
    for (const offer of Object.values(draft.offers)) {
      if (offer.status !== 'accepted' || !keep.includes(offer.giverId)) continue
      const giver = draft.actors[offer.giverId]
      if (giver.locationId !== offer.placeId && !giver.conditions.includes('downed')) placeActor(draft, giver, offer.placeId)
    }
  })
  for (const actor of moves.arrived) play.narrate(`${DisplayName(play.state.actors[actor.id])} turns up.`)
  for (const actor of moves.left) play.narrate(`${DisplayName(play.state.actors[actor.id])} heads off.`)

  // A job not done by its deadline is missed.
  for (const offer of Object.values(play.state.offers)) {
    if (offer.status !== 'accepted' || offer.acceptedDay === undefined) continue
    const { day, minute } = play.state.clock
    // A night job can be done that night or the next; a day job that day or the next.
    const late = offer.when === 'night'
      ? day > offer.acceptedDay + 2 || (day === offer.acceptedDay + 2 && minute >= 5 * 60)
      : day >= offer.acceptedDay + 2
    if (!late) continue
    const giver = play.state.actors[offer.giverId]
    play.update((draft) => {
      draft.offers[offer.id].status = 'missed'
    })
    play.system(`You never showed up for ${refName(giver)}'s job.`)
    jot(play, `You never showed up for ${giver.name}'s job.`)
    play.tool('update_quest', { quest: offer.summary, action: 'fail', note: 'You did not show up.' })
    play.tool('set_attitude', { actor: giver.id, change: 'worse', reason: 'Stood up' })
  }
}

/** Companions react to what the party just did: approval, a line, and maybe a walk-out. */
export function companionsReact(play: Play): void {
  if (!play.events.length || play.state.party.memberIds.length < 2) return
  let result: { reactions: Reaction[]; leaving: string[] } = { reactions: [], leaving: [] }
  play.update((draft) => {
    result = react(draft, play.events)
  })
  const chips = result.reactions.map((reaction) => ({
    tone: (reaction.delta > 0 ? 'good' : 'bad') as 'good' | 'bad',
    text: `${play.state.actors[reaction.id].name} ${reaction.delta > 0 ? 'approves' : 'disapproves'}: ${EVENT_TEXT[reaction.event]}`,
  }))
  if (chips.length) play.log({ kind: 'chips', chips })
  // The strongest feeling gets said out loud.
  const loudest = [...result.reactions].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0]
  if (loudest && Math.abs(loudest.delta) >= 5) {
    const lines = loudest.delta > 0 ? LIKES[loudest.event] : DISLIKES[loudest.event]
    if (lines) play.speech(play.state.actors[loudest.id].name, play.line(lines, {}))
  }
  for (const id of result.leaving) {
    const name = play.state.actors[id].name
    play.speech(name, LEAVE_LINE)
    play.update((draft) => leaveParty(draft, id, true))
    jot(play, `${name} walked out on you.`)
    play.log({ kind: 'chips', chips: [{ tone: 'bad', text: `${name} leaves the party` }] })
  }
  play.events = []
}

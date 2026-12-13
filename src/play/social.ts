// The town's people: getting to know them, what they say about each other,
// the gigs some of them offer and when, and people coming and going.

import { changeNeeds } from '../engine/needs'
import { nextFloat } from '../engine/rng'
import { DISLIKES, LEAVE_LINE, LIKES } from '../content/companions'
import { formatWhen, isPast, nextSlot, now, sameSlot, type When } from '../engine/calendar'
import { placeActor } from '../engine/map'
import { EVENT_TEXT, leaveParty, react, type Reaction } from '../engine/party'
import {
  DisplayName, addHearsay, changeRel, learn, learnName, noteHistory, refName, relOf, updateSchedules,
} from '../engine/people'
import type { Commitment, GameState, Offer, Relations } from '../engine/types'
import { XP } from '../engine/world'
import { bringTrouble, startFight } from './combat'
import type { Play } from './play'
import { spec } from './resolve'
import { factionShift, giveXp, jot } from './world'
import { tellNews } from './storylines'
import { pitchJob } from './work'

export type Topic = 'name' | 'job' | 'home' | 'news' | 'self'

export function offerOf(state: GameState, giverId: string): Offer | undefined {
  return Object.values(state.offers).find((offer) => offer.giverId === giverId)
}

export function offerWhen(offer: Offer): When | null {
  return offer.day !== undefined && offer.slot ? { day: offer.day, slot: offer.slot } : null
}

/** Is it the right time and place for this job? */
export function offerReady(state: GameState, offer: Offer): boolean {
  const when = offerWhen(offer)
  return offer.status === 'accepted' && state.currentLocationId === offer.placeId && !!when && sameSlot(now(state), when)
}

// --- Relationships, shown as they move ---------------------------------------------


/** Moves a meter and shows it as a chip. */
export function relShift(play: Play, actorId: string, kind: keyof Relations, delta: number, quiet = false): number {
  let moved = 0
  play.update((draft) => {
    moved = changeRel(draft.actors[actorId], kind, delta)
  })
  // Shown in the turn's effects strip (play/effects.ts), quiet or not.
  void quiet
  return moved
}

export function history(play: Play, actorId: string, text: string): void {
  play.update((draft) => noteHistory(draft.actors[actorId], draft.clock.day, text))
}

// --- The agenda ----------------------------------------------------------------------

export function addCommitment(play: Play, entry: Omit<Commitment, 'id' | 'status'>): void {
  play.update((draft) => {
    const id = `c_${draft.agenda.length + 1}_${entry.day}_${entry.slot}`
    draft.agenda.push({ ...entry, id, status: 'planned' })
  })
}

export function closeCommitment(play: Play, refId: string, status: Commitment['status']): void {
  play.update((draft) => {
    for (const entry of draft.agenda) if (entry.refId === refId && entry.status === 'planned') entry.status = status
  })
}

// --- Conversation ------------------------------------------------------------------

/** What happens after someone has answered: what you learn, what they tell you, what they offer. */
export function afterTalk(play: Play, personId: string, options: { topic?: Topic; about?: string; hostile: boolean; rebuffed?: boolean }): void {
  const person = play.state.actors[personId]
  if (!person.persona) return
  const persona = person.persona
  const here = play.state.locations[play.state.currentLocationId].name

  if (persona.talks === 0) history(play, personId, `First met at ${here}.`)
  if (!options.hostile) {
    play.update((draft) => {
      changeNeeds(draft.actors[draft.playerId], { social: options.rebuffed ? 3 : relOf(person).personal >= 55 ? 12 : 8 })
    })
  }
  // Turned down: a little awkwardness, and no warm chat after it.
  if (options.rebuffed && !options.hostile) relShift(play, personId, 'personal', -2)
  else if (!options.hostile && persona.talks < 6) relShift(play, personId, 'personal', 3, true)

  if (options.topic === 'name' && person.known === false) {
    play.speech(DisplayName(person), persona.intro)
    play.update((draft) => {
      learnName(draft.actors[personId])
    })
    play.log({ kind: 'system', text: `You now know them as ${person.name}.` })
    jot(play, `You met ${person.name}, ${person.role}.`)
  }
  if (options.topic === 'job' && persona.profile) {
    let learned = false
    play.update((draft) => {
      learned = learn(draft.actors[personId], 'job')
    })
    if (learned) play.log({ kind: 'system', text: `Noted: ${refName(person)} works as a ${persona.profile.job}.` })
  }
  if (options.topic === 'home' && persona.profile) {
    if (relOf(person).personal < 45) {
      play.speech(DisplayName(person), '"Why do you want to know where I live?"')
    } else {
      let learned = false
      play.update((draft) => {
        learned = learn(draft.actors[personId], 'residence')
      })
      if (learned) play.log({ kind: 'system', text: `Noted: ${refName(person)} lives in ${persona.profile.residence}.` })
    }
  }

  // People do not tell a stranger their life story. Asking a name gets a name;
  // news and gossip come when asked for, or now and then from someone who
  // already knows and likes you; work comes up once you are acquainted.
  if (!options.hostile && !options.rebuffed && person.attitude >= -1) {
    let told = false
    if (options.topic === 'news') told = tellNews(play, personId, true)
    else if (options.about) told = gossip(play, personId, options.about)
    // "How are you?": someone with big news of their own shares it.
    else if (options.topic === 'self') told = tellNews(play, personId, false)
    else if (options.topic !== 'name' && persona.talks >= 2) {
      const warm = relOf(person).personal >= 50
      const chatty = persona.profile?.social === 'open' || persona.profile?.traits.includes('gossip')
      let roll = 1
      play.update((draft) => {
        roll = nextFloat(draft.rng)
      })
      if (roll < (warm ? 0.3 : 0.1) + (chatty ? 0.25 : 0)) told = gossip(play, personId) || tellNews(play, personId, false)
    }
    if (!told && options.topic !== 'name' && persona.talks >= 1 && !pitchJob(play, play.state.actors[personId])) pitch(play, personId)
  }

  play.update((draft) => {
    const draftPersona = draft.actors[personId].persona
    if (draftPersona) draftPersona.talks += 1
  })
}

/** Tells the party something true about someone they have met. Returns true if it did. */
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
    addHearsay(target, personId, draft.clock.day, entry.line)
    if (entry.reveals) learn(target, entry.reveals)
  })
  play.tool('record_fact', { subject: subject.name, fact: `${person.name} warned you about ${subject.name}: ${subject.persona?.secret ?? entry.line}` })
  jot(play, `${person.name} told you something about ${subject.name}.`)
  giveXp(play, XP.secret)
  return true
}

/**
 * Offers a gig, but only to someone they have come to trust or do business
 * with, and only after a couple of conversations.
 */
function pitch(play: Play, personId: string): void {
  const person = play.state.actors[personId]
  const offer = offerOf(play.state, personId)
  if (!offer || offer.status !== 'hidden' || person.attitude < 0) return
  const rel = relOf(person)
  if ((person.persona?.talks ?? 0) < 2 || (rel.personal < 55 && rel.business < 15)) return
  const when = nextSlot(play.state, offer.when === 'night' ? 'night' : 'afternoon', offer.when === 'night' ? 0 : 1)
  play.update((draft) => {
    const draftOffer = draft.offers[offer.id]
    draftOffer.status = 'offered'
    draftOffer.day = when.day
    draftOffer.slot = when.slot
  })
  const place = play.state.locations[offer.placeId].name
  play.speech(DisplayName(person), offer.pitch)
  play.log({ kind: 'system', text: `Offer: ${offer.summary}. ${place}, ${formatWhen(play.state, when)}. $${offer.reward}.` })
  history(play, personId, `Offered you a ${offer.kind === 'legal' ? 'job' : 'gig'}: ${offer.summary.toLowerCase()}, at ${place}, ${formatWhen(play.state, when)}, for $${offer.reward}.`)
}

/** Takes a job someone offered. */
export function acceptOffer(play: Play, offer: Offer): void {
  const giver = play.state.actors[offer.giverId]
  const place = play.state.locations[offer.placeId]
  const when = offerWhen(offer) ?? nextSlot(play.state, offer.when === 'night' ? 'night' : 'afternoon')
  play.update((draft) => {
    const draftOffer = draft.offers[offer.id]
    draftOffer.status = 'accepted'
    draftOffer.acceptedDay = draft.clock.day
    draftOffer.day = when.day
    draftOffer.slot = when.slot
    learnName(draft.actors[offer.giverId])
  })
  play.speech(giver.name, offer.kind === 'legal' ? '"Good. See you there."' : `"Knew you were all right. ${place.name}, ${formatWhen(play.state, when)}. Don't be late."`)
  play.tool('update_quest', { quest: offer.summary, action: 'start', note: `${giver.name}: ${place.name}, ${formatWhen(play.state, when)}. $${offer.reward}.` })
  addCommitment(play, { day: when.day, slot: when.slot, title: `${offer.summary} (${giver.name})`, placeId: offer.placeId, kind: 'gig', refId: offer.id })
  history(play, giver.id, `You agreed to the job.`)
  jot(play, `You agreed to a job for ${giver.name}: ${offer.summary.toLowerCase()}.`)
}

export function declineOffer(play: Play, offer: Offer): void {
  const giver = play.state.actors[offer.giverId]
  play.update((draft) => {
    draft.offers[offer.id].status = 'declined'
  })
  if (offer.kind !== 'legal') play.note('refused_crime')
  history(play, giver.id, 'You turned the job down.')
  play.speech(DisplayName(giver), offer.kind === 'criminal' ? '"Suit yourself. Offer won\'t come twice."' : '"No harm in asking."')
}

/** Pay grows with how well it went: up to half as much again for a roll that beats the target by 10. */
export function scaledPay(base: number, margin: number): number {
  return Math.round(base * (1 + Math.max(0, Math.min(10, margin)) / 20))
}

/** Does the job: one roll decides it. A dangerous job gone wrong becomes a fight. */
export async function doOffer(play: Play, actorId: string, offer: Offer): Promise<void> {
  const giver = play.state.actors[offer.giverId]
  const result = await play.check(spec(actorId, offer.skill, offer.difficulty, offer.summary))
  closeCommitment(play, offer.id, 'done')
  if (result.success) {
    const pay = scaledPay(offer.reward, result.total - result.target)
    play.narrate(offer.successText)
    play.tool('change_money', { direction: 'gain', amount: pay, reason: offer.summary })
    relShift(play, giver.id, 'business', 15)
    relShift(play, giver.id, 'personal', 5, true)
    play.tool('update_quest', { quest: offer.summary, action: 'complete', note: `Done, and paid $${pay}.` })
    play.update((draft) => {
      draft.offers[offer.id].status = 'done'
    })
    history(play, giver.id, `Job done: ${offer.summary.toLowerCase()}. Paid $${pay}.`)
    play.note(offer.kind === 'legal' ? 'honest_job' : 'crime_job')
    jot(play, `You did the job for ${giver.name} and were paid $${pay}.`)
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
  relShift(play, giver.id, 'business', -10)
  history(play, giver.id, `The job went wrong: ${offer.summary.toLowerCase()}.`)
  if (offer.kind !== 'legal') play.note('crime_job')
  jot(play, `The job for ${giver.name} went wrong.`)
  play.tool('update_quest', { quest: offer.summary, action: 'fail', note: 'It went wrong.' })
  if (offer.kind === 'legal') {
    const half = Math.floor(offer.reward / 2)
    if (half > 0) play.tool('change_money', { direction: 'gain', amount: half, reason: 'Half pay' })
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
  const current = now(state)
  // Whoever gave an accepted job waits at the place in its slot.
  const keep: string[] = []
  for (const offer of Object.values(state.offers)) {
    const when = offerWhen(offer)
    if (offer.status === 'accepted' && when && sameSlot(current, when)) keep.push(offer.giverId)
  }
  let moves: { arrived: string[]; left: string[] } = { arrived: [], left: [] }
  play.update((draft) => {
    const moved = updateSchedules(draft, keep)
    moves = { arrived: moved.arrived.map((actor) => actor.id), left: moved.left.map((actor) => actor.id) }
    for (const offer of Object.values(draft.offers)) {
      if (offer.status !== 'accepted' || !keep.includes(offer.giverId)) continue
      const giver = draft.actors[offer.giverId]
      if (giver.locationId !== offer.placeId && !giver.conditions.includes('downed')) placeActor(draft, giver, offer.placeId)
    }
  })
  // A few comings and goings by name; a crowd as a number.
  const told = (ids: string[], one: string, many: string) => {
    if (ids.length > 2) play.narrate(many.replace('{n}', String(ids.length)))
    else for (const id of ids) play.narrate(`${DisplayName(play.state.actors[id])} ${one}.`)
  }
  told(moves.arrived, 'turns up', '{n} people come in.')
  told(moves.left, 'heads off', '{n} people head off.')

  // A job whose slot has passed is missed.
  for (const offer of Object.values(play.state.offers)) {
    const when = offerWhen(offer)
    if (offer.status !== 'accepted' || !when || !isPast(play.state, when)) continue
    const giver = play.state.actors[offer.giverId]
    play.update((draft) => {
      draft.offers[offer.id].status = 'missed'
    })
    closeCommitment(play, offer.id, 'missed')
    play.system(`You never showed up for ${refName(giver)}'s job.`)
    history(play, giver.id, 'You never showed up for the job.')
    jot(play, `You never showed up for ${giver.name}'s job.`)
    play.tool('update_quest', { quest: offer.summary, action: 'fail', note: 'You did not show up.' })
    relShift(play, giver.id, 'business', -15)
    play.tool('set_attitude', { actor: giver.id, change: 'worse', reason: 'Stood up' })
  }
  // Notes in the agenda just pass.
  play.update((draft) => {
    for (const entry of draft.agenda) {
      if (entry.status === 'planned' && entry.kind === 'note' && isPast(draft, entry)) entry.status = 'done'
    }
  })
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

// Plays out an intent: picks the check, rolls it, applies the consequences
// and writes the story lines. Nothing here calls the AI.

import { buildingType } from '../engine/city'
import { isOpen, opensAt } from '../engine/crowd'
import { doActivity } from './activities'
import { maybeMugging, muggingStop, nightOpen } from './underground'
import { ACTION_LINES, ATTACK_AFTERMATH, GREETINGS, NOTHING_TO_SEE, TONE_RESULTS, UNKNOWN_ANSWER, type Outcome } from '../content/lines'
import { NPC_LINES } from '../content/people'
import { resolveTarget, type ActionIntent, type Intent, type SayIntent, type SimpleIntent } from '../engine/intent'
import { DIFFICULTY, type DifficultyId, type SkillId } from '../engine/rules'
import { markPresentMet, presentActors } from '../engine/state'
import type { Actor, CheckResult, CheckSpec, GameState } from '../engine/types'
import { runBeat } from './beats'
import { playerAction, startFight } from './combat'
import type { Play } from './play'
import { acceptOffer, afterTalk, declineOffer, doOffer, offerOf, offerReady } from './social'
import { DisplayName, changeRel, displayName, refName, relOf, romanticallyOpen } from '../engine/people'
import { SLOTS, formatWhen, minutesUntil, nextSlot } from '../engine/calendar'
import { isCompanion, joinParty, leaveParty, recruitBlocker } from '../engine/party'
import { DISMISS_LINE, JOIN_LINES, REFUSE_LINES } from '../content/companions'
import { handleRequest } from './requests'
import { arrange } from './plans'
import { accuse, attend } from './storylines'
import { workShift } from './work'
import { arrest, buy, factionShift, jot, maybePoliceStop, runFromPolice, sellersHere, stealFromStand, talkToPolice } from './world'
import { raiseHeat } from '../engine/world'
import { isPartyTurn } from '../engine/combat'

export function spec(actorId: string, skill: SkillId | 'knack', difficulty: DifficultyId, reason: string, targetId: string | null = null): CheckSpec {
  return { actorId, skill, difficulty, advantage: 'none', targetId, helperId: null, reason }
}

/** The closest rung of the difficulty ladder to a target number. */
export function ladderFor(target: number): DifficultyId {
  let best: DifficultyId = 'moderate'
  for (const [id, entry] of Object.entries(DIFFICULTY) as [DifficultyId, { target: number }][]) {
    if (Math.abs(entry.target - target) < Math.abs(DIFFICULTY[best].target - target)) best = id
  }
  return best
}

function firstName(actor: Actor): string {
  return actor.known === false ? refName(actor) : actor.name.split(/\s+/)[0]
}

function outcomeOf(result: CheckResult): Outcome {
  return result.grade
}

/** Picks the outcome line, falling back from a critical to the plain grade. */
function actionLine(play: Play, verb: string, outcome: Outcome, values: Record<string, string>): string {
  const lines = ACTION_LINES[verb] ?? ACTION_LINES.improvise
  const fallback: Outcome = outcome === 'critical_success' ? 'success' : outcome === 'critical_failure' ? 'failure' : outcome
  return play.line(lines[outcome] ?? lines[fallback], values)
}

/** Describes an intent in a few words, for the line shown before anything happens. */
export function describeIntent(state: GameState, intent: Intent): string {
  const name = (id?: string) => {
    if (!id) return ''
    const ref = resolveTarget(state, id)
    if (!ref) return id
    if (ref.type === 'person') return DisplayName(state.actors[ref.id])
    if (ref.type === 'place') return state.locations[ref.id].name
    return state.locations[state.currentLocationId].objects.find((object) => object.id === ref.id)?.name ?? id
  }
  switch (intent.kind) {
    case 'action': {
      if (intent.verb === 'arrange') {
        const item = (intent.item ?? '').toLowerCase()
        const option = state.proposal?.options[Number.parseInt(item, 10)]
        if (option) return `Agree · ${formatWhen(state, option)} at ${state.locations[option.placeId].name}`
        return `${item === 'meet' ? 'Meet' : item === 'start' ? 'Get started with' : item === 'cancel' ? 'Call off plans with' : item === 'none' ? 'None of those times suit' : 'Arrange'} · ${name(intent.target)}`
      }
      const verb = intent.verb === 'improvise' ? intent.summary || 'Try something' : intent.verb[0].toUpperCase() + intent.verb.slice(1)
      return [verb, name(intent.target), intent.item].filter(Boolean).join(' · ')
    }
    case 'say': {
      if (intent.request) {
        const what = {
          money: `for $${intent.amount ?? 20}`, job: 'for work', favor: 'for a favour', join: 'to join you', hangout: 'to spend time together',
          date: 'out on a date', flirt: '(flirt)', kiss: '(kiss)', invite: 'for an invitation', vote: 'for their vote',
          campaign: 'to join the campaign', info: 'what they know', invest: `to take your money ($${intent.amount ?? 100})`,
          mediate: 'to let the feud go', donate: `to take $${intent.amount ?? 50} towards the rent`,
        }[intent.request]
        return intent.request === 'flirt' ? `Flirt with · ${name(intent.to)}` : intent.request === 'kiss' ? `Kiss · ${name(intent.to)}` : `Ask ${name(intent.to)} · ${what}`
      }
      const tone = intent.asksName ? 'Ask the name of' : { chat: 'Talk to', ask: 'Ask', persuade: 'Persuade', lie: 'Lie to', threaten: 'Threaten', flirt: 'Flirt with', compliment: 'Be kind to', insult: 'Insult' }[intent.tone]
      return `${tone} · ${name(intent.to)}${intent.about ? ` · about ${name(intent.about)}` : ''}`
    }
    case 'question': return 'Question'
    case 'new_place': return `Look for · ${intent.name}`
    case 'refuse': return 'Not possible'
    case 'unclear': return 'Not sure what you mean'
  }
}

/** Runs one intent for one party member. */
export async function resolveIntent(play: Play, actorId: string, intent: Intent): Promise<void> {
  if (intent.kind === 'unclear') {
    play.system('Not sure what you mean. Did you mean one of these?')
    play.update((draft) => {
      draft.choices = intent.options.map((option) => ({ label: option.label, intent: option.intent }))
    })
    return
  }
  if (play.state.encounter?.kind === 'mugging' && (await muggingStop(play, actorId, intent as never))) return
  if (play.state.encounter?.kind === 'police' && (await policeStop(play, actorId, intent))) return
  if (await runBeat(play, actorId, intent)) return
  const fighting = !!play.state.combat
  await resolveSimple(play, actorId, intent)
  // In a fight, anything but moving, asking a question or the fight's own actions uses up the turn's action.
  const free = intent.kind === 'question' || intent.kind === 'refuse' || (intent.kind === 'action' && ['attack', 'hunker', 'flee', 'go'].includes(intent.verb))
  if (fighting && play.state.combat && !free && isPartyTurn(play.state)) {
    play.update((draft) => {
      if (draft.combat) draft.combat.acted = true
    })
  }
}

async function resolveSimple(play: Play, actorId: string, intent: SimpleIntent): Promise<void> {
  switch (intent.kind) {
    case 'question':
      play.narrate(intent.answer || UNKNOWN_ANSWER.replace('{actor}', play.state.actors[actorId].name))
      return
    case 'refuse':
      play.system(intent.reason)
      return
    case 'say':
      await talk(play, actorId, intent)
      return
    case 'new_place': {
      const created = play.tool('create_location', {
        name: intent.name, kind: intent.placeKind, district: intent.district,
        description: intent.description, objects: intent.objects,
      })
      if (!created.ok) return play.system(created.message)
      const id = /\[(loc_[^\]]+)\]/.exec(created.message)?.[1]
      if (id) travel(play, id)
      return
    }
    case 'action':
      await act(play, actorId, intent)
  }
}

// --- Travel and arrival ----------------------------------------------------------

export function arrive(play: Play, first: boolean, peopleOnly = false): void {
  const here = play.state.locations[play.state.currentLocationId]
  if (!peopleOnly) play.narrate(first ? here.description : `Back at ${here.name}.`)
  const people = presentActors(play.state)
  // A busy street: name the people you know and a few faces, then a count.
  if (people.length) {
    const shown = [...people].sort((a, b) => Number(b.known !== false) - Number(a.known !== false)).slice(0, 3)
    const more = people.length - shown.length
    play.narrate(`Here: ${shown.map((person) => (person.known === false ? displayName(person) : `${person.name}, ${person.role}`)).join('; ')}${more > 0 ? `; and ${more} other ${more === 1 ? 'person' : 'people'}` : ''}.`)
  }
}

export function travel(play: Play, locationId: string): boolean {
  const closed = closedTo(play.state, locationId)
  if (closed) {
    play.system(closed)
    return false
  }
  const firstVisit = !play.state.locations[locationId]?.visited
  const outcome = play.tool('travel', { location: locationId })
  if (!outcome.ok) {
    play.system(outcome.message)
    return false
  }
  // Walking off leaves any times someone offered unanswered.
  if (play.state.proposal) play.update((draft) => {
    draft.proposal = null
  })
  arrive(play, firstVisit)
  if (!maybePoliceStop(play)) maybeMugging(play)
  return true
}

/**
 * Why a place will not let you in now, if it will not: a business outside its
 * hours. Homes, streets and anywhere you have a reason to be (your shift, a job
 * you took, something happening there) are never shut to you.
 */
export function closedTo(state: GameState, locationId: string): string | null {
  const place = state.locations[locationId]
  const type = place?.building?.type
  if (!place || !type || !buildingType(type) || (buildingType(type)?.homes ?? 0) > 0 || type === 'empty' || place.id === 'loc_home') return null
  if (isOpen(type, state.clock.day, state.clock.minute)) return null
  if (Object.values(state.jobs ?? {}).some((job) => job.placeId === locationId)) return null
  if (Object.values(state.offers).some((offer) => offer.status === 'accepted' && offer.placeId === locationId)) return null
  if (Object.values(state.storylines ?? {}).some((story) => story.status === 'active' && story.placeId === locationId)) return null
  if (place.id === 'loc_stopped_clock' || place.id === 'loc_ropewalk_alley') return null
  if (nightOpen(state, locationId)) return null
  return `${place.name} is closed. It opens at ${opensAt(type)}.`
}

/** During a police stop only a few things make sense. Returns true if the intent was handled here. */
async function policeStop(play: Play, actorId: string, intent: Intent): Promise<boolean> {
  const officers = play.state.encounter!.officers
  if (intent.kind === 'question' || intent.kind === 'refuse' || intent.kind === 'unclear') return false
  if (intent.kind === 'say') {
    await talkToPolice(play, actorId, intent.tone)
    return true
  }
  if (intent.kind === 'action' && intent.verb === 'comply') {
    play.narrate('You put your hands where they can see them.')
    arrest(play)
    return true
  }
  if (intent.kind === 'action' && (intent.verb === 'flee' || intent.verb === 'go')) {
    await runFromPolice(play, actorId)
    return true
  }
  if (intent.kind === 'action' && intent.verb === 'attack') {
    const target = intent.target && officers.includes(intent.target) ? intent.target : officers[0]
    play.update((draft) => {
      draft.encounter = null
      raiseHeat(draft, 3)
    })
    play.note('violence')
    startFight(play, officers, actorId)
    await playerAction(play, { type: 'attack', target })
    return true
  }
  play.system('The officers are waiting for an answer: talk, go along with it, run, or fight.')
  return true
}

// --- Talking ---------------------------------------------------------------------

const TONE_SKILL: Record<string, SkillId> = { persuade: 'persuasion', lie: 'deception', threaten: 'intimidation' }

export function fallbackReply(state: GameState, person: Actor, topic?: string): string {
  const profile = person.persona?.profile
  if (profile && topic === 'job') return `"I'm a ${profile.job}. Pays the rent, mostly."`
  if (profile && topic === 'home') return relOf(person).personal >= 45 ? `"${profile.residence[0].toUpperCase()}${profile.residence.slice(1)}. Not much, but it's mine."` : '"Around."'
  if (topic === 'news') return '"Nothing I\'d tell a stranger."'
  const authored = NPC_LINES[person.id]
  if (authored) {
    const lines = authored.filter((line) => !line.when || line.when(state))
    if (lines.length) return lines[(state.nextLogId + state.clock.minute) % lines.length].text
  }
  const greetings = GREETINGS[person.attitude] ?? GREETINGS[0]
  return greetings[(state.nextLogId + state.clock.minute) % greetings.length]
}

/**
 * A kind word or a rude one. No roll: the effect follows from who they are.
 * Open and warm people take a compliment well, guarded ones hardly notice;
 * charm helps; someone who already dislikes you does not buy it. An insult
 * always costs, and a violent person may answer with their fists.
 */
function kindWords(play: Play, person: Actor, kind: boolean, reply?: string): void {
  const profile = person.persona?.profile
  const social = profile?.social ?? 'reserved'
  const traits = profile?.traits ?? []
  const charm = play.state.actors[play.state.playerId].attributes.charm
  const speaker = DisplayName(person)
  if (kind) {
    const warmth = { open: 1.2, warm: 1.2, charming: 1, blunt: 0.7, reserved: 0.6, guarded: 0.4 }[social]
    const gain = person.attitude <= -2 ? 0 : Math.max(1, Math.round((3 + Math.max(0, charm)) * warmth))
    play.update((draft) => {
      changeRel(draft.actors[person.id], 'personal', gain)
      if (traits.includes('romantic') && relOf(draft.actors[person.id]).personal >= 55 && romanticallyOpen(draft.actors[person.id], draft.actors[draft.playerId])) changeRel(draft.actors[person.id], 'romantic', 2)
    })
    play.speech(speaker, reply || (gain === 0 ? '"Save it."' : gain >= 5 ? '"Oh! That\'s kind of you to say."' : '"Thanks." A small smile.'))
    return
  }
  const loss = social === 'blunt' ? 6 : social === 'guarded' ? 12 : 10
  play.update((draft) => {
    changeRel(draft.actors[person.id], 'personal', -loss)
  })
  play.speech(speaker, reply || (traits.includes('violent') ? '"Say that again. I dare you."' : '"Wow. Nice to meet you too."'))
  if (traits.includes('violent') && relOf(play.state.actors[person.id]).personal < 25 && !play.state.combat) {
    play.narrate(`${speaker} doesn't wait for an apology.`)
    startFight(play, [person.id], play.state.playerId)
  }
}

async function talk(play: Play, actorId: string, intent: SayIntent): Promise<void> {
  const person = play.state.actors[intent.to]
  play.update((draft) => markPresentMet(draft))
  const speaker = () => DisplayName(play.state.actors[person.id])
  const skill = TONE_SKILL[intent.tone]
  const combat = play.state.combat
  const enemy = !!combat?.enemies.includes(person.id)
  const topic = intent.topic ?? (intent.asksName ? 'name' : undefined)

  if (intent.request || intent.tone === 'flirt') {
    const mark = play.state.nextLogId
    await handleRequest(play, actorId, person, {
      kind: intent.request ?? 'flirt', amount: intent.amount, detail: intent.detail ?? intent.line, tone: intent.tone, reply: intent.reply, replyFail: intent.replyFail,
    })
    // A no is a no: it stings a little, and they don't change the subject to chat.
    const rebuffed = play.state.log.some((block) => block.id >= mark && block.kind === 'roll' && !block.result.success)
    afterTalk(play, person.id, { topic, about: intent.about, hostile: intent.tone === 'threaten', rebuffed })
    return
  }
  if (intent.tone === 'compliment' || intent.tone === 'insult') {
    kindWords(play, person, intent.tone === 'compliment', intent.reply)
    afterTalk(play, person.id, { topic, about: intent.about, hostile: intent.tone === 'insult' })
    return
  }
  if (!skill) {
    // Asking a stranger's name: their own introduction is the answer.
    const introOnly = (topic === 'name' && person.known === false && !!person.persona) || (topic === 'news' && !intent.reply)
    if (!introOnly) play.speech(speaker(), intent.reply || fallbackReply(play.state, person, topic))
    afterTalk(play, person.id, { topic, about: intent.about, hostile: enemy })
    return
  }
  const difficulty: DifficultyId = enemy ? 'hard' : intent.tone === 'threaten' && person.level >= 4 ? 'hard' : 'moderate'
  const reason = enemy ? 'Talk them out of fighting' : { persuade: 'Talk them round', lie: 'Make them believe it', threaten: 'Make them back down' }[intent.tone as 'persuade']
  const result = await play.check(spec(actorId, skill, difficulty, reason, person.id))
  const values = { target: speaker() }
  const lines = TONE_RESULTS[intent.tone]
  if (intent.tone === 'lie') play.note('lie')
  if (intent.tone === 'threaten') play.note('threat')
  if (result.success) {
    play.speech(speaker(), intent.reply || play.line(lines.success, values))
    if (enemy) {
      play.narrate(`${speaker()} lowers their guard. They're out of this fight.`)
      play.update((draft) => {
        if (draft.combat) draft.combat.enemies = draft.combat.enemies.filter((id) => id !== person.id)
      })
      return
    }
    if (intent.tone === 'persuade' && result.grade === 'critical_success') play.tool('set_attitude', { actor: person.id, change: 'better', reason: 'Won over' })
    if (intent.tone === 'threaten') play.tool('set_attitude', { actor: person.id, change: 'worse', reason: 'Threatened' })
  } else {
    play.speech(speaker(), intent.replyFail || play.line(lines.failure, values))
    if (!enemy && (intent.tone !== 'persuade' || result.grade === 'critical_failure')) {
      play.tool('set_attitude', { actor: person.id, change: 'worse', reason: 'It went badly' })
    }
  }
  if (!enemy) afterTalk(play, person.id, { topic, about: intent.about, hostile: intent.tone === 'threaten', rebuffed: !result.success })
}

// --- Actions ---------------------------------------------------------------------

function thingAt(state: GameState, id?: string) {
  return id ? state.locations[state.currentLocationId].objects.find((object) => object.id === id) : undefined
}

function personAt(state: GameState, id?: string): Actor | undefined {
  const actor = id ? state.actors[id] : undefined
  return actor && actor.locationId === state.currentLocationId && !state.party.memberIds.includes(actor.id) ? actor : undefined
}

function inventoryItem(state: GameState, ref?: string) {
  if (!ref) return undefined
  const key = ref.trim().toLowerCase()
  return state.party.inventory.find((item) => item.id === key || item.name.toLowerCase() === key)
    ?? state.party.inventory.find((item) => item.name.toLowerCase().includes(key) || key.includes(item.name.toLowerCase()))
}

async function act(play: Play, actorId: string, intent: ActionIntent): Promise<void> {
  const state = play.state
  const actor = state.actors[actorId]
  const person = personAt(state, intent.target)
  const thing = thingAt(state, intent.target)
  const here = state.locations[state.currentLocationId]
  const values: Record<string, string> = {
    actor: actor.name, target: person ? refName(person) : thing?.name ?? '', thing: thing?.name.toLowerCase() ?? intent.item ?? 'it',
    place: here.name, item: intent.item ?? 'something',
  }
  const flavour = () => intent.flavour && play.narrate(intent.flavour)

  switch (intent.verb) {
    case 'go': {
      if (play.state.combat) return playerAction(play, { type: 'flee' })
      if (!intent.target) return play.system('Where to? Click a door, or open the city map.')
      travel(play, intent.target)
      return
    }
    case 'flee':
      if (play.state.combat) return playerAction(play, { type: 'flee' })
      return play.system('There is nothing to run from.')
    case 'hunker':
      if (play.state.combat) return playerAction(play, { type: 'hunker' })
      return play.system('There is no fight to take cover from.')
    case 'buy':
      return buy(play, intent.item ?? intent.summary)
    case 'activity':
      return await doActivity(play, intent.item ?? '', intent.skill && intent.skill !== 'knack' ? intent.skill : undefined)
    case 'comply':
      return play.system('Nobody is asking you to.')
    case 'recruit': {
      const who = person ?? (intent.target ? undefined : presentActors(state).find((other) => other.attitude >= 1))
      if (!who) return play.system('Ask whom? Name someone who is here.')
      return recruit(play, actorId, who.id)
    }
    case 'dismiss': {
      const companion = intent.target && isCompanion(state, intent.target) ? state.actors[intent.target] : undefined
      if (!companion) return play.system('Send whom home? Name someone in your party.')
      play.speech(companion.name, DISMISS_LINE)
      play.update((draft) => leaveParty(draft, companion.id, false))
      return
    }
    case 'accept':
    case 'decline': {
      const offer = (person && offerOf(state, person.id)) || Object.values(state.offers).find((entry) => entry.status === 'offered' && state.actors[entry.giverId]?.locationId === state.currentLocationId)
      if (!offer || offer.status !== 'offered') return play.system('Nobody here has offered you anything to accept.')
      return intent.verb === 'accept' ? acceptOffer(play, offer) : declineOffer(play, offer)
    }
    case 'attend':
      return attend(play, actorId)
    case 'arrange':
      return arrange(play, actorId, person?.id ?? intent.target, intent.item)
    case 'accuse': {
      if (!person) return play.system('Accuse whom? They need to be here.')
      return accuse(play, person.id)
    }
    case 'work': {
      if (!(person && offerOf(state, person.id)?.status === 'accepted') && (await workShift(play, actorId))) return
      const offer = (person && offerOf(state, person.id)) || Object.values(state.offers).find((entry) => entry.status === 'accepted' && entry.placeId === state.currentLocationId)
      if (!offer || offer.status !== 'accepted') return play.system('You have no job to do here.')
      if (state.currentLocationId !== offer.placeId) return play.system(`That job is at ${state.locations[offer.placeId].name}.`)
      if (!offerReady(state, offer)) return play.system(`Not yet: it happens ${offer.when === 'night' ? 'after dark' : 'during the day'}.`)
      return doOffer(play, actorId, offer)
    }
    case 'examine': {
      flavour()
      if (person) play.narrate(person.known === false ? `${DisplayName(person)}. ${person.description}` : `${person.name}, ${person.role}. ${person.description}`)
      else if (thing) play.narrate(thing.description || NOTHING_TO_SEE)
      else if (intent.target && state.locations[intent.target]) {
        const place = state.locations[intent.target]
        play.narrate(place.visited ? `${place.name}: ${place.description}` : `${place.name}, in ${place.district}. You haven't been there yet.`)
      } else {
        arrive(play, true)
      }
      if (thing) play.setFlag(`seen_${thing.id}`)
      return
    }
    case 'search': {
      flavour()
      const detail = thing?.description ?? person?.description ?? here.description
      const result = await play.check(spec(actorId, 'perception', intent.difficulty ?? 'moderate', `Search ${thing?.name ?? person?.name ?? here.name}`))
      play.narrate(actionLine(play, 'search', outcomeOf(result), { ...values, detail: `${detail} Nothing else is hidden there.` }))
      return
    }
    case 'wait': {
      const text = `${intent.item ?? ''} ${intent.summary ?? ''}`.toLowerCase()
      const slot = SLOTS.find((entry) => text.includes(entry)) ?? (/dark|late|tonight/.test(text) ? 'night' : /day|dawn|tomorrow/.test(text) ? 'morning' : null)
      const planned = /next|appointment|job|shift|commitment/.test(text)
        ? state.agenda.filter((entry) => entry.status === 'planned' && minutesUntil(state, entry) > 0).sort((x, y) => minutesUntil(state, x) - minutesUntil(state, y))[0]
        : undefined
      const target = planned ? { day: planned.day, slot: planned.slot } : slot ? nextSlot(state, slot) : null
      if (target) {
        const minutes = minutesUntil(state, target)
        if (minutes <= 0) return play.system(`It is already ${target.slot}.`)
        play.tool('advance_time', { minutes: Math.min(720, minutes) })
        if (minutes > 720) play.tool('advance_time', { minutes: Math.min(720, minutes - 720) })
        play.narrate(target.slot === 'morning' ? 'You find somewhere to sit out the night. Morning comes grey and slow.' : `You kill time until ${target.slot === 'night' ? 'the streetlights come on' : `the ${target.slot}`}.`)
        return
      }
      play.tool('advance_time', { minutes: 15 })
      play.narrate(actionLine(play, 'wait', 'auto', values))
      return
    }
    case 'rest': {
      const long = /long|sleep|night/i.test(`${intent.item ?? ''} ${intent.summary ?? ''}`)
      const rested = play.tool('rest', { kind: long ? 'long' : 'short' })
      play.narrate(rested.ok ? (long ? 'You sleep, badly at first and then deeply.' : 'You sit for a while and let your heart rate come down.') : rested.message)
      return
    }
    case 'give': {
      const item = inventoryItem(state, intent.item)
      if (!person) return play.system('Give it to whom? Name someone who is here.')
      if (!item) return play.system(`You don't have ${intent.item ? `"${intent.item}"` : 'that'}.`)
      play.tool('take_item', { item: item.id, quantity: 1 })
      play.narrate(actionLine(play, 'give', 'auto', { ...values, item: item.name.toLowerCase() }))
      play.note('kindness')
      if (person.attitude < 2) play.tool('set_attitude', { actor: person.id, change: 'better', reason: 'A gift' })
      return
    }
    case 'take': {
      if (person) return steal(play, actorId, intent, person)
      if (!thing) return play.system('Take what? Name something that is here.')
      flavour()
      const watchers = presentActors(state).filter((other) => other.attitude < 2)
      if (watchers.length) {
        const result = await play.check(spec(actorId, 'sleight_of_hand', intent.difficulty ?? 'moderate', `Take the ${thing.name.toLowerCase()} unnoticed`))
        if (!result.success) {
          play.narrate(actionLine(play, 'take', outcomeOf(result), values))
          play.tool('set_attitude', { actor: watchers[0].id, change: 'worse', reason: 'Caught taking things' })
          return
        }
        play.narrate(actionLine(play, 'take', 'success', values))
        play.note('theft')
      } else {
        play.narrate(actionLine(play, 'take', 'auto', values))
      }
      play.tool('give_item', { name: thing.name, description: thing.description, quantity: 1 })
      play.update((draft) => {
        const location = draft.locations[draft.currentLocationId]
        location.objects = location.objects.filter((object) => object.id !== thing.id)
      })
      return
    }
    case 'steal': {
      if (!person && thing && sellersHere(state).standId === thing.id) return stealFromStand(play, actorId, thing.name)
      if (!person) return play.system('Steal from whom? Name someone who is here.')
      return steal(play, actorId, intent, person)
    }
    case 'attack':
      if (!person) return play.system(thing ? `Attacking the ${thing.name.toLowerCase()} won't help. Try using or breaking it instead.` : 'Attack whom? Name someone who is here.')
      intent.flavour && play.narrate(intent.flavour)
      if (!play.state.combat) {
        if (person.faction) factionShift(play, person.faction, -1, `you attacked ${refName(person)}`)
        play.note('violence')
        startFight(play, [person.id], actorId)
      }
      else if (!play.state.combat.enemies.includes(person.id)) {
        play.update((draft) => {
          draft.combat!.enemies.push(person.id)
          if (!draft.combat!.order.includes(person.id)) draft.combat!.order.push(person.id)
        })
      }
      return playerAction(play, { type: 'attack', target: person.id })
    case 'shove':
    case 'grapple': {
      if (!person) return play.system(`${intent.verb === 'shove' ? 'Shove' : 'Grab'} whom? Name someone who is here.`)
      flavour()
      const target = 10 + person.attributes.brawn + (person.trained.includes('athletics') ? 2 : 0)
      const result = await play.check(spec(actorId, 'athletics', intent.difficulty ?? ladderFor(target), `${intent.verb === 'shove' ? 'Shove' : 'Grab hold of'} ${refName(person)}`, person.id))
      play.narrate(actionLine(play, intent.verb, outcomeOf(result), values))
      if (result.success) play.tool('set_condition', { actor: person.id, condition: intent.verb === 'shove' ? 'prone' : 'grappled', change: 'add' })
      if (person.attitude > -2) play.tool('set_attitude', { actor: person.id, change: 'worse', reason: 'Manhandled' })
      return
    }
    case 'sneak':
    case 'hide': {
      flavour()
      const result = await play.check(spec(actorId, 'stealth', intent.difficulty ?? 'moderate', intent.verb === 'hide' ? 'Stay out of sight' : 'Move unseen'))
      play.narrate(actionLine(play, intent.verb, outcomeOf(result), values))
      return
    }
    case 'use':
    case 'improvise': {
      flavour()
      const item = inventoryItem(state, intent.item)
      if (intent.verb === 'use' && intent.item && !item && !thing) return play.system(`You don't have ${intent.item}.`)
      if (item && /first.?aid|bandage|medkit/i.test(item.name)) {
        play.tool('take_item', { item: item.id, quantity: 1 })
        play.update((draft) => {
          const target = draft.actors[actorId]
          target.hp = Math.min(target.maxHp, target.hp + 6)
          target.conditions = target.conditions.filter((condition) => condition !== 'downed' && condition !== 'bleeding')
        })
        play.narrate('You clean the cuts and tape them shut. It stings, then it helps. (+6 health)')
        return
      }
      if (!intent.skill) {
        if (!intent.flavour) play.narrate(actionLine(play, 'use', 'auto', { ...values, thing: (item?.name ?? thing?.name ?? 'it').toLowerCase() }))
        return
      }
      const result = await play.check(spec(actorId, intent.skill, intent.difficulty ?? 'moderate', intent.summary || 'Pull it off', person?.id ?? null))
      play.narrate(actionLine(play, 'improvise', outcomeOf(result), values))
      if (person && result.success && intent.impact && intent.impact !== 'none') {
        harm(play, person, result.grade === 'critical_success' && intent.impact !== 'major' ? (intent.impact === 'minor' ? 'solid' : 'major') : intent.impact)
        afterViolence(play, person)
        const hurt = play.state.actors[person.id]
        if (!play.state.combat && hurt.hp > 0 && hurt.locationId === play.state.currentLocationId) {
          startFight(play, [person.id], actorId)
          play.update((draft) => {
            if (draft.combat) draft.combat.acted = true
          })
        }
      }
      return
    }
  }
}

function harm(play: Play, person: Actor, impact: 'minor' | 'solid' | 'major'): void {
  play.tool('apply_effect', { actor: person.id, effect: 'damage', impact, reason: 'Hit' })
}

/** The person hit turns hostile; hurt badly, they run; everyone watching remembers. */
function afterViolence(play: Play, target: Actor): void {
  const person = play.state.actors[target.id]
  if (person.attitude > -2) play.tool('set_attitude', { actor: person.id, change: 'much_worse', reason: 'Attacked' })
  if (person.hp === 0) {
    play.narrate(play.line(ATTACK_AFTERMATH.downed, { target: DisplayName(person) }))
  } else if (person.hp <= person.maxHp / 2) {
    play.narrate(play.line(ATTACK_AFTERMATH.flees, { target: DisplayName(person) }))
    play.tool('set_actor_location', { actor: person.id, location: 'away' })
    play.tool('record_fact', { subject: person.name, fact: `${person.name} ran from a fight with ${play.state.actors[play.state.playerId].name} at ${play.state.locations[play.state.currentLocationId].name}.` })
  }
  const fightFlag = `fight_${play.state.currentLocationId}`
  if (!play.flag(fightFlag)) {
    play.setFlag(fightFlag)
    const witnesses = presentActors(play.state).filter((other) => other.id !== person.id && other.attitude > -2)
    if (witnesses.length) {
      play.narrate(play.line(ATTACK_AFTERMATH.witnesses, {}))
      for (const witness of witnesses) play.tool('set_attitude', { actor: witness.id, change: 'worse', reason: 'Saw the fight' })
    }
  }
}

async function steal(play: Play, actorId: string, intent: ActionIntent, person: Actor): Promise<void> {
  intent.flavour && play.narrate(intent.flavour)
  const what = intent.item || (person.known === false ? 'a wallet' : `${firstName(person)}'s wallet`)
  const target = 10 + person.attributes.insight + (person.trained.includes('perception') ? 2 : 0)
  const result = await play.check(spec(actorId, 'sleight_of_hand', intent.difficulty ?? ladderFor(target + 2), `Lift ${what} from ${refName(person)}`, person.id))
  const values = { actor: play.state.actors[actorId].name, target: refName(person), item: what }
  play.narrate(actionLine(play, 'steal', outcomeOf(result), values))
  play.note('theft')
  if (result.success) {
    if (/wallet/i.test(what)) {
      play.tool('change_money', { direction: 'gain', amount: 20 + ((play.state.nextLogId * 37) % 60), reason: 'Lifted a wallet' })
    } else {
      play.tool('give_item', { name: what, description: `Taken from ${person.name}.`, quantity: 1 })
    }
  } else {
    play.tool('set_attitude', { actor: person.id, change: result.grade === 'critical_failure' ? 'much_worse' : 'worse', reason: 'Caught stealing' })
  }
}

/** Asks someone to join the party. */
export async function recruit(play: Play, actorId: string, personId: string): Promise<void> {
  const person = play.state.actors[personId]
  const blocker = recruitBlocker(play.state, person)
  if (blocker) {
    play.speech(DisplayName(person), REFUSE_LINES[blocker] ?? '"No."')
    return
  }
  const result = await play.check(spec(actorId, 'persuasion', person.attitude >= 2 ? 'easy' : 'moderate', `Ask ${refName(person)} to join you`, person.id))
  if (!result.success) {
    play.speech(DisplayName(person), '"Not now. Maybe another time."')
    return
  }
  play.speech(person.name, play.line(JOIN_LINES, {}))
  play.update((draft) => joinParty(draft, personId))
  jot(play, `${person.name} joined you.`)
  play.log({ kind: 'chips', chips: [{ tone: 'good', text: `${person.name} joins the party` }] })
}

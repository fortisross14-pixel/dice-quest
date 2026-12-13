// Playing the town's storylines: hearing about them, joining in, and how
// they end, whether or not the party took part.

import { formatWhen, isPast, now, sameSlot } from '../engine/calendar'
import { placeActor } from '../engine/map'
import { DisplayName, changeRel, relOf } from '../engine/people'
import { nextFloat } from '../engine/rng'
import { clues, isPrincipal, replaceStoryline, roleOf, tally, untoldBy } from '../engine/storylines'
import type { Actor, GameState, Storyline } from '../engine/types'
import type { Play } from './play'
import { spec } from './resolve'
import { askDifficulty } from './requests'
import { history, relShift } from './social'
import { giveXp, jot } from './world'

function first(actor: Actor): string {
  return actor.name.split(' ')[0]
}

function role(state: GameState, story: Storyline, name: string): Actor {
  return state.actors[story.roles[name]]
}

/** What someone says when they tell the party about a storyline. */
function mention(state: GameState, story: Storyline, personId: string): string {
  if (story.text) return isPrincipal(story, personId) ? story.text.inside : story.text.outside
  const part = roleOf(story, personId)
  const when = formatWhen(state, { day: story.day, slot: story.slot })
  switch (story.kind) {
    case 'wedding': {
      const a = role(state, story, 'partnerA')
      const b = role(state, story, 'partnerB')
      if (part === 'partnerA' || part === 'partnerB') {
        const other = part === 'partnerA' ? b : a
        return `"I'm getting married! ${first(other)} and me, ${when}, at the hall on the Neon Mile. Can you believe it?"`
      }
      return `"Haven't you heard? ${first(a)} and ${first(b)} are getting married, ${when}. Whole street's going. Well, whoever's invited."`
    }
    case 'election': {
      const a = role(state, story, 'candidateA')
      const b = role(state, story, 'candidateB')
      const lean = story.progress[`v_${personId}`] ?? 0
      const mine = lean > 0 ? `I'm voting ${first(a)}.` : lean < 0 ? `I'm voting ${first(b)}.` : 'I haven\'t decided.'
      if (part === 'candidateA' || part === 'candidateB') return `"I'm running for council. The vote's ${when}. I could use every friend I can get."`
      return `"There's a council election ${when}: ${first(a)} against ${first(b)}. ${mine}"`
    }
    case 'crime': {
      const victim = role(state, story, 'victim')
      if (part === 'victim') return '"Somebody jumped me two nights ago. Took everything I had on me. The police wrote it down and that\'s the last I heard."'
      if (part === 'detective') return `"${victim.name} got beaten and robbed. Nobody talks to me. Maybe they'd talk to you."`
      return `"You heard about ${first(victim)}? Beaten and robbed, two nights ago. People think they know who did it. Nobody's saying."`
    }
    case 'feud': {
      const a = role(state, story, 'rivalA')
      const b = role(state, story, 'rivalB')
      if (part === 'rivalA' || part === 'rivalB') {
        const other = part === 'rivalA' ? b : a
        return `"${first(other)}? If I see that face again I won't be responsible. ${when}, if it comes to it."`
      }
      return `"${first(a)} and ${first(b)} are going to kill each other. Everyone says ${when}, outside the Stopped Clock. Somebody should talk them down."`
    }
    case 'missing': {
      const lost = role(state, story, 'missing')
      if (part === 'relative') return `"${lost.name} has been gone three days. No calls, nothing. Please, if you hear anything. Anything."`
      return `"You heard ${first(lost)}'s gone missing? Three days now. The police won't even look."`
    }
    case 'eviction': {
      const tenant = role(state, story, 'tenant')
      if (part === 'tenant') return `"They're throwing me out ${when}. I need $${story.progress.target} or I'm on the street."`
      return `"${first(tenant)}'s getting evicted ${when}. New landlord. Same story all over Ropewalk."`
    }
    case 'festival':
      return `"There's a street party on the Neon Mile ${when}. Everyone'll be there. You should come."`
    case 'business': {
      const owner = role(state, story, 'owner')
      if (part === 'owner') return `"I'm opening a second place, before the rents go up. I need partners. Money in by ${when}, and you get a share."`
      return `"${first(owner)}'s looking for people to put money into a new place. Brave, in this town."`
    }
  }
}

/** Someone tells the party about something going on. Returns true if they did. */
export function tellNews(play: Play, personId: string, asked: boolean): boolean {
  const person = play.state.actors[personId]
  // Unasked, only the people it is about bring it up: the couple, the candidate,
  // the one who lost something. A guest doesn't tell a stranger about a wedding.
  const toldToday = play.state.flags[`news_${personId}`] === play.state.clock.day
  const untold = untoldBy(play.state, personId).filter((story) => asked || (!toldToday && isPrincipal(story, personId)))
  // Strangers keep their business to themselves unless they're chatty.
  const open = relOf(person).personal >= 40 || person.persona?.profile?.traits.includes('gossip') || person.persona?.profile?.social === 'open' || !asked
  if (!untold.length || !open) {
    if (asked) {
      const known = Object.values(play.state.storylines).find((story) => story.known && story.status === 'active' && story.knownBy.includes(personId))
      play.speech(DisplayName(person), known ? `"Everyone's talking about ${known.title.toLowerCase()}. That's about it."` : open ? '"Quiet, as far as I know."' : '"Nothing I\'d tell a stranger."')
    }
    return false
  }
  const story = untold.find((entry) => roleOf(entry, personId)) ?? untold[0]
  play.speech(DisplayName(person), mention(play.state, story, personId))
  play.update((draft) => {
    draft.flags[`news_${personId}`] = draft.clock.day
    const draftStory = draft.storylines[story.id]
    draftStory.known = true
    draftStory.notes.push({ day: draft.clock.day, text: `Heard about it from ${person.name}.` })
  })
  play.log({ kind: 'chips', chips: [{ tone: 'neutral', text: `New storyline: ${story.title}` }] })
  jot(play, `${person.name} told you about ${story.title.toLowerCase()}.`)
  return true
}

function note(play: Play, storyId: string, text: string): void {
  play.update((draft) => {
    draft.storylines[storyId].notes.push({ day: draft.clock.day, text })
  })
}

function activeStory(state: GameState, kind: Storyline['kind'], roleName?: string, personId?: string): Storyline | undefined {
  return Object.values(state.storylines).find((story) => story.kind === kind && story.status === 'active' && story.known &&
    (!roleName || !personId || (roleName === '*' ? Object.values(story.roles).includes(personId) : story.roles[roleName] === personId)))
}

// --- The wedding -------------------------------------------------------------------

export async function askInvite(play: Play, actorId: string, personId: string): Promise<void> {
  const story = activeStory(play.state, 'wedding')
  if (!story) return play.system('There is no wedding you know of.')
  if (story.progress.invited) return play.system('You are already invited.')
  const person = play.state.actors[personId]
  const principal = story.roles.partnerA === personId || story.roles.partnerB === personId
  const rel = relOf(person).personal
  if (!principal && rel < 60) return play.speech(DisplayName(person), '"It\'s not my wedding to invite people to. Ask the happy couple."')
  if (principal && rel < 45) return play.speech(DisplayName(person), '"We barely know you. Sorry. It\'s a small thing, really."')
  const result = await play.check(spec(actorId, 'persuasion', rel >= 70 ? 'easy' : 'moderate', 'Get yourself invited', personId))
  if (!result.success) return play.speech(DisplayName(person), '"I\'ll see. No promises."')
  play.speech(DisplayName(person), principal ? '"Of course you should come!"' : '"You can come as my plus-one. Wear something decent."')
  play.update((draft) => {
    draft.storylines[story.id].progress.invited = 1
    draft.agenda.push({ id: `c_${story.id}`, day: story.day, slot: story.slot, title: story.title, placeId: story.placeId, kind: 'event', refId: story.id, status: 'planned' })
  })
  note(play, story.id, `${person.name} got you an invitation.`)
  history(play, personId, `Got you invited to ${story.title.toLowerCase()}.`)
}

export async function attend(play: Play, actorId: string): Promise<void> {
  const missing = Object.values(play.state.storylines).find((entry) => entry.kind === 'missing' && entry.known && entry.status === 'active' && entry.progress.located && entry.placeId === play.state.currentLocationId)
  if (missing) return findMissing(play, missing)
  const story = Object.values(play.state.storylines).find((entry) => entry.known && entry.status === 'active' && entry.placeId === play.state.currentLocationId && sameSlot(now(play.state), entry))
  if (!story) return play.system('Nothing is happening here right now.')
  if (story.kind === 'wedding') {
    if (!story.progress.invited) {
      const result = await play.check(spec(actorId, 'deception', 'hard', 'Talk your way past the door'))
      if (!result.success) return play.narrate('A cousin with a guest list looks you up and down. "You\'re not on it." The door closes politely in your face.')
    }
    if (story.progress.calledOff) return play.narrate('Half-decorated and empty. Somebody has taken down the banner.')
    play.narrate(story.text?.attend ?? 'Paper lanterns, a borrowed sound system and more food than anyone can eat. You dance badly with three people and eat well. (+3 health)')
    play.update((draft) => {
      draft.storylines[story.id].progress.attended = 1
      const me = draft.actors[actorId]
      me.hp = Math.min(me.maxHp, me.hp + 3)
      for (const id of [...draft.storylines[story.id].knownBy]) {
        const guest = draft.actors[id]
        if (guest?.locationId === draft.currentLocationId) changeRel(guest, 'personal', 5)
      }
    })
    note(play, story.id, 'You went.')
    return
  }
  if (story.kind === 'festival') {
    play.narrate(story.text?.attend ?? 'Strings of lights, food smoke and a brass band that knows four songs. You end up talking to half the street. (+2 health)')
    play.update((draft) => {
      draft.storylines[story.id].progress.attended = 1
      const me = draft.actors[actorId]
      me.hp = Math.min(me.maxHp, me.hp + 2)
      for (const guest of Object.values(draft.actors)) {
        if (guest.kind === 'npc' && guest.locationId === draft.currentLocationId) {
          changeRel(guest, 'personal', 4)
          guest.met = true
        }
      }
    })
    note(play, story.id, 'You went.')
    return
  }
  if (story.kind === 'election') {
    play.narrate('Folding tables, a ballot box and a queue around the square. You can\'t vote, you\'re too new, but you can watch.')
    note(play, story.id, 'You were there on election day.')
  }
}

// --- The election ------------------------------------------------------------------

export function joinCampaign(play: Play, candidateId: string): void {
  const story = activeStory(play.state, 'election')
  if (!story) return play.system('There is no election you know of.')
  const side = story.roles.candidateA === candidateId ? 1 : story.roles.candidateB === candidateId ? -1 : 0
  if (!side) return play.system('They are not running.')
  const candidate = play.state.actors[candidateId]
  play.update((draft) => {
    draft.storylines[story.id].progress.side = side
  })
  play.speech(DisplayName(candidate), story.sides
    ? `"Good. Talk to people. Every vote for '${story.sides[side > 0 ? 0 : 1]}' counts, and I'll stand you fifteen dollars for each one you bring."`
    : '"Wonderful. Talk to people. Every vote counts, and every one you bring me, I\'ll pay you for. Fifteen dollars a head."')
  note(play, story.id, `You joined ${candidate.name}'s campaign.`)
  history(play, candidateId, 'You joined the campaign.')
  relShift(play, candidateId, 'business', 10)
}

export async function canvass(play: Play, actorId: string, voterId: string): Promise<void> {
  const story = activeStory(play.state, 'election')
  if (!story) return play.system('There is no election you know of.')
  const side = story.progress.side ?? 0
  if (!side) return play.system('Join a campaign first: talk to one of the candidates.')
  const voter = play.state.actors[voterId]
  const key = `v_${voterId}`
  if (!(key in story.progress)) return play.system(`${DisplayName(voter)} can't vote in this one.`)
  if (story.progress[key] === side) return play.speech(DisplayName(voter), '"I\'m already with you, don\'t worry."')
  const personal = relOf(voter).personal
  const result = await play.check(spec(actorId, 'persuasion', personal >= 60 ? 'easy' : personal >= 40 ? 'moderate' : 'hard', 'Win their vote', voterId))
  if (!result.success) {
    play.speech(DisplayName(voter), '"I\'ll make up my own mind, thanks."')
    return
  }
  const candidate = role(play.state, story, side > 0 ? 'candidateA' : 'candidateB')
  play.speech(DisplayName(voter), story.sides ? `"Fine. I'll vote '${story.sides[side > 0 ? 0 : 1]}'."` : `"Fine. ${first(candidate)} it is."`)
  play.update((draft) => {
    draft.storylines[story.id].progress[key] = side
  })
  play.tool('change_money', { direction: 'gain', amount: 15, reason: 'A vote won' })
  relShift(play, candidate.id, 'business', 3, true)
}

// --- The crime ---------------------------------------------------------------------

export async function investigate(play: Play, actorId: string, witnessId: string): Promise<void> {
  const story = Object.values(play.state.storylines).find((entry) => (entry.kind === 'crime' || entry.kind === 'missing') && entry.known && entry.status === 'active' && Object.values(entry.roles).includes(witnessId))
    ?? activeStory(play.state, 'crime') ?? activeStory(play.state, 'missing')
  if (!story) return play.system('There is nothing you are looking into.')
  if (story.kind === 'missing') return lookForMissing(play, actorId, witnessId, story)
  const witnessRole = roleOf(story, witnessId)
  const witness = play.state.actors[witnessId]
  if (!witnessRole?.startsWith('witness') && witnessRole !== 'victim') {
    return play.speech(DisplayName(witness), '"I didn\'t see anything. I wasn\'t there."')
  }
  if (story.progress[`clue_${witnessId}`]) return play.speech(DisplayName(witness), '"I\'ve told you what I know."')
  // People don't talk to newcomers about crimes, unless they like you or the police are with you.
  const police = play.state.party.memberIds.some((id) => play.state.actors[id].persona?.standing === 'official')
  const personal = relOf(witness).personal
  const difficulty = police ? 'easy' : personal >= 55 ? 'moderate' : personal >= 40 ? 'hard' : 'very_hard'
  const result = await play.check(spec(actorId, police ? 'intimidation' : 'empathy', difficulty, `Get ${first(witness)} to talk`, witnessId))
  if (!result.success) {
    play.speech(DisplayName(witness), '"Why do you care? You only just got here."')
    return
  }
  const culprit = role(play.state, story, 'culprit')
  const clue = `"I saw ${culprit.look ?? 'someone'} near there that night. ${culprit.persona?.profile?.traits.includes('violent') ? 'Big, angry, not the type you argue with.' : 'Acting like they owned the street.'}"`
  play.speech(DisplayName(witness), clue)
  play.update((draft) => {
    draft.storylines[story.id].progress[`clue_${witnessId}`] = 1
  })
  note(play, story.id, `${witness.name}: ${clue}`)
  play.log({ kind: 'chips', chips: [{ tone: 'good', text: `Clue ${clues(play.state.storylines[story.id])} found` }] })
}

export function accuse(play: Play, suspectId: string): void {
  const story = activeStory(play.state, 'crime')
  if (!story) return play.system('There is no crime you know of.')
  if (clues(story) < 2) return play.system('You need at least two witnesses talking before anyone will listen.')
  const suspect = play.state.actors[suspectId]
  if (story.roles.culprit !== suspectId) {
    play.narrate(`You name ${suspect.name}. ${suspect.name} has three people swearing they were somewhere else that night. It does not go well for you.`)
    relShift(play, suspectId, 'personal', -30)
    note(play, story.id, `You accused ${suspect.name}. Wrong.`)
    return
  }
  play.narrate(`You lay it out: who saw what, and when. By evening ${suspect.name} is in a cell, and the street knows who put them there.`)
  play.update((draft) => {
    const draftStory = draft.storylines[story.id]
    draftStory.status = 'over'
    draftStory.outcome = `Solved: ${suspect.name} was arrested, thanks to you.`
    const arrested = draft.actors[suspectId]
    arrested.locationId = null
    arrested.pos = null
    draft.flags[`gone_${suspectId}`] = draft.clock.day + 6
    changeRel(arrested, 'personal', -60)
    const victim = draft.actors[story.roles.victim]
    changeRel(victim, 'personal', 25)
    if (story.roles.detective) changeRel(draft.actors[story.roles.detective], 'business', 25)
  })
  play.tool('change_money', { direction: 'gain', amount: 150, reason: 'A reward' })
  note(play, story.id, `You solved it: ${suspect.name}.`)
  jot(play, `You solved ${story.title.toLowerCase().replace(/\?$/, '')}: it was ${suspect.name}.`)
  giveXp(play, 5)
  play.update((draft) => {
    replaceStoryline(draft, draft.storylines[story.id])
  })
}

// --- The venture -------------------------------------------------------------------

export function invest(play: Play, ownerId: string, amountText?: string): void {
  const story = activeStory(play.state, 'business', 'owner', ownerId)
  if (!story) return play.system('They are not looking for money that you know of.')
  const amount = Math.max(20, Math.min(play.state.party.money, Number(String(amountText ?? '').replace(/[^0-9]/g, '')) || 100))
  if (play.state.party.money < 20) return play.system('You don\'t have enough to put in.')
  play.tool('change_money', { direction: 'lose', amount, reason: 'An investment' })
  play.update((draft) => {
    draft.storylines[story.id].progress.invested = (draft.storylines[story.id].progress.invested ?? 0) + amount
  })
  relShift(play, ownerId, 'business', 20)
  play.speech(DisplayName(play.state.actors[ownerId]), '"You won\'t regret it. Probably."')
  note(play, story.id, `You put in $${amount}.`)
  history(play, ownerId, `You invested $${amount} in the new place.`)
}

// --- Keeping things moving ---------------------------------------------------------

/** During a storyline's slot, its people gather at its place. */
export function gather(play: Play): void {
  const current = now(play.state)
  play.update((draft) => {
    for (const story of Object.values(draft.storylines)) {
      if (story.status !== 'active' || !sameSlot(current, story)) continue
      if (story.kind === 'missing' || story.kind === 'eviction') continue
      const people = story.kind === 'wedding' ? [...new Set([...Object.values(story.roles), ...story.knownBy])]
        : story.kind === 'festival' ? [...new Set([...Object.values(story.roles), ...story.knownBy.slice(0, 8)])]
          : Object.values(story.roles)
      for (const id of people) {
        const actor = draft.actors[id]
        if (actor && actor.kind === 'npc' && actor.hp > 0 && !draft.flags[`gone_${id}`] && actor.locationId !== story.placeId) placeActor(draft, actor, story.placeId)
      }
    }
  })
}

/** Storylines whose time has passed come to an end, and new ones begin. */
export function resolveStorylines(play: Play): void {
  for (const story of Object.values(play.state.storylines)) {
    if (story.status !== 'active' || !isPast(play.state, story)) continue
    let outcome = ''
    let reward = 0
    play.update((draft) => {
      const live = draft.storylines[story.id]
      const actors = draft.actors
      if (live.kind === 'wedding') {
        const a = actors[live.roles.partnerA]
        const b = actors[live.roles.partnerB]
        if (live.progress.calledOff) outcome = live.text?.bad ?? `The wedding of ${a.name} and ${b.name} was called off. Everyone has a theory about why.`
        else {
          outcome = live.text?.good ?? `${a.name} and ${b.name} are married.`
          if (live.progress.attended) for (const actor of [a, b]) changeRel(actor, 'personal', 10)
        }
      } else if (live.kind === 'election') {
        const { a, b } = tally(draft, live)
        const winner = a >= b ? actors[live.roles.candidateA] : actors[live.roles.candidateB]
        outcome = live.text ? `${a >= b ? live.text.good : live.text.bad} (${Math.max(a, b)} votes to ${Math.min(a, b)}.)` : `${winner.name} won the council election, ${Math.max(a, b)} votes to ${Math.min(a, b)}.`
        const side = live.progress.side ?? 0
        if (side && (side > 0) === (a >= b)) {
          changeRel(winner, 'business', 30)
          changeRel(winner, 'personal', 15)
          reward = 200
          outcome += ' You backed the winner.'
        } else if (side) outcome += ' You backed the loser.'
      } else if (live.kind === 'crime') {
        outcome = live.text?.bad ?? `The attack on ${actors[live.roles.victim].name} went unsolved. The police have closed the file.`
      } else if (live.kind === 'feud') {
        const a = actors[live.roles.rivalA]
        const b = actors[live.roles.rivalB]
        if (live.progress[`calm_${a.id}`] && live.progress[`calm_${b.id}`]) {
          outcome = live.text?.good ?? `${a.name} and ${b.name} shook hands outside the Stopped Clock. Nobody quite believes it.`
          for (const actor of [a, b]) changeRel(actor, 'personal', 10)
        } else {
          outcome = live.text?.bad ?? `${a.name} and ${b.name} came to blows outside the Stopped Clock. ${b.name} ended up in hospital.`
          b.hp = Math.max(1, Math.floor(b.maxHp / 3))
        }
      } else if (live.kind === 'missing') {
        const lost = live.roles.missing ? actors[live.roles.missing] : undefined
        outcome = live.text?.bad ?? `${lost?.name ?? 'They'} turned up on their own, thin and silent, and won't say where they were.`
        if (lost) delete draft.flags[`gone_${lost.id}`]
      } else if (live.kind === 'eviction') {
        const tenant = actors[live.roles.tenant]
        if ((live.progress.invested ?? 0) >= (live.progress.target ?? 0)) {
          outcome = live.text?.good ?? `${tenant.name} paid the landlord and kept their home.`
          if (live.progress.invested) changeRel(tenant, 'personal', 25)
        } else {
          outcome = live.text?.bad ?? `${tenant.name} was evicted. They are sleeping at the Breakwater Motel for now.`
          if (tenant.persona && live.template !== 'hospital_bills') tenant.persona.home = 'loc_gate_nine'
        }
      } else if (live.kind === 'festival') {
        outcome = live.text?.good ?? 'The Lantern Row street party went on until three in the morning.'
      } else {
        const invested = live.progress.invested ?? 0
        const owner = actors[live.roles.owner]
        const success = nextFloat(draft.rng) < (live.odds ?? 0.6)
        const bet = live.odds !== undefined
        outcome = success ? live.text?.good ?? `${owner.name}'s new place opened, and it is busy.` : live.text?.bad ?? `${owner.name}'s new place never opened. The money is gone.`
        if (bet && !invested) outcome = `${live.title} came and went.`
        if (invested) {
          reward = success ? invested * 2 : 0
          outcome += success ? ` You collect $${invested * 2}.` : bet ? ` Your $${invested} is gone.` : ' So is your share.'
          changeRel(owner, 'business', success ? 15 : -10)
        }
      }
      live.status = 'over'
      live.outcome = outcome
      live.notes.push({ day: draft.clock.day, text: outcome })
    })
    if (reward) play.tool('change_money', { direction: 'gain', amount: reward, reason: story.title })
    if (story.known) {
      play.narrate(`News: ${outcome}`)
      jot(play, outcome)
    }
    play.update((draft) => {
      for (const entry of draft.agenda) if (entry.refId === story.id && entry.status === 'planned') entry.status = 'done'
      replaceStoryline(draft, draft.storylines[story.id])
    })
  }
}

/** A kiss with half of an engaged couple puts their wedding in doubt. */
export function weddingScandal(play: Play, personId: string): void {
  const story = Object.values(play.state.storylines).find((entry) => entry.kind === 'wedding' && entry.status === 'active' && (entry.roles.partnerA === personId || entry.roles.partnerB === personId))
  if (!story) return
  const other = story.roles.partnerA === personId ? story.roles.partnerB : story.roles.partnerA
  play.update((draft) => {
    draft.storylines[story.id].progress.calledOff = 1
    changeRel(draft.actors[other], 'personal', -50)
    changeRel(draft.actors[other], 'romantic', -100)
  })
  play.narrate(`Somebody saw. By tonight, ${play.state.actors[other].name} will know too.`)
  if (story.known) note(play, story.id, `You kissed ${play.state.actors[personId].name}. The wedding is in trouble.`)
}

// --- The feud, the missing, the eviction ------------------------------------------

export async function mediate(play: Play, actorId: string, personId: string): Promise<void> {
  const story = Object.values(play.state.storylines).find((entry) => entry.kind === 'feud' && entry.known && entry.status === 'active' && (entry.roles.rivalA === personId || entry.roles.rivalB === personId))
  const person = play.state.actors[personId]
  if (!story) return play.speech(DisplayName(person), '"I don\'t have a quarrel with anyone."')
  if (story.progress[`calm_${personId}`]) return play.speech(DisplayName(person), '"I said I\'d leave it. I meant it."')
  const result = await play.check(spec(actorId, 'persuasion', askDifficulty(relOf(person).personal, 10), `Talk ${first(person)} down`, personId))
  if (!result.success) {
    play.speech(DisplayName(person), '"Stay out of it. This is between us."')
    return
  }
  play.speech(DisplayName(person), '"...Fine. If they keep their distance, so will I."')
  play.update((draft) => {
    draft.storylines[story.id].progress[`calm_${personId}`] = 1
  })
  note(play, story.id, `You talked ${person.name} down.`)
  relShift(play, personId, 'personal', 5, true)
}

export function donate(play: Play, personId: string, amountText?: string): void {
  const story = Object.values(play.state.storylines).find((entry) => entry.kind === 'eviction' && entry.known && entry.status === 'active' && entry.roles.tenant === personId)
  if (!story) return play.system('They are not raising money for anything you know of.')
  const amount = Math.max(10, Math.min(play.state.party.money, Number(String(amountText ?? '').replace(/[^0-9]/g, '')) || 50))
  if (play.state.party.money < 10) return play.system('You don\'t have anything to give.')
  play.tool('change_money', { direction: 'lose', amount, reason: 'Help with the rent' })
  play.update((draft) => {
    draft.storylines[story.id].progress.invested = (draft.storylines[story.id].progress.invested ?? 0) + amount
  })
  const total = (play.state.storylines[story.id].progress.invested ?? 0)
  const target = play.state.storylines[story.id].progress.target ?? 0
  play.speech(DisplayName(play.state.actors[personId]), total >= target ? '"That\'s enough. That\'s actually enough. I don\'t know what to say."' : '"Thank you. Really. Every bit helps."')
  relShift(play, personId, 'personal', 10)
  play.note('kindness')
  note(play, story.id, `You gave $${amount} (${Math.min(total, target)} of $${target} raised).`)
  history(play, personId, `You gave them $${amount} towards the rent.`)
}

async function lookForMissing(play: Play, actorId: string, witnessId: string, story: Storyline): Promise<void> {
  const witness = play.state.actors[witnessId]
  const part = roleOf(story, witnessId)
  if (!part?.startsWith('witness') && part !== 'relative') return play.speech(DisplayName(witness), '"No idea, sorry. Haven\'t seen them."')
  if (story.progress[`clue_${witnessId}`]) return play.speech(DisplayName(witness), '"That\'s all I know."')
  const result = await play.check(spec(actorId, 'empathy', askDifficulty(relOf(witness).personal, 0), `Ask ${first(witness)} what they know`, witnessId))
  if (!result.success) return play.speech(DisplayName(witness), '"I don\'t know anything. Why are you asking?"')
  const place = play.state.locations[story.placeId].name
  const lostName = story.thing ? story.thing : first(role(play.state, story, 'missing'))
  const count = Object.keys(story.progress).filter((key) => key.startsWith('clue_')).length + 1
  const clue = story.thing
    ? (count >= 2 ? `"I saw ${story.thing} near ${place} this morning, going through the bins."` : `"I think I saw ${story.thing} heading off that way two days ago. Didn't think much of it."`)
    : (count >= 2 ? `"I'm sure I saw ${lostName} near ${place}. Looking over their shoulder the whole time."` : `"${lostName} owed somebody money. Said they needed to lie low for a while."`)
  play.speech(DisplayName(witness), clue)
  play.update((draft) => {
    const live = draft.storylines[story.id]
    live.progress[`clue_${witnessId}`] = 1
    if (count >= 2) live.progress.located = 1
  })
  note(play, story.id, `${witness.name}: ${clue}`)
  if (count >= 2) play.log({ kind: 'chips', chips: [{ tone: 'good', text: `${story.thing ? 'The dog' : lostName} may be at ${place}` }] })
}

function findMissing(play: Play, story: Storyline): void {
  const relative = role(play.state, story, 'relative')
  if (story.thing) {
    play.narrate(`There, under a parked lorry, muddy and delighted with himself: ${story.thing}. You bring him back to ${relative.name}, who cries and then laughs and then cries again.`)
    play.update((draft) => {
      const live = draft.storylines[story.id]
      live.status = 'over'
      live.outcome = live.text?.good ?? 'You found him.'
      live.notes.push({ day: draft.clock.day, text: live.outcome })
      changeRel(draft.actors[relative.id], 'personal', 35)
    })
    jot(play, `You found ${relative.name}'s dog.`)
    giveXp(play, 3)
    play.update((draft) => {
      replaceStoryline(draft, draft.storylines[story.id])
    })
    return
  }
  const lost = role(play.state, story, 'missing')
  play.narrate(`Behind a stack of pallets, in a sleeping bag that has seen better days: ${lost.name}. Scared, hungry, and very glad to see a face that isn't looking for money.`)
  play.update((draft) => {
    const live = draft.storylines[story.id]
    live.status = 'over'
    live.outcome = `You found ${lost.name} and brought them home.`
    live.notes.push({ day: draft.clock.day, text: live.outcome })
    delete draft.flags[`gone_${lost.id}`]
    placeActor(draft, draft.actors[lost.id], draft.currentLocationId)
    draft.actors[lost.id].met = true
    changeRel(draft.actors[lost.id], 'personal', 30)
    changeRel(draft.actors[relative.id], 'personal', 30)
  })
  jot(play, `You found ${lost.name}.`)
  giveXp(play, 5)
  play.update((draft) => {
    replaceStoryline(draft, draft.storylines[story.id])
  })
}

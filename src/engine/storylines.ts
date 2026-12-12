// Things happening in town whether or not the party gets involved: a wedding,
// an election, a crime, a business deal. Each is cast from the town's people,
// comes to a head on a set day and slot, and is replaced by a new one after.
// The party only hears about them by talking to people.

import { slotStart, weekday } from './calendar'
import { nextFloat } from './rng'
import type { Actor, GameState, Storyline } from './types'

export const STORY_KINDS = ['wedding', 'election', 'crime', 'business'] as const
export type StoryKind = (typeof STORY_KINDS)[number]

function residents(state: GameState): Actor[] {
  return Object.values(state.actors).filter((actor) => actor.kind === 'npc' && actor.persona?.profile && !state.party.memberIds.includes(actor.id))
}

function pick<T>(state: GameState, list: T[]): T | undefined {
  return list.length ? list[Math.floor(nextFloat(state.rng) * list.length)] : undefined
}

function busy(state: GameState): Set<string> {
  const ids = new Set<string>()
  for (const story of Object.values(state.storylines)) {
    if (story.status === 'active') for (const id of Object.values(story.roles)) ids.add(id)
  }
  return ids
}

/** Two people could be a couple: each could be attracted to the other. */
export function attracted(a: Actor, b: Actor): boolean {
  const pa = a.persona?.profile
  const pb = b.persona?.profile
  if (!pa || !pb || pa.orientation === 'ace' || pb.orientation === 'ace') return false
  const into = (orientation: string, mine: string, theirs: string) =>
    orientation === 'bi' || (orientation === 'gay' ? mine === theirs : mine !== theirs) || mine === 'nonbinary' || theirs === 'nonbinary'
  return into(pa.orientation, pa.gender, pb.gender) && into(pb.orientation, pb.gender, pa.gender)
}

function first(actor: Actor): string {
  return actor.name.split(' ')[0]
}

function knowers(state: GameState, roles: string[], extra: number): string[] {
  const pool = residents(state).filter((actor) => !roles.includes(actor.id))
  const gossips = pool.filter((actor) => actor.persona?.profile?.traits.includes('gossip') || actor.persona?.standing === 'popular')
  const ids = new Set([...roles, ...gossips.map((actor) => actor.id)])
  for (let index = 0; index < extra; index++) {
    const someone = pick(state, pool)
    if (someone) ids.add(someone.id)
  }
  return [...ids]
}

/** Creates a storyline of a kind, cast from people not already busy in another. Pass a draft. */
export function createStoryline(state: GameState, kind: StoryKind): Storyline | null {
  const taken = busy(state)
  const free = residents(state).filter((actor) => !taken.has(actor.id) && actor.hp > 0)
  const today = state.clock.day
  const id = `story_${kind}_${Object.keys(state.storylines).length + 1}`
  const base = { id, kind, known: false, progress: {}, status: 'active' as const, notes: [] }

  if (kind === 'wedding') {
    const adults = free.filter((actor) => (actor.persona!.profile!.age >= 22) && actor.persona!.standing !== 'criminal' && !actor.persona!.partner)
    for (const a of adults) {
      const b = adults.find((other) => other.id !== a.id && attracted(a, other) && Math.abs(other.persona!.profile!.age - a.persona!.profile!.age) < 15)
      if (!b) continue
      const day = today + 8 + Math.floor(nextFloat(state.rng) * 5)
      return {
        ...base, title: `${first(a)} and ${first(b)}'s wedding`,
        summary: `${a.name} and ${b.name} are getting married on ${weekday(day)} (day ${day}), in the afternoon, at the Seventh Minute hall on the Neon Mile. Half of Ropewalk is invited.`,
        roles: { partnerA: a.id, partnerB: b.id }, day, slot: 'afternoon', placeId: 'loc_neon_mile',
        knownBy: knowers(state, [a.id, b.id], 3),
      }
    }
    return null
  }

  if (kind === 'election') {
    const byRole = (pattern: RegExp) => free.find((actor) => pattern.test(actor.role))
    const a = byRole(/councillor|mayor/) ?? free.find((actor) => actor.persona!.standing === 'official' || actor.persona!.standing === 'rich')
    const b = byRole(/organi[sz]er|youth/) ?? free.find((actor) => actor.id !== a?.id && actor.persona!.standing === 'popular')
    if (!a || !b) return null
    const day = today + 10 + Math.floor(nextFloat(state.rng) * 4)
    const progress: Record<string, number> = {}
    for (const voter of residents(state)) {
      if (voter.id === a.id || voter.id === b.id) continue
      const standing = voter.persona!.standing
      progress[`v_${voter.id}`] = standing === 'rich' || standing === 'official' ? 1 : standing === 'poor' || standing === 'worker' ? -1 : 0
    }
    return {
      ...base, progress, title: 'The Ropewalk council election',
      summary: `${a.name} (${a.role}) is defending the Ropewalk council seat against ${b.name} (${b.role}). The vote is on ${weekday(day)} (day ${day}) morning, on Clocktower Square.`,
      roles: { candidateA: a.id, candidateB: b.id }, day, slot: 'morning', placeId: 'loc_clocktower_square',
      knownBy: residents(state).map((actor) => actor.id),
    }
  }

  if (kind === 'crime') {
    const culprit = free.find((actor) => actor.persona!.standing === 'criminal' && actor.persona!.profile!.traits.includes('violent'))
      ?? free.find((actor) => actor.persona!.standing === 'criminal') ?? free.find((actor) => actor.persona!.profile!.traits.includes('treacherous'))
    const victim = pick(state, free.filter((actor) => actor.id !== culprit?.id && (actor.persona!.standing === 'worker' || actor.persona!.standing === 'poor' || actor.persona!.standing === 'drifter')))
    if (!culprit || !victim) return null
    const witnesses = free.filter((actor) => actor.id !== culprit.id && actor.id !== victim.id).sort(() => nextFloat(state.rng) - 0.5).slice(0, 3)
    const day = today + 6
    const roles: Record<string, string> = { victim: victim.id, culprit: culprit.id }
    witnesses.forEach((witness, index) => (roles[`witness${index + 1}`] = witness.id))
    const sergeant = residents(state).find((actor) => actor.persona!.standing === 'official' && /police|sergeant|detective/.test(actor.role))
    if (sergeant) roles.detective = sergeant.id
    return {
      ...base, title: `Who attacked ${first(victim)}?`,
      summary: `${victim.name} was beaten and robbed two nights ago on the way home. The police have no suspect, and nobody will talk to them. The case goes cold after ${weekday(day)} (day ${day}).`,
      roles, day, slot: 'evening', placeId: 'loc_clocktower_square',
      knownBy: knowers(state, [victim.id, ...witnesses.map((witness) => witness.id), ...(sergeant ? [sergeant.id] : [])], 1),
    }
  }

  const owner = free.find((actor) => actor.persona!.hiring) ?? free.find((actor) => actor.persona!.standing === 'worker' || actor.persona!.standing === 'popular')
  if (!owner) return null
  const day = today + 5
  return {
    ...base, title: `${first(owner)}'s new venture`,
    summary: `${owner.name} wants to open a second place before the glass towers push the rents up, and is looking for partners. Anyone who puts money in by ${weekday(day)} (day ${day}) afternoon gets a share of whatever it makes.`,
    roles: { owner: owner.id }, day, slot: 'afternoon', placeId: owner.persona!.home,
    knownBy: knowers(state, [owner.id], 2),
  }
}

/** The town's opening storylines. Pass a draft. */
export function seedStorylines(state: GameState): void {
  for (const kind of STORY_KINDS) {
    const story = createStoryline(state, kind)
    if (story) state.storylines[story.id] = story
  }
}

/** A new storyline to replace one that has ended, preferring a kind not already running. Pass a draft. */
export function replaceStoryline(state: GameState, ended: Storyline): Storyline | null {
  const running = new Set(Object.values(state.storylines).filter((story) => story.status === 'active').map((story) => story.kind))
  const kinds = [...STORY_KINDS].filter((kind) => !running.has(kind))
  const order = [...kinds.filter((kind) => kind !== ended.kind), ended.kind, ...STORY_KINDS]
  for (const kind of order) {
    const story = createStoryline(state, kind)
    if (story) {
      state.storylines[story.id] = story
      return story
    }
  }
  return null
}

export function storyDeadline(story: Storyline): number {
  return slotStart({ day: story.day, slot: story.slot })
}

/** Election tally: positive leans to candidate A. Undecided voters split by the turn of a coin. */
export function tally(state: GameState, story: Storyline): { a: number; b: number } {
  let a = 0
  let b = 0
  for (const [key, lean] of Object.entries(story.progress)) {
    if (!key.startsWith('v_')) continue
    if (lean > 0) a++
    else if (lean < 0) b++
    else if (nextFloat(state.rng) < 0.5) a++
    else b++
  }
  return { a, b }
}

export function clues(story: Storyline): number {
  return Object.keys(story.progress).filter((key) => key.startsWith('clue_') && story.progress[key] > 0).length
}

/** Storylines this person is part of or knows about, that the party has not heard of yet. */
export function untoldBy(state: GameState, personId: string): Storyline[] {
  return Object.values(state.storylines).filter((story) => story.status === 'active' && !story.known && story.knownBy.includes(personId))
}

export function roleOf(story: Storyline, personId: string): string | undefined {
  return Object.entries(story.roles).find(([, id]) => id === personId)?.[0]
}

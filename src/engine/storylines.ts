// Things happening in town whether or not the party gets involved: a wedding,
// an election, a crime, a business deal. Each is cast from the town's people,
// comes to a head on a set day and slot, and is replaced by a new one after.
// The party only hears about them by talking to people.

import { slotStart, weekday } from './calendar'
import { nextFloat } from './rng'
import type { Actor, GameState, Storyline } from './types'
import { STORY_TEMPLATES, type StoryTemplate } from '../content/storylines'

export const STORY_KINDS = ['wedding', 'election', 'crime', 'business', 'feud', 'missing', 'eviction', 'festival'] as const

/** How many storylines a town keeps going at once. */
export const MIN_ACTIVE = 4
export const MAX_ACTIVE = 6
const OPENING_COUNT = 5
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
export function createStoryline(state: GameState, kind: StoryKind, template?: StoryTemplate): Storyline | null {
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
    const strike = !!template?.sides
    const a = (strike ? free.find((actor) => ['worker', 'poor', 'drifter'].includes(actor.persona!.standing)) : byRole(/councillor|mayor/) ?? free.find((actor) => actor.persona!.standing === 'official' || actor.persona!.standing === 'rich'))
      ?? free[0]
    const b = (strike ? free.find((actor) => actor.id !== a?.id && ['rich', 'official', 'worker'].includes(actor.persona!.standing)) : byRole(/organi[sz]er|youth/) ?? free.find((actor) => actor.id !== a?.id && actor.persona!.standing === 'popular'))
      ?? free.find((actor) => actor.id !== a?.id)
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

  if (kind === 'feud') {
    const a = pick(state, free.filter((actor) => actor.persona!.profile!.social === 'blunt' || actor.persona!.profile!.traits.includes('violent') || actor.persona!.standing === 'criminal'))
      ?? pick(state, free)
    const b = a && pick(state, free.filter((actor) => actor.id !== a.id && actor.persona!.standing !== a.persona!.standing))
    if (!a || !b) return null
    const day = today + 4 + Math.floor(nextFloat(state.rng) * 3)
    return {
      ...base, title: `${first(a)} and ${first(b)}'s feud`,
      summary: `${a.name} and ${b.name} have hated each other since an argument over money last month. People say it will come to blows on ${weekday(day)} (day ${day}) night, outside the Stopped Clock, unless somebody calms them both down.`,
      roles: { rivalA: a.id, rivalB: b.id }, day, slot: 'night', placeId: 'loc_stopped_clock',
      knownBy: knowers(state, [a.id, b.id], 2),
    }
  }

  if (kind === 'missing' && template?.thing) {
    const relative = pick(state, free)
    if (!relative) return null
    const places = ['loc_gate_nine', 'loc_ropewalk_alley', 'loc_stair_market', 'loc_halden_plaza', 'loc_clocktower_square']
    const hiding = places[Math.floor(nextFloat(state.rng) * places.length)]
    const witnesses = free.filter((actor) => actor.id !== relative.id).sort(() => nextFloat(state.rng) - 0.5).slice(0, 3)
    const roles: Record<string, string> = { relative: relative.id }
    witnesses.forEach((witness, index) => (roles[`witness${index + 1}`] = witness.id))
    return {
      ...base, title: '', summary: '', roles, day: today + 5, slot: 'evening', placeId: hiding, thing: template.thing,
      knownBy: knowers(state, [relative.id, ...witnesses.map((witness) => witness.id)], 2),
    }
  }

  if (kind === 'missing') {
    const lost = pick(state, free.filter((actor) => actor.persona!.standing !== 'official' && !actor.persona!.hiring && actor.locationId !== state.currentLocationId))
    const relative = lost && pick(state, free.filter((actor) => actor.id !== lost.id))
    if (!lost || !relative) return null
    const places = ['loc_gate_nine', 'loc_ropewalk_alley', 'loc_stair_market', 'loc_halden_plaza'].filter((place) => place !== lost.persona!.home)
    const hiding = places[Math.floor(nextFloat(state.rng) * places.length)]
    const witnesses = free.filter((actor) => actor.id !== lost.id && actor.id !== relative.id).sort(() => nextFloat(state.rng) - 0.5).slice(0, 3)
    const day = today + 5
    const roles: Record<string, string> = { missing: lost.id, relative: relative.id }
    witnesses.forEach((witness, index) => (roles[`witness${index + 1}`] = witness.id))
    lost.locationId = null
    lost.pos = null
    state.flags[`gone_${lost.id}`] = day + 1
    return {
      ...base, title: `Where is ${first(lost)}?`,
      summary: `${lost.name} hasn't been seen for three days. ${relative.name} is frantic. The police say adults are allowed to go missing. If nobody finds them by ${weekday(day)} (day ${day}), people will stop looking.`,
      roles, day, slot: 'evening', placeId: hiding,
      knownBy: knowers(state, [relative.id, ...witnesses.map((witness) => witness.id)], 1),
    }
  }

  if (kind === 'eviction') {
    const tenant = pick(state, free.filter((actor) => ['poor', 'worker', 'drifter'].includes(actor.persona!.standing)))
    if (!tenant) return null
    const day = today + 6
    const target = 200 + Math.floor(nextFloat(state.rng) * 4) * 50
    return {
      ...base, progress: { target }, title: `${first(tenant)}'s eviction`,
      summary: `${tenant.name} is three months behind on rent, and the new landlord wants them out by ${weekday(day)} (day ${day}). They need $${target} to stay.`,
      roles: { tenant: tenant.id }, day, slot: 'afternoon', placeId: tenant.persona!.home,
      knownBy: knowers(state, [tenant.id], 2),
    }
  }

  if (kind === 'festival') {
    const host = pick(state, free.filter((actor) => actor.persona!.standing === 'popular' || actor.persona!.profile!.social === 'open')) ?? pick(state, free)
    if (!host) return null
    const day = today + 3 + Math.floor(nextFloat(state.rng) * 4)
    return {
      ...base, title: 'The Lantern Row street party',
      summary: `${host.name} is throwing a street party on the Neon Mile on ${weekday(day)} (day ${day}) evening: food stalls, music, everybody out. A good place to meet people.`,
      roles: { host: host.id }, day, slot: 'evening', placeId: 'loc_neon_mile',
      knownBy: residents(state).map((actor) => actor.id),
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
  const templates = [...STORY_TEMPLATES].sort(() => nextFloat(state.rng) - 0.5)
  const kinds = new Set<string>()
  // Open with a spread: a different kind each, where possible.
  for (const template of [...templates.filter((entry) => !kinds.has(entry.kind) && kinds.add(entry.kind)), ...templates]) {
    if (activeCount(state) >= OPENING_COUNT) break
    if (Object.values(state.storylines).some((story) => story.status === 'active' && story.template === template.id)) continue
    const story = createFromTemplate(state, template)
    if (story) state.storylines[story.id] = story
  }
}

const PRINCIPAL: Record<StoryKind, string[]> = {
  wedding: ['partnerA', 'partnerB'], election: ['candidateA', 'candidateB'], crime: ['victim'], business: ['owner'],
  feud: ['rivalA', 'rivalB'], missing: ['relative'], eviction: ['tenant'], festival: ['host'],
}

/** People at the heart of a storyline: the ones who talk about it as their own. */
export function isPrincipal(story: Storyline, personId: string): boolean {
  return PRINCIPAL[story.kind].some((role) => story.roles[role] === personId)
}

/** Builds one of the town's possible storylines, cast from its people, with its words filled in. Pass a draft. */
export function createFromTemplate(state: GameState, template: StoryTemplate): Storyline | null {
  const story = createStoryline(state, template.kind, template)
  if (!story) return null
  const [low, high] = template.days ?? [story.day - state.clock.day, story.day - state.clock.day]
  story.day = state.clock.day + low + Math.floor(nextFloat(state.rng) * (high - low + 1))
  if (template.slot) story.slot = template.slot
  const principal = state.actors[story.roles[PRINCIPAL[template.kind][0]]]
  if (template.place) story.placeId = template.place === 'home' ? principal?.persona?.home ?? story.placeId : template.place
  if (template.kind === 'missing' && story.roles.missing) state.flags[`gone_${story.roles.missing}`] = story.day + 1
  const names: Record<string, string> = {}
  const short: Record<string, string> = {}
  const alias: Record<string, string> = { partnerA: 'A', partnerB: 'B', candidateA: 'A', candidateB: 'B', rivalA: 'A', rivalB: 'B' }
  for (const [role, id] of Object.entries(story.roles)) {
    const actor = state.actors[id]
    if (!actor) continue
    names[alias[role] ?? role] = actor.name
    short[alias[role] ?? role] = actor.name.split(' ')[0]
  }
  const bare = `${weekday(story.day)} ${story.slot}`
  const fill = (text: string, full: boolean) => text
    .replace(/\b(after|by|until|before) \{when\}/g, `$1 ${bare}`)
    .replace(/\{when\}/g, `on ${bare}`)
    .replace(/\{place\}/g, state.locations[story.placeId]?.name ?? '')
    .replace(/\{target\}/g, String(story.progress.target ?? 0))
    .replace(/\{(\w+)\}/g, (match, key: string) => (full ? names[key] : short[key]) ?? match)
  story.template = template.id
  story.title = fill(template.title, false)
  story.summary = fill(template.summary, true)
  story.text = {
    inside: fill(template.inside, false), outside: fill(template.outside, false),
    good: fill(template.good, true), bad: fill(template.bad, true), ...(template.attend ? { attend: template.attend } : {}),
  }
  if (template.sides) story.sides = template.sides
  if (template.odds !== undefined) story.odds = template.odds
  return story
}

export function activeCount(state: GameState): number {
  return Object.values(state.storylines).filter((story) => story.status === 'active').length
}

/** A new storyline to replace one that has ended, preferring a kind not already running. Pass a draft. */
export function replaceStoryline(state: GameState, ended: Storyline): Storyline | null {
  let made: Storyline | null = null
  // One new storyline for the one that ended, and more if the town has gone quiet; never more than the maximum.
  for (let attempt = 0; attempt < 3; attempt++) {
    const count = activeCount(state)
    if (count >= MAX_ACTIVE || (made && count >= MIN_ACTIVE)) break
    const running = new Set(Object.values(state.storylines).filter((story) => story.status === 'active').map((story) => story.template))
    const fresh = STORY_TEMPLATES.filter((template) => !running.has(template.id) && template.id !== ended.template).sort(() => nextFloat(state.rng) - 0.5)
    for (const template of fresh) {
      const story = createFromTemplate(state, template)
      if (story) {
        state.storylines[story.id] = story
        made = story
        break
      }
    }
  }
  return made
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

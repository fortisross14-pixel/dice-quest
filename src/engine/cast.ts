// A town's cast: who lives here this game, what they hide, what they say about
// each other and what work they offer. Written by the AI at the start of a game,
// or by the built-in generator when the AI is off. The engine checks it here
// before any of it becomes part of the game.

import { z } from 'zod'
import { ATTRIBUTES, DIFFICULTY_IDS, SKILL_IDS } from './rules'
import { FACTION_IDS, GENDERS, ORIENTATIONS, SOCIAL_STYLES, STANDINGS, TRAITS, WEAPON_IDS, type GameState, type Offer, type SocialStyle } from './types'
import { SLOTS } from './calendar'
import { attitudeFor, personalFor } from './people'

/** Where someone lives by their standing, when the town does not say. */
const CLASS_BY_STANDING: Record<string, 'rich' | 'middle' | 'working' | 'poor'> = {
  rich: 'rich', heir: 'rich', official: 'middle', popular: 'middle', worker: 'working', criminal: 'working', poor: 'poor', drifter: 'poor',
}

/** How warm people start towards a stranger, by how they are. */
const START_PERSONAL: Record<SocialStyle, number> = { open: 58, warm: 50, charming: 50, blunt: 40, reserved: 35, guarded: 25 }
import { uniqueId, type NpcSpec } from './state'

const text = (max: number) => z.string().trim().min(1).transform((value) => value.slice(0, max))

const OfferSpec = z.object({
  kind: z.enum(['legal', 'shady', 'criminal']),
  summary: text(80),
  pitch: text(300),
  place: z.string(),
  when: z.enum(['day', 'night']),
  skill: z.enum(SKILL_IDS),
  difficulty: z.enum(DIFFICULTY_IDS).catch('moderate'),
  reward: z.coerce.number().catch(60).transform((value) => Math.max(10, Math.min(2000, Math.round(value)))),
  successText: text(300),
  failureText: text(300),
  dangerous: z.boolean().catch(false),
})

export const PersonSpec = z.object({
  key: z.string().trim().min(1).max(40),
  name: text(40),
  look: text(60),
  role: text(60),
  standing: z.enum(STANDINGS).catch('worker'),
  personality: text(200),
  wants: text(200),
  secret: text(240),
  home: z.string(),
  schedule: z.enum(['day', 'night', 'any']).catch('any'),
  attitude: z.coerce.number().catch(0).transform((value) => Math.max(-1, Math.min(1, Math.round(value)))),
  intro: text(200),
  description: text(240).optional(),
  tier: z.enum(['minor', 'capable', 'dangerous']).catch('minor'),
  strengths: z.array(z.enum(ATTRIBUTES)).catch([]).transform((list) => list.slice(0, 2)),
  trained: z.array(z.enum(SKILL_IDS)).catch([]).transform((list) => list.slice(0, 4)),
  weapon: z.enum(WEAPON_IDS).catch('fists'),
  faction: z.enum([...FACTION_IDS, 'none']).catch('none'),
  offer: OfferSpec.nullish().catch(null),
  gossip: z.array(z.object({ about: z.string(), line: text(300), reveals: z.enum(TRAITS).optional().catch(undefined) })).catch([]),
  gender: z.enum(GENDERS).catch('man'),
  age: z.coerce.number().catch(35).transform((value) => Math.max(18, Math.min(90, Math.round(value)))),
  orientation: z.enum(ORIENTATIONS).catch('straight'),
  residence: text(120).catch('somewhere in Ropewalk'),
  social: z.enum(SOCIAL_STYLES).catch('reserved'),
  traits: z.array(z.enum(TRAITS)).catch([]).transform((list) => [...new Set(list)].slice(0, 3)),
  /** Who they are by money, for where they live: rich, middle, working or poor. Optional. */
  cls: z.enum(['rich', 'middle', 'working', 'poor']).optional().catch(undefined),
  /** For townsfolk: where they work, and their shift. */
  work: z.string().optional().catch(undefined),
  shift: z.object({ days: z.array(z.number()), from: z.number(), to: z.number() }).optional().catch(undefined),
  /** Part of the townsfolk, not the story's cast. */
  folk: z.boolean().optional().catch(undefined),
  hiring: z.object({
    title: text(60),
    place: z.string(),
    days: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7),
    slot: z.enum(SLOTS),
    pay: z.coerce.number().transform((value) => Math.max(20, Math.min(300, Math.round(value)))),
    skill: z.enum(SKILL_IDS),
  }).nullish().catch(null),
})

export const CastSchema = z.object({
  background: text(700),
  arrival: text(700),
  reason: text(240),
  start: z.string(),
  people: z.array(PersonSpec).min(4).max(16),
})

export type PersonSpec = z.infer<typeof PersonSpec>
export type CastSpec = z.infer<typeof CastSchema>

/**
 * Checks a cast against the base world. Fixes what it can (unknown places,
 * gossip about nobody, repeated names) and returns problems it cannot fix.
 */
export function checkCast(raw: unknown, placeIds: string[]): { ok: true; cast: CastSpec } | { ok: false; error: string } {
  const parsed = CastSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: `Field "${issue?.path.join('.') || '?'}": ${issue?.message ?? 'invalid'}.` }
  }
  const cast = structuredClone(parsed.data)
  const places = new Set(placeIds)
  if (!places.has(cast.start)) cast.start = placeIds[0]
  const seenNames = new Set<string>()
  const seenKeys = new Set<string>()
  cast.people = cast.people.filter((person) => {
    const name = person.name.toLowerCase()
    if (seenNames.has(name) || seenKeys.has(person.key)) return false
    seenNames.add(name)
    seenKeys.add(person.key)
    return true
  })
  for (const person of cast.people) {
    if (!places.has(person.home)) person.home = placeIds[cast.people.indexOf(person) % placeIds.length]
    if (person.offer && !places.has(person.offer.place)) person.offer.place = person.home
    if (person.hiring && !places.has(person.hiring.place)) person.hiring.place = person.home
    person.gossip = person.gossip.filter((entry) => entry.about !== person.key && seenKeys.has(entry.about)).slice(0, 3)
  }
  if (cast.people.length < 4) return { ok: false, error: 'Fewer than 4 distinct people.' }
  // Somebody has to be around when the player arrives.
  if (!cast.people.some((person) => person.home === cast.start && person.schedule !== 'night')) {
    const local = cast.people.find((person) => person.schedule !== 'night' && !person.offer) ?? cast.people.find((person) => person.schedule !== 'night')
    if (local) local.home = cast.start
  }
  if (!cast.people.some((person) => person.offer?.kind === 'criminal' || person.offer?.kind === 'shady')) {
    return { ok: false, error: 'Nobody offers a shady or criminal job.' }
  }
  if (!cast.people.some((person) => person.offer?.kind === 'legal' || person.hiring)) return { ok: false, error: 'Nobody offers honest work.' }
  return { ok: true, cast }
}

/** NPC specs for the engine, with the ids the cast's keys turned into. */
export function castToNpcs(cast: CastSpec): { specs: NpcSpec[]; ids: Record<string, string> } {
  const ids: Record<string, string> = {}
  const taken = new Set<string>()
  for (const person of cast.people) {
    const id = uniqueId('npc', person.name, (candidate) => taken.has(candidate))
    taken.add(id)
    ids[person.key] = id
  }
  const specs = cast.people.map((person): NpcSpec => ({
    id: ids[person.key],
    name: person.name,
    role: person.role,
    description: person.description ?? `${person.look[0].toUpperCase()}${person.look.slice(1)}. ${person.personality}`,
    wants: person.wants,
    tier: person.tier,
    strengths: person.strengths.length ? person.strengths : ['insight'],
    trained: person.trained,
    knack: null,
    attitude: person.attitude,
    locationId: person.schedule === 'night' ? null : person.home,
  }))
  return { specs, ids }
}

/** Adds what only a generated cast has: looks, hidden personas, gossip and offers. Pass a draft. */
export function applyCast(state: GameState, cast: CastSpec, ids: Record<string, string>): void {
  state.town = { background: cast.background, arrival: cast.arrival, reason: cast.reason }
  for (const person of cast.people) {
    const actor = state.actors[ids[person.key]]
    if (!actor) continue
    actor.look = person.look
    actor.known = false
    actor.weapon = person.weapon
    if (person.faction !== 'none') actor.faction = person.faction
    const rel = { personal: Math.max(5, Math.min(90, START_PERSONAL[person.social] + (personalFor(person.attitude) - 45) / 2)), business: 0, romantic: 0 }
    actor.attitude = attitudeFor(rel.personal)
    actor.persona = {
      standing: person.standing,
      personality: person.personality,
      secret: person.secret,
      secretKnown: false,
      home: person.home,
      schedule: person.schedule,
      intro: person.intro,
      gossip: person.gossip.map((entry) => ({ about: ids[entry.about], line: entry.line, told: false, ...(entry.reveals ? { reveals: entry.reveals } : {}) })),
      talks: 0,
      profile: {
        gender: person.gender, age: person.age, orientation: person.orientation, job: person.role,
        residence: person.residence, social: person.social, traits: person.traits,
      },
      known: { job: false, residence: false, orientation: false, social: false, traits: [] },
      cls: person.cls ?? CLASS_BY_STANDING[person.standing],
      ...(person.work ? { workId: person.work, shift: person.shift } : {}),
      ...(person.folk ? { folk: true } : {}),
      rel,
      history: [],
      hearsay: [],
      ...(person.hiring ? { hiring: { title: person.hiring.title, placeId: person.hiring.place, days: [...new Set(person.hiring.days)].sort(), slot: person.hiring.slot, pay: person.hiring.pay, skill: person.hiring.skill } } : {}),
    }
    if (person.offer) {
      const offer: Offer = {
        id: `offer_${actor.id.replace(/^npc_/, '')}`,
        giverId: actor.id,
        kind: person.offer.kind,
        summary: person.offer.summary,
        pitch: person.offer.pitch,
        placeId: person.offer.place,
        when: person.offer.when,
        skill: person.offer.skill,
        difficulty: person.offer.difficulty,
        reward: person.offer.reward,
        successText: person.offer.successText,
        failureText: person.offer.failureText,
        dangerous: person.offer.dangerous,
        status: 'hidden',
      }
      state.offers[offer.id] = offer
    }
  }
}


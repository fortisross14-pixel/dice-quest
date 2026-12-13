// What the player meant. Every typed line, click and suggested action becomes
// one of these before the engine does anything. The AI produces intents; it
// never changes the game itself.

import { z } from 'zod'
import { DIFFICULTY_IDS, SKILL_IDS } from './rules'
import { LOCATION_KINDS } from './tools'
import { resolveActor, resolveLocation } from './state'
import type { GameState } from './types'

export const VERBS = [
  'attack', 'shove', 'grapple', 'steal', 'sneak', 'hide', 'examine', 'search', 'take', 'use',
  'give', 'go', 'wait', 'rest', 'improvise', 'accept', 'decline', 'work', 'hunker', 'flee', 'recruit', 'dismiss', 'buy', 'comply', 'attend', 'accuse', 'activity', 'arrange',
] as const
export type Verb = (typeof VERBS)[number]

export const TONES = ['chat', 'ask', 'persuade', 'lie', 'threaten', 'flirt', 'compliment', 'insult'] as const

/** Things the player can ask someone for. Each is a roll: skill plus how the person feels about them. */
export const REQUEST_KINDS = ['money', 'job', 'favor', 'join', 'hangout', 'date', 'flirt', 'kiss', 'invite', 'vote', 'campaign', 'info', 'invest', 'mediate', 'donate'] as const
export type RequestKind = (typeof REQUEST_KINDS)[number]
export type Tone = (typeof TONES)[number]

const text = (max: number) => z.string().trim().max(max * 2).transform((value) => value.slice(0, max))
const optionalText = (max: number) => text(max).optional()

const ActionIntent = z.object({
  kind: z.literal('action'),
  verb: z.enum(VERBS),
  /** Id of the person, thing or place it is aimed at. */
  target: z.string().optional(),
  /** An inventory item it uses, by name or id. */
  item: z.string().optional(),
  skill: z.enum([...SKILL_IDS, 'knack']).optional(),
  difficulty: z.enum(DIFFICULTY_IDS).optional(),
  /** For improvised actions: how much it can hurt or help. */
  impact: z.enum(['none', 'minor', 'solid', 'major']).optional(),
  /** At most one short sentence of colour, written by the AI. */
  flavour: optionalText(160),
  /** A short label of what is being attempted, shown on the roll. */
  summary: optionalText(80),
})

const SayIntent = z.object({
  kind: z.literal('say'),
  to: z.string(),
  tone: z.enum(TONES),
  /** What the character says, in a few words. */
  line: text(200),
  /** The person's answer if it goes well (or if no roll is needed). */
  reply: optionalText(300),
  /** The person's answer if the roll fails. */
  replyFail: optionalText(300),
  /** The player asked who they are. */
  asksName: z.boolean().optional(),
  /** Something the player is asking them for. */
  request: z.enum(REQUEST_KINDS).optional(),
  /** For money and investments: how much. */
  amount: z.coerce.number().optional(),
  /** For favours and time together: what exactly, in a few words. */
  detail: optionalText(120),
  /** What the player is asking about, if anything in particular. */
  topic: z.enum(['name', 'job', 'home', 'news', 'self']).optional(),
  /** Id of another person the player is asking about. */
  about: z.string().optional(),
})

const QuestionIntent = z.object({
  kind: z.literal('question'),
  answer: text(320),
})

const NewPlaceIntent = z.object({
  kind: z.literal('new_place'),
  name: text(50),
  placeKind: z.enum(LOCATION_KINDS),
  district: z.string(),
  description: text(320),
  objects: z.array(z.object({ name: text(40), description: text(160) })).max(4).default([]),
})

const RefuseIntent = z.object({
  kind: z.literal('refuse'),
  reason: text(240),
})

export const SimpleIntent = z.discriminatedUnion('kind', [ActionIntent, SayIntent, QuestionIntent, NewPlaceIntent, RefuseIntent])

const UnclearIntent = z.object({
  kind: z.literal('unclear'),
  options: z.array(z.object({ label: text(60), intent: SimpleIntent })).min(1).max(3),
})

export const IntentSchema = z.union([SimpleIntent, UnclearIntent])

export type ActionIntent = z.infer<typeof ActionIntent>
export type SayIntent = z.infer<typeof SayIntent>
export type SimpleIntent = z.infer<typeof SimpleIntent>
export type Intent = z.infer<typeof IntentSchema>

/**
 * Checks an intent against the state: references must exist and be in reach.
 * Returns the intent with references replaced by ids, or a reason it cannot be used.
 */
export function checkIntent(state: GameState, intent: Intent): { ok: true; intent: Intent } | { ok: false; error: string } {
  if (intent.kind === 'unclear') {
    const options = []
    for (const option of intent.options) {
      const checked = checkIntent(state, option.intent)
      if (checked.ok && checked.intent.kind !== 'unclear') options.push({ label: option.label, intent: checked.intent })
    }
    return options.length ? { ok: true, intent: { kind: 'unclear', options } } : { ok: false, error: 'None of the options name things that are here.' }
  }
  if (intent.kind === 'say') {
    const person = resolveActor(state, intent.to)
    if (!person || person.locationId !== state.currentLocationId || person.id === state.playerId) {
      return { ok: false, error: `"${intent.to}" is not a person here.` }
    }
    const about = intent.about ? resolveActor(state, intent.about) : undefined
    return { ok: true, intent: { ...intent, to: person.id, about: about?.id } }
  }
  if (intent.kind === 'new_place') {
    const district = state.districts.find((entry) => entry.toLowerCase() === intent.district.trim().toLowerCase())
    if (!district) return { ok: false, error: `Unknown district. Use one of: ${state.districts.join(', ')}.` }
    return { ok: true, intent: { ...intent, district } }
  }
  if (intent.kind !== 'action') return { ok: true, intent }

  const target = intent.target?.trim()
  if (!target || target === 'none') return { ok: true, intent: { ...intent, target: undefined } }
  const resolved = resolveTarget(state, target)
  if (!resolved) return { ok: false, error: `"${target}" is not something here.` }
  if (intent.verb === 'go' && resolved.type !== 'place') return { ok: false, error: '"go" needs a place id.' }
  return { ok: true, intent: { ...intent, target: resolved.id } }
}

export type TargetRef =
  | { type: 'person'; id: string }
  | { type: 'thing'; id: string }
  | { type: 'place'; id: string }

/** Finds a person or thing in the current location, or a place the party can reach. */
export function resolveTarget(state: GameState, ref: string): TargetRef | undefined {
  const key = ref.trim().replace(/^\[|\]$/g, '').toLowerCase()
  const here = state.locations[state.currentLocationId]
  const actor = resolveActor(state, key)
  if (actor && actor.locationId === state.currentLocationId) return { type: 'person', id: actor.id }
  const object = here.objects.find((entry) => entry.id === key || entry.name.toLowerCase() === key)
  if (object) return { type: 'thing', id: object.id }
  const place = resolveLocation(state, key)
  if (place) return { type: 'place', id: place.id }
  return undefined
}

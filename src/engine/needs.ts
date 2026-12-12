// The player's needs (food, energy, social, fun) and how skills improve.
//
// Needs run from 0 to 100 and fall with time: food and energy for everyone,
// social as fast as your personality wants company, fun steadily. Below 20 a
// need costs a point on the rolls it touches, shown in the roll's breakdown.
//
// Skills improve with points: 100 makes a skill trained, 250 expert (+2 more).
// Points come from training (content/activities.ts) and from using a skill:
// every roll teaches a little, a success a little more.

import { absolute } from './calendar'
import type { Actor, GameState, SkillId } from './types'

export const NEED_IDS = ['food', 'energy', 'social', 'fun'] as const
export type NeedId = (typeof NEED_IDS)[number]
export type Needs = Record<NeedId, number>

export const NEED_NAMES: Record<NeedId, string> = { food: 'Food', energy: 'Energy', social: 'Social', fun: 'Fun' }
/** What a low need is called on a roll. */
export const NEED_LOW: Record<NeedId, string> = { food: 'Hungry', energy: 'Tired', social: 'Lonely', fun: 'Bored' }

export type SocialNeed = 'loner' | 'balanced' | 'social'
export type ReadingTaste = 'loves' | 'neutral' | 'dislikes'

export interface Temperament {
  social: SocialNeed
  reading: ReadingTaste
}

export const SOCIAL_NAMES: Record<SocialNeed, string> = { loner: 'A loner', balanced: 'Balanced', social: 'A social butterfly' }
export const READING_NAMES: Record<ReadingTaste, string> = { loves: 'Loves reading', neutral: 'Can take or leave a book', dislikes: 'Finds reading a chore' }

/** Points lost per hour awake. Social depends on temperament. */
const DECAY: Record<Exclude<NeedId, 'social'>, number> = { food: 4, energy: 4, fun: 2.5 }
const SOCIAL_DECAY: Record<SocialNeed, number> = { loner: 0.8, balanced: 2.2, social: 4 }
export const LOW_NEED = 20

export const TRAINED_AT = 100
export const EXPERT_AT = 250

/** A starting temperament from the character: charm makes for company, wits for books. */
export function temperamentFor(actor: Pick<Actor, 'attributes'>): Temperament {
  const { charm, wits, insight, brawn } = actor.attributes
  return {
    social: charm >= 2 ? 'social' : charm <= -1 ? 'loner' : 'balanced',
    reading: wits + insight >= 3 ? 'loves' : brawn >= 2 && wits <= 0 ? 'dislikes' : 'neutral',
  }
}

export function freshNeeds(): Needs {
  return { food: 70, energy: 80, social: 60, fun: 65 }
}

const clampNeed = (value: number) => Math.max(0, Math.min(100, value))

/** Lets needs fall for the time passed since they were last brought up to date. Pass a draft. */
export function decayNeeds(state: GameState): NeedId[] {
  const player = state.actors[state.playerId]
  if (!player.needs) {
    player.needs = freshNeeds()
    player.temperament = player.temperament ?? temperamentFor(player)
    state.flags.needs_at = absolute(state.clock.day, state.clock.minute)
    return []
  }
  const nowAt = absolute(state.clock.day, state.clock.minute)
  const since = state.flags.needs_at ?? nowAt
  const hours = Math.max(0, (nowAt - since) / 60)
  state.flags.needs_at = nowAt
  if (hours <= 0) return []
  const before = { ...player.needs }
  const temperament = player.temperament ?? temperamentFor(player)
  player.needs.food = clampNeed(player.needs.food - DECAY.food * hours)
  player.needs.energy = clampNeed(player.needs.energy - DECAY.energy * hours)
  player.needs.fun = clampNeed(player.needs.fun - DECAY.fun * hours)
  player.needs.social = clampNeed(player.needs.social - SOCIAL_DECAY[temperament.social] * hours)
  return NEED_IDS.filter((need) => before[need] >= LOW_NEED && player.needs![need] < LOW_NEED)
}

/** Changes needs at once (eating, sleeping, a film). Pass a draft. */
export function changeNeeds(actor: Actor, change: Partial<Needs>): void {
  if (!actor.needs) actor.needs = freshNeeds()
  for (const need of NEED_IDS) if (change[need]) actor.needs[need] = clampNeed(actor.needs[need] + change[need]!)
}

/** How much a book is fun for this person: a pleasure, nothing, or a chore. */
export function readingFun(actor: Actor, amount: number): number {
  const taste = (actor.temperament ?? temperamentFor(actor)).reading
  return taste === 'loves' ? amount : taste === 'dislikes' ? -amount : Math.round(amount / 4)
}

/** The penalties low needs put on a roll with this skill. */
export function needPenalties(actor: Actor, skill: SkillId | 'knack'): { label: string; value: number }[] {
  if (!actor.needs) return []
  const out: { label: string; value: number }[] = []
  const social = ['persuasion', 'deception', 'empathy', 'intimidation'].includes(skill)
  const mind = ['investigation', 'perception', 'composure', 'tech', 'medicine', 'mechanics'].includes(skill)
  if (actor.needs.food < LOW_NEED) out.push({ label: NEED_LOW.food, value: -1 })
  if (actor.needs.energy < LOW_NEED) out.push({ label: NEED_LOW.energy, value: -1 })
  if (social && actor.needs.social < LOW_NEED) out.push({ label: NEED_LOW.social, value: -1 })
  if (mind && actor.needs.fun < LOW_NEED) out.push({ label: NEED_LOW.fun, value: -1 })
  return out
}

/** Points towards a skill. Returns what changed: newly trained, or newly expert. Pass a draft. */
export function addSkillPoints(actor: Actor, skill: SkillId, points: number): 'trained' | 'expert' | null {
  actor.skillPoints = actor.skillPoints ?? {}
  const before = actor.skillPoints[skill] ?? (actor.trained.includes(skill) ? TRAINED_AT : 0)
  const after = before + points
  actor.skillPoints[skill] = after
  if (after >= TRAINED_AT && !actor.trained.includes(skill)) {
    actor.trained.push(skill)
    return 'trained'
  }
  if (after >= EXPERT_AT && before < EXPERT_AT) {
    actor.expert = [...new Set([...(actor.expert ?? []), skill])]
    return 'expert'
  }
  return null
}

/** Where a skill stands: points, and the next step. */
export function skillProgress(actor: Actor, skill: SkillId): { points: number; next: number; rank: 'untrained' | 'trained' | 'expert' } {
  const points = actor.skillPoints?.[skill] ?? (actor.trained.includes(skill) ? TRAINED_AT : 0)
  const rank = actor.expert?.includes(skill) ? 'expert' : actor.trained.includes(skill) ? 'trained' : 'untrained'
  return { points, next: rank === 'untrained' ? TRAINED_AT : EXPERT_AT, rank }
}

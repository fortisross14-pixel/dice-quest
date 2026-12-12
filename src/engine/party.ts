// Companions: who can join, what each of them cares about, and how what the
// party does moves their approval.

import { placeActor } from './map'
import { setAttitude } from './people'
import { clamp, type SkillId } from './rules'
import type { Actor, GameState, Standing } from './types'

export const MAX_PARTY = 4
export const START_APPROVAL = 50
/** At or below this, a companion walks out. */
export const LEAVE_AT = 15

/** Things the party does that companions have opinions about. */
export const PARTY_EVENTS = [
  'violence', 'theft', 'crime_job', 'honest_job', 'lie', 'threat', 'kindness', 'refused_crime', 'ran_away', 'won_fight',
] as const
export type PartyEvent = (typeof PARTY_EVENTS)[number]

export const EVENT_TEXT: Record<PartyEvent, string> = {
  violence: 'you started a fight',
  theft: 'you stole',
  crime_job: 'you did a criminal job',
  honest_job: 'you did an honest day\'s work',
  lie: 'you lied',
  threat: 'you threatened someone',
  kindness: 'you were generous',
  refused_crime: 'you turned down a criminal job',
  ran_away: 'you ran from a fight',
  won_fight: 'you won a fight',
}

/** How much each kind of person likes or dislikes each thing, in approval points. */
export const VALUES: Record<Standing, Partial<Record<PartyEvent, number>>> = {
  criminal: { theft: 6, crime_job: 10, violence: 3, won_fight: 5, honest_job: -3, refused_crime: -6, ran_away: -2 },
  official: { theft: -12, crime_job: -20, violence: -8, honest_job: 6, refused_crime: 8, lie: -4, kindness: 3 },
  worker: { honest_job: 8, theft: -8, crime_job: -10, kindness: 5, threat: -4, refused_crime: 3 },
  popular: { violence: -8, kindness: 6, threat: -6, lie: -3, honest_job: 3, won_fight: -2 },
  rich: { crime_job: 3, honest_job: -2, kindness: -3, theft: -5, lie: 2, won_fight: 2 },
  heir: { violence: 4, crime_job: 6, ran_away: -4, won_fight: 6, honest_job: -4, theft: 2 },
  poor: { kindness: 10, theft: -3, honest_job: 3, threat: -5, violence: -3 },
  drifter: { ran_away: 3, crime_job: 2, honest_job: 2, kindness: 3 },
}

export function standingOf(actor: Actor): Standing {
  return actor.persona?.standing ?? 'worker'
}

export function approvalOf(actor: Actor): number {
  return actor.persona?.approval ?? START_APPROVAL
}

export function isCompanion(state: GameState, id: string): boolean {
  return state.party.memberIds.includes(id) && id !== state.playerId
}

/** Why someone will not join, or null if they might. */
export function recruitBlocker(state: GameState, actor: Actor): string | null {
  if (state.party.memberIds.includes(actor.id)) return 'already with you'
  if (state.party.memberIds.length >= MAX_PARTY) return 'your party is full'
  if (actor.attitude < 1) return 'they don\'t like you enough yet'
  if ((actor.persona?.talks ?? 2) < 2) return 'you have barely talked'
  if (actor.flagsLeft) return 'they left you once already'
  return null
}

/** Adds someone to the party. Pass a draft. */
export function joinParty(state: GameState, id: string): void {
  const actor = state.actors[id]
  actor.kind = 'companion'
  actor.known = true
  if (actor.persona) actor.persona.approval = START_APPROVAL + 10 * (actor.attitude - 1)
  if (!state.party.memberIds.includes(id)) state.party.memberIds.push(id)
}

/** Takes someone out of the party, back to their usual place. Pass a draft. */
export function leaveParty(state: GameState, id: string, walkedOut: boolean): void {
  const actor = state.actors[id]
  state.party.memberIds = state.party.memberIds.filter((other) => other !== id)
  actor.kind = 'npc'
  if (walkedOut) {
    setAttitude(actor, Math.min(actor.attitude, -1))
    actor.flagsLeft = true
  }
  const home = actor.persona?.home
  if (home && state.locations[home]) placeActor(state, actor, home)
  else {
    actor.locationId = null
    actor.pos = null
  }
}

export interface Reaction {
  id: string
  event: PartyEvent
  delta: number
}

/** Moves approval for what just happened. Returns each change, and who walks out. Pass a draft. */
export function react(state: GameState, events: PartyEvent[]): { reactions: Reaction[]; leaving: string[] } {
  const reactions: Reaction[] = []
  const leaving: string[] = []
  for (const id of state.party.memberIds) {
    if (id === state.playerId) continue
    const actor = state.actors[id]
    if (!actor.persona) continue
    for (const event of new Set(events)) {
      const delta = VALUES[standingOf(actor)][event] ?? 0
      if (!delta) continue
      actor.persona.approval = clamp(approvalOf(actor) + delta, 0, 100)
      reactions.push({ id, event, delta })
    }
    if (approvalOf(actor) <= LEAVE_AT) leaving.push(id)
  }
  return { reactions, leaving }
}

/** The best helper in the party for a skill: someone else here who is trained in it. */
export function helperFor(state: GameState, actorId: string, skill: SkillId | 'knack'): string | null {
  if (skill === 'knack' || !state.party.memberIds.includes(actorId)) return null
  const actor = state.actors[actorId]
  const helper = state.party.memberIds
    .map((id) => state.actors[id])
    .find((member) => member.id !== actorId && member.trained.includes(skill) && member.hp > 0 && member.locationId === actor.locationId)
  return helper?.id ?? null
}

export function approvalLabel(value: number): string {
  if (value >= 80) return 'devoted'
  if (value >= 60) return 'approves of you'
  if (value >= 40) return 'neutral'
  if (value >= 25) return 'uneasy'
  return 'close to leaving'
}

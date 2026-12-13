// People as the party knows them: by name once introduced, by their look
// before that. And where people are at each time of day.

import { planNow, whereNow } from './city'
import { placeActor, placeAtEntrance } from './map'
import type { Actor, GameState, Gender, Relations, Trait } from './types'

export function isNightTime(minute: number): boolean {
  return minute >= 20 * 60 || minute < 5 * 60
}

/** The name the player sees: the real one once known, otherwise their look. */
export function displayName(actor: Actor): string {
  if (actor.known === false && actor.look) return actor.look
  return actor.name
}

/** The same, starting with a capital: "A wiry man in a leather jacket". */
export function DisplayName(actor: Actor): string {
  const name = displayName(actor)
  return name[0].toUpperCase() + name.slice(1)
}

/** "the wiry man" for an unknown person in the middle of a sentence; the name otherwise. */
export function refName(actor: Actor): string {
  if (actor.known === false && actor.look) return actor.look.replace(/^(a|an) /i, 'the ')
  return actor.name
}

export function learnName(actor: Actor): boolean {
  if (actor.known !== false) return false
  actor.known = true
  return true
}

/**
 * Moves people through their day: to work for their shift, home to sleep, and
 * out to their usual haunts in between (see engine/city.ts). People in a fight,
 * or busy with the party's job, stay put. Pass a draft.
 * Returns who arrived at and who left the party's location.
 */
export function updateSchedules(state: GameState, keep: string[] = []): { arrived: Actor[]; left: Actor[] } {
  const arrived: Actor[] = []
  const left: Actor[] = []
  const fighting = new Set(state.combat?.order ?? [])
  for (const actor of Object.values(state.actors)) {
    const persona = actor.persona
    if (!persona || actor.kind !== 'npc' || fighting.has(actor.id) || keep.includes(actor.id)) continue
    if (actor.conditions.includes('downed') || state.flags[`gone_${actor.id}`]) continue
    if (state.party.memberIds.includes(actor.id)) continue
    const target = whereNow(state, actor)
    if (target === actor.locationId) continue
    if (actor.locationId === state.currentLocationId) left.push(actor)
    if (target && state.locations[target]) {
      // Someone meeting the party waits by the door.
      if (planNow(state, actor.id)?.placeId === target) placeAtEntrance(state, actor, target)
      else placeActor(state, actor, target)
      if (target === state.currentLocationId) arrived.push(actor)
    } else {
      actor.locationId = null
      actor.pos = null
    }
  }
  return { arrived, left }
}

// --- Relationships ---------------------------------------------------------------

/** The attitude that goes with a personal score: hostile below 15, loyal from 80. */
export function attitudeFor(personal: number): number {
  if (personal < 15) return -2
  if (personal < 35) return -1
  if (personal < 55) return 0
  if (personal < 80) return 1
  return 2
}

/** A personal score in the middle of an attitude's band. */
export function personalFor(attitude: number): number {
  return { [-2]: 8, [-1]: 25, 0: 45, 1: 65, 2: 85 }[attitude] ?? 45
}

export function relOf(actor: Actor): Relations {
  return actor.persona?.rel ?? { personal: personalFor(actor.attitude), business: 0, romantic: 0 }
}

/**
 * Moves one of the three meters. Personal also moves the attitude used by the
 * rules. Returns the change actually made. Pass a draft.
 */
export function changeRel(actor: Actor, kind: keyof Relations, delta: number): number {
  if (!actor.persona) {
    if (kind === 'personal') {
      const before = actor.attitude
      actor.attitude = Math.max(-2, Math.min(2, actor.attitude + Math.sign(delta) * (Math.abs(delta) >= 10 ? 1 : 0)))
      return actor.attitude - before
    }
    return 0
  }
  const rel = actor.persona.rel ?? (actor.persona.rel = relOf(actor))
  const before = rel[kind]
  rel[kind] = Math.max(0, Math.min(100, Math.round(before + delta)))
  if (kind === 'personal') actor.attitude = attitudeFor(rel.personal)
  return rel[kind] - before
}

/** Sets the attitude directly (a fight, a faction), keeping the personal score in step. Pass a draft. */
export function setAttitude(actor: Actor, attitude: number): void {
  actor.attitude = Math.max(-2, Math.min(2, attitude))
  const rel = actor.persona?.rel
  if (rel && attitudeFor(rel.personal) !== actor.attitude) rel.personal = personalFor(actor.attitude)
}

/** Adds to the record of dealings with someone. Pass a draft. */
export function noteHistory(actor: Actor, day: number, text: string): void {
  if (!actor.persona) return
  const history = actor.persona.history ?? (actor.persona.history = [])
  if (history[history.length - 1]?.text === text) return
  history.push({ day, text })
  if (history.length > 40) history.splice(0, history.length - 40)
}

/** Records what someone said about someone else. Pass a draft. */
export function addHearsay(actor: Actor, from: string, day: number, text: string): void {
  if (!actor.persona) return
  const hearsay = actor.persona.hearsay ?? (actor.persona.hearsay = [])
  if (hearsay.some((entry) => entry.text === text)) return
  hearsay.push({ day, from, text })
}

/** Marks part of someone's profile as known. Pass a draft. */
export function learn(actor: Actor, field: 'job' | 'residence' | 'orientation' | 'social' | Trait): boolean {
  const persona = actor.persona
  if (!persona?.profile) return false
  const known = persona.known ?? (persona.known = { job: false, residence: false, orientation: false, social: false, traits: [] })
  if (field === 'job' || field === 'residence' || field === 'orientation' || field === 'social') {
    if (known[field]) return false
    known[field] = true
    return true
  }
  if (!persona.profile.traits.includes(field) || known.traits.includes(field)) return false
  known.traits.push(field)
  return true
}

export function genderOf(actor: Actor): Gender | undefined {
  return actor.persona?.profile?.gender ?? actor.gender
}

/** Could this person be romantically interested in the player at all? */
export function romanticallyOpen(actor: Actor, player: Actor): boolean {
  const profile = actor.persona?.profile
  if (!profile) return false
  const theirs = profile.gender
  const mine = genderOf(player)
  switch (profile.orientation) {
    case 'ace': return false
    case 'bi': return true
    case 'gay': return !mine || mine === theirs || mine === 'nonbinary' || theirs === 'nonbinary'
    case 'straight': return !mine || mine !== theirs || mine === 'nonbinary'
  }
}

export function ageText(age: number): string {
  if (age < 22) return 'barely twenty'
  if (age < 30) return 'in their twenties'
  if (age < 40) return 'in their thirties'
  if (age < 50) return 'in their forties'
  if (age < 60) return 'in their fifties'
  return 'over sixty'
}

export function pronoun(actor: Actor): { they: string; them: string; their: string } {
  const gender = genderOf(actor)
  if (gender === 'man') return { they: 'he', them: 'him', their: 'his' }
  if (gender === 'woman') return { they: 'she', them: 'her', their: 'her' }
  return { they: 'they', them: 'them', their: 'their' }
}

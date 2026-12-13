// Days of the week and parts of the day. Commitments are made for a slot,
// such as "Saturday afternoon", and can only be kept during it.

import type { GameState } from './types'

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
/** Day 1 of every game is a Friday: the party arrives just before a weekend. */
export const FIRST_WEEKDAY = 4

export const SLOTS = ['morning', 'afternoon', 'evening', 'night'] as const
export type Slot = (typeof SLOTS)[number]

/** Where each slot starts, in minutes after midnight. Night runs past midnight to 06:00. */
export const SLOT_START: Record<Slot, number> = { morning: 6 * 60, afternoon: 12 * 60, evening: 17 * 60, night: 21 * 60 }
/** When people arrange to meet in each slot: night means half past ten. */
export const MEET_AT: Record<Slot, number> = { morning: 9 * 60, afternoon: 14 * 60, evening: 19 * 60 + 30, night: 22 * 60 + 30 }

/** "19:30". */
export function hhmm(minute: number): string {
  const hours = Math.floor(minute / 60) % 24
  return `${String(hours).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

const SLOT_LENGTH: Record<Slot, number> = { morning: 6 * 60, afternoon: 5 * 60, evening: 4 * 60, night: 9 * 60 }

export interface When {
  day: number
  slot: Slot
}

export function weekdayIndex(day: number): number {
  return (day - 1 + FIRST_WEEKDAY) % 7
}

export function weekday(day: number): string {
  return WEEKDAYS[weekdayIndex(day)]
}

/** The slot a moment falls in. The hours after midnight belong to the night before. */
export function slotAt(day: number, minute: number): When {
  if (minute < SLOT_START.morning) return { day: day - 1, slot: 'night' }
  if (minute >= SLOT_START.night) return { day, slot: 'night' }
  if (minute >= SLOT_START.evening) return { day, slot: 'evening' }
  if (minute >= SLOT_START.afternoon) return { day, slot: 'afternoon' }
  return { day, slot: 'morning' }
}

export function now(state: GameState): When {
  return slotAt(state.clock.day, state.clock.minute)
}

/** Minutes since day 1 began. */
export function absolute(day: number, minute: number): number {
  return (day - 1) * 24 * 60 + minute
}

export function slotStart(when: When): number {
  return absolute(when.day, SLOT_START[when.slot])
}

export function slotEnd(when: When): number {
  return slotStart(when) + SLOT_LENGTH[when.slot]
}

export function sameSlot(a: When, b: When): boolean {
  return a.day === b.day && a.slot === b.slot
}

/** True once a slot is over. */
export function isPast(state: GameState, when: When): boolean {
  return absolute(state.clock.day, state.clock.minute) >= slotEnd(when)
}

export function minutesUntil(state: GameState, when: When): number {
  return slotStart(when) - absolute(state.clock.day, state.clock.minute)
}

/** "Saturday night", or "today, evening", "tomorrow morning". */
export function formatWhen(state: GameState, when: When): string {
  const today = now(state).day
  if (when.day === today && when.slot === 'night') return 'tonight'
  const dayText = when.day === today ? 'today' : when.day === today + 1 ? 'tomorrow' : weekday(when.day)
  return `${dayText} ${when.slot}`
}

/** "Sat 2 · night" for compact lists. */
export function shortWhen(when: When): string {
  return `${weekday(when.day).slice(0, 3)} ${when.day} · ${when.slot}`
}

/** The next slot of a kind, starting from now (this one counts if it has not ended). */
export function nextSlot(state: GameState, slot: Slot, after = 0): When {
  const current = now(state)
  for (let day = current.day + after; day < current.day + after + 3; day++) {
    const when = { day, slot }
    if (!isPast(state, when) && (after > 0 || minutesUntil(state, when) >= -SLOT_LENGTH[slot])) return when
  }
  return { day: current.day + after + 1, slot }
}

export function isDaySlot(slot: Slot): boolean {
  return slot === 'morning' || slot === 'afternoon'
}

/** "Fri · afternoon" for the top bar. */
export function clockLabel(state: GameState): string {
  const when = now(state)
  return `${weekday(state.clock.day)} · ${when.slot}`
}

// Steady jobs: shifts on set weekdays in a set slot, paid per shift, with a
// weekly review that can bring a promotion or the sack.

import { SLOTS, isPast, now, sameSlot, slotStart, weekdayIndex, WEEKDAYS, type When } from './calendar'
import type { Employment, GameState } from './types'

/** People who could give the party a steady job. */
export function employers(state: GameState): string[] {
  return Object.values(state.actors).filter((actor) => actor.persona?.hiring && actor.kind === 'npc').map((actor) => actor.id)
}

export function jobFrom(state: GameState, employerId: string): Employment | undefined {
  return Object.values(state.jobs).find((job) => job.employerId === employerId)
}

/** "Mon, Tue, Wed mornings". */
export function scheduleText(days: number[], slot: string): string {
  const names = days.map((day) => WEEKDAYS[day].slice(0, 3))
  const label = days.length === 5 && days.every((day) => day < 5) ? 'Weekday' : names.join(', ')
  return `${label} ${slot}s`
}

export function shiftOn(job: Employment, day: number): When | null {
  if (!job.days.includes(weekdayIndex(day)) || day < job.hiredDay) return null
  const shift: When = { day, slot: job.slot }
  return slotStart(shift) < (job.hiredAt ?? 0) ? null : shift
}

/** The shift due right now at this place, if any. */
export function shiftNow(state: GameState): Employment | undefined {
  const current = now(state)
  return Object.values(state.jobs).find((job) => {
    const shift = shiftOn(job, current.day)
    return !!shift && sameSlot(shift, current) && !job.worked.includes(current.day) && job.placeId === state.currentLocationId
  })
}

/** The next shift of any job that has not happened yet. */
export function nextShift(state: GameState): { job: Employment; when: When } | null {
  const current = now(state)
  let best: { job: Employment; when: When } | null = null
  for (const job of Object.values(state.jobs)) {
    for (let day = current.day; day < current.day + 8; day++) {
      const shift = shiftOn(job, day)
      if (!shift || isPast(state, shift) || job.worked.includes(day)) continue
      if (!best || day < best.when.day || (day === best.when.day && SLOTS.indexOf(shift.slot) < SLOTS.indexOf(best.when.slot))) best = { job, when: shift }
      break
    }
  }
  return best
}

/** Shifts that have gone by without the party turning up. Pass a draft; returns the jobs and days missed. */
export function recordMissedShifts(state: GameState): { jobId: string; day: number }[] {
  const missed: { jobId: string; day: number }[] = []
  for (const job of Object.values(state.jobs)) {
    for (let day = job.hiredDay; day <= state.clock.day; day++) {
      const shift = shiftOn(job, day)
      if (!shift || job.worked.includes(day) || job.missed.includes(day) || !isPast(state, shift)) continue
      job.missed.push(day)
      missed.push({ jobId: job.id, day })
    }
  }
  return missed
}

/** The weekly review: sacked for missing two or more shifts in the last week, promoted for turning up to nearly all of them. */
export function weeklyReview(state: GameState, job: Employment): 'fired' | 'promoted' | 'kept' {
  const since = state.clock.day - 7
  const due = Array.from({ length: 7 }, (_, index) => since + index).filter((day) => day >= job.hiredDay && shiftOn(job, day) && day < state.clock.day)
  if (due.length === 0) return 'kept'
  const missed = job.missed.filter((day) => day >= since).length
  const worked = job.worked.filter((day) => day >= since).length
  if (missed >= 2) return 'fired'
  if (worked >= Math.max(2, due.length - 1) && job.rank < 4) return 'promoted'
  return 'kept'
}

export const RANK_TITLES = ['', '', 'Senior', 'Lead', 'Manager']

// Where the city's people are: businesses open and close, every open one has
// its staff, and in their free time people go where a real city's people would
// at that hour: a few at the gym in the morning and many after work, the pub
// shut in the morning and packed on a Saturday night, streets with passers-by.
// Worked out once an hour of game time for everyone at once.

import { buildingType } from './city'
import { weekdayIndex } from './calendar'
import type { GameState } from './types'

/** Days a kind of business is closed (0 = Monday). */
const CLOSED_DAYS: Record<string, number[]> = { office: [5, 6], college: [5, 6], library: [6], workshop: [6], furniture: [6] }

/** Is this kind of business open at all on this weekday (0 = Monday)? */
export function isOpenOnDay(type: string, weekday: number): boolean {
  return !CLOSED_DAYS[type]?.includes(weekday)
}

/** Is a place open at this moment? Homes and empty shops never are (they are not businesses). */
export function isOpen(type: string | undefined, day: number, minute: number): boolean {
  const kind = buildingType(type)
  if (!kind || kind.homes > 0 || type === 'empty') return false
  if (CLOSED_DAYS[type!]?.includes(weekdayIndex(day))) return false
  const [open, close] = kind.hours
  if (open === 0 && close === 24) return true
  const hour = minute / 60
  if (open < close) return hour >= open && hour < close
  // Past midnight: open from the evening into the small hours (of the next day too).
  return hour >= open || hour < close
}

/** When a closed business opens again, as a clock time. */
export function opensAt(type: string | undefined): string {
  const open = buildingType(type)?.hours[0] ?? 9
  return `${String(open).padStart(2, '0')}:00`
}

/** The shifts that keep a business staffed through its hours: one, two or three. */
export function shiftsFor(type: string): { from: number; to: number }[] {
  const kind = buildingType(type)
  if (!kind) return []
  const [open, close] = kind.hours
  if (open === 0 && close === 24) return [{ from: 7, to: 15 }, { from: 15, to: 23 }, { from: 23, to: 7 }]
  const span = ((close - open + 24) % 24) || 24
  if (span <= 10) return [{ from: open, to: close % 24 }]
  const middle = (open + Math.round(span / 2)) % 24
  return [{ from: open, to: middle }, { from: middle, to: close % 24 }]
}

/** How many staff a business needs on each shift. */
export function staffPerShift(type: string): number {
  return ['supermarket', 'store', 'college', 'clinic', 'police', 'club'].includes(type) ? 2 : 1
}

type Slot = 'morning' | 'afternoon' | 'evening' | 'night'
const slotOf = (hour: number): Slot => (hour >= 6 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 21 ? 'evening' : 'night')

/** Customers expected at a kind of place: [morning, afternoon, evening, night] on weekdays, then at weekends. */
const BUSY: Record<string, { week: [number, number, number, number]; weekend: [number, number, number, number] }> = {
  gym: { week: [2, 5, 4, 0], weekend: [3, 6, 3, 0] },
  pub: { week: [0, 1, 5, 6], weekend: [0, 3, 9, 10] },
  bar: { week: [0, 1, 4, 5], weekend: [0, 2, 8, 9] },
  club: { week: [0, 0, 2, 7], weekend: [0, 0, 4, 14] },
  cafe: { week: [4, 3, 0, 0], weekend: [5, 5, 0, 0] },
  diner: { week: [2, 4, 4, 1], weekend: [3, 5, 5, 2] },
  grocer: { week: [1, 2, 1, 0], weekend: [2, 2, 1, 0] },
  supermarket: { week: [3, 4, 4, 0], weekend: [5, 7, 3, 0] },
  store: { week: [1, 4, 2, 0], weekend: [3, 7, 2, 0] },
  furniture: { week: [0, 2, 1, 0], weekend: [2, 3, 0, 0] },
  cinema: { week: [0, 2, 6, 3], weekend: [0, 5, 9, 5] },
  theatre: { week: [0, 1, 6, 1], weekend: [0, 2, 9, 2] },
  library: { week: [2, 3, 1, 0], weekend: [2, 3, 0, 0] },
  bookshop: { week: [1, 2, 0, 0], weekend: [2, 3, 0, 0] },
  pharmacy: { week: [1, 2, 1, 0], weekend: [1, 1, 0, 0] },
  clinic: { week: [3, 3, 2, 1], weekend: [2, 2, 2, 2] },
  laundromat: { week: [1, 2, 2, 0], weekend: [2, 3, 1, 0] },
  hall: { week: [0, 1, 3, 0], weekend: [1, 2, 2, 0] },
  college: { week: [4, 4, 0, 0], weekend: [0, 0, 0, 0] },
}

/** Customers wanted at a place now, before a little variation. */
export function busyness(type: string | undefined, day: number, minute: number): number {
  const table = type ? BUSY[type] : undefined
  if (!table) return 0
  const weekend = weekdayIndex(day) >= 5 || (weekdayIndex(day) === 4 && minute >= 17 * 60)
  const index = ['morning', 'afternoon', 'evening', 'night'].indexOf(slotOf(minute / 60))
  return (weekend ? table.weekend : table.week)[index]
}

/** People passing along a street now. */
function passersBy(state: GameState, streetId: string, minute: number): number {
  const slot = slotOf(minute / 60)
  const nightlife = state.locations[streetId]?.district === 'Lantern Row'
  if (slot === 'night') return nightlife ? 3 : 1
  if (slot === 'evening') return nightlife ? 4 : 2
  return 2
}

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

const plans = new Map<string, Map<string, string | null>>()

/**
 * Where everyone with free time is this hour: filling the open places to how
 * busy they should be, their own district first, a few out on the streets,
 * the rest at home. `isFree` says who has free time now.
 */
export function freeTimePlan(state: GameState, isFree: (id: string) => boolean): Map<string, string | null> {
  const hour = Math.floor(state.clock.minute / 60)
  const key = `${state.campaignId}:${state.clock.day}:${hour}`
  const cached = plans.get(key)
  if (cached) return cached
  if (plans.size > 48) plans.clear()
  const free = Object.values(state.actors)
    .filter((actor) => actor.persona?.folk && isFree(actor.id))
    .sort((a, b) => hash(`${a.id}${key}`) - hash(`${b.id}${key}`))
  const plan = new Map<string, string | null>()
  const left = new Set(free.map((actor) => actor.id))
  const places = Object.values(state.locations)
    .map((location) => {
      const type = location.building?.type
      const open = location.building ? isOpen(type, state.clock.day, state.clock.minute) : false
      const base = location.grid ? passersBy(state, location.id, state.clock.minute) : open ? busyness(type, state.clock.day, state.clock.minute) : 0
      // A little variety: one more or one fewer than usual.
      const want = base > 0 ? Math.max(0, base + ((hash(`${location.id}${key}`) % 3) - 1)) : 0
      return { location, want }
    })
    .filter((entry) => entry.want > 0)
    .sort((a, b) => hash(`${a.location.id}${key}`) - hash(`${b.location.id}${key}`))
  for (const pass of [0, 1]) {
    for (const entry of places) {
      for (const actor of free) {
        if (entry.want <= 0) break
        if (!left.has(actor.id)) continue
        const homeDistrict = state.locations[actor.persona!.homeId ?? '']?.district
        // First pass: neighbours only. Second: anyone, to fill what is left.
        if (pass === 0 && homeDistrict !== entry.location.district) continue
        plan.set(actor.id, entry.location.id)
        left.delete(actor.id)
        entry.want -= 1
      }
    }
  }
  for (const id of left) plan.set(id, state.actors[id].persona?.homeId ?? null)
  plans.set(key, plan)
  return plan
}

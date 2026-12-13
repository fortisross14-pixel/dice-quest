// Doing things: sleeping, cooking, a film, a workout, a course. What is on offer
// depends on where you are (content/activities.ts); the effects on needs and
// skills are worked out here, never by the AI.

import { ACTIVITIES, type Activity } from '../content/activities'
import { atWork, playerHomes } from '../engine/city'
import { absolute } from '../engine/calendar'
import { addSkillPoints, changeNeeds, readingFun, tasteEffect } from '../engine/needs'
import { SKILLS } from '../engine/rules'
import { advanceClock, presentActors } from '../engine/state'
import type { GameState, SkillId } from '../engine/types'
import type { Play } from './play'
import { buyHome, collectRents, doNight, homePrice, LET_SHARE, letHome, nightHere, SALE_SHARE, sellHome } from './underground'
import { NIGHT_ACTIVITIES, type NightActivity } from '../content/underground'

export interface ActivityHere {
  activity: Activity
  /** Why it cannot be done now, if it cannot. */
  blocked?: string
}

/** Everything that can be done here, with a reason when something is missing. */
export function activitiesHere(state: GameState): ActivityHere[] {
  const here = state.locations[state.currentLocationId]
  const type = here.building?.type
  const home = playerHomes(state).has(here.id)
  const staffHere = presentActors(state).some((actor) => actor.persona?.workId === here.id && atWork(actor, state.clock.day, state.clock.minute))
  const items = new Set(state.party.inventory.map((item) => item.name.toLowerCase()))
  const out: ActivityHere[] = []
  for (const activity of ACTIVITIES) {
    const at = activity.at
    const fits = (at.home && home) || (type && at.types?.includes(type)) || at.places?.includes(here.id)
    if (!fits) continue
    let blocked: string | undefined
    if (activity.staff && !staffHere) blocked = 'Nobody is working here right now to teach you.'
    else if (activity.uses && ![...items].some((name) => name.startsWith(activity.uses!.item.toLowerCase()))) blocked = `You need ${/^[aeiou]/i.test(activity.uses.item) ? 'an' : 'a'} ${activity.uses.item.toLowerCase()}.`
    else if (state.party.money < activity.cost) blocked = `It costs $${activity.cost}.`
    out.push({ activity, ...(blocked ? { blocked } : {}) })
  }
  // A home to let: rent it here. Your own rented home: give it up.
  const rental = here.rental
  if (rental && !state.rentals?.[here.id]) {
    out.unshift({
      activity: { id: 'rent', label: `Rent this home: $${rental.weekly} a week`, hint: 'The first week now, then every Monday. Sleep, cook and live here; it shows as yours on the map.', at: {}, cost: rental.weekly, minutes: 15, words: /\b(rent (this|the) (place|flat|house|home)|move in|sign the lease)\b/, done: 'You sign, and the keys are yours.' },
      ...(state.party.money < rental.weekly ? { blocked: `The first week costs $${rental.weekly}.` } : {}),
    })
  }
  if (state.rentals?.[here.id]) {
    out.push({ activity: { id: 'move_out', label: 'Give up this home', hint: 'Hand back the keys. No more rent; your first room is still yours.', at: {}, cost: 0, minutes: 15, words: /\b(move out|give up (the|this) (lease|place|flat|house))\b/, done: 'You hand back the keys.' } })
  }
  // Buying, letting and selling: the homes on the market can be bought outright.
  const own = state.owned?.[here.id]
  if (rental && !own) {
    const price = homePrice(rental.weekly)
    out.push({
      activity: { id: 'buy_home', label: `Buy this home: $${price.toLocaleString('en-US')}`, hint: `Yours for good: no rent, and you can let it out for $${Math.round(rental.weekly * LET_SHARE)} a week or sell it later.`, at: {}, cost: 0, minutes: 60, words: /\b(buy (this|the) (place|flat|house|home)|make an offer)\b/, done: '' },
      ...(state.party.money < price ? { blocked: `You need $${price.toLocaleString('en-US')}.` } : {}),
    })
  }
  if (rental && own) {
    out.push(own.letOut
      ? { activity: { id: 'unlet_home', label: 'Stop letting it out and move back in', hint: 'No more rent coming in; the place is yours to live in again.', at: {}, cost: 0, minutes: 30, words: /\b(move back in|end the (let|tenancy))\b/, done: '' } }
      : { activity: { id: 'let_home', label: `Let it out: +$${Math.round(rental.weekly * LET_SHARE)} a week`, hint: 'An agent finds a tenant. Rent comes in every week; you can\'t sleep here while it\'s let.', at: {}, cost: 0, minutes: 30, words: /\b(let (it|this place) out|find a tenant|rent it out)\b/, done: '' } })
    out.push({ activity: { id: 'sell_home', label: `Sell it: $${Math.round(own.price * SALE_SHARE).toLocaleString('en-US')}`, hint: 'The agent and the lawyers take a tenth.', at: {}, cost: 0, minutes: 60, words: /\b(sell (this|the) (place|flat|house|home))\b/, done: '' } })
  }
  out.push(...nightHere(state))
  return out
}

/** Does it: pays, spends the time, and changes needs and skills. */
export async function doActivity(play: Play, id: string, skill?: SkillId): Promise<void> {
  const entry = activitiesHere(play.state).find((item) => item.activity.id === id)
  if (!entry) return play.system('You can\'t do that here.')
  if (entry.blocked) return play.system(entry.blocked)
  const activity = entry.activity
  if (activity.id === 'rent' || activity.id === 'move_out') return lease(play, activity.id === 'rent')
  if (activity.id === 'buy_home') return buyHome(play)
  if (activity.id === 'let_home' || activity.id === 'unlet_home') return letHome(play, activity.id === 'let_home')
  if (activity.id === 'sell_home') return sellHome(play)
  if (NIGHT_ACTIVITIES.some((night) => night.id === activity.id)) return doNight(play, activity as NightActivity)
  const chosen = activity.skills ? (skill && activity.skills.includes(skill) ? skill : activity.skills[0]) : undefined
  if (activity.cost) play.tool('change_money', { direction: 'lose', amount: activity.cost, reason: activity.label })
  if (activity.sleep) return sleep(play)
  let step: 'trained' | 'expert' | null = null
  play.update((draft) => {
    const player = draft.actors[draft.playerId]
    if (activity.uses?.consumed) {
      const item = draft.party.inventory.find((entry) => entry.name.toLowerCase().startsWith(activity.uses!.item.toLowerCase()))
      if (item) {
        item.quantity -= 1
        if (item.quantity <= 0) draft.party.inventory = draft.party.inventory.filter((entry) => entry !== item)
      }
    }
    advanceClock(draft, activity.minutes)
    const needs = { ...activity.needs }
    if (activity.reading) needs.fun = (needs.fun ?? 0) + readingFun(player, activity.reading)
    if (activity.kinds) {
      const taste = tasteEffect(player, activity.kinds, activity.minutes)
      needs.fun = (needs.fun ?? 0) + taste.fun
      needs.energy = (needs.energy ?? 0) + taste.energy
    }
    changeNeeds(player, needs)
    if (chosen && activity.points) step = addSkillPoints(player, chosen, activity.points)
  })
  play.narrate(activity.done)
  if (chosen && activity.points) {
    const progress = play.state.actors[play.state.playerId].skillPoints?.[chosen] ?? 0
    const chip = step === 'trained' ? `Now trained in ${SKILLS[chosen].name}!` : step === 'expert' ? `Expert in ${SKILLS[chosen].name}!` : `${SKILLS[chosen].name} +${activity.points} (${progress}/${progress >= 100 ? 250 : 100})`
    play.log({ kind: 'chips', chips: [{ tone: 'good', text: chip }] })
  }
}

/** Renting the home you are in, or giving it up. */
function lease(play: Play, take: boolean): void {
  const here = play.state.locations[play.state.currentLocationId]
  const weekly = here.rental?.weekly ?? 0
  if (take) {
    play.tool('change_money', { direction: 'lose', amount: weekly, reason: `First week's rent on ${here.name}` })
    play.update((draft) => {
      draft.rentals = { ...(draft.rentals ?? {}), [here.id]: { weekly, paidUntil: draft.clock.day + 7 } }
    })
    play.narrate(`You sign the lease. ${here.name} is yours, $${weekly} a week.`)
    play.log({ kind: 'chips', chips: [{ tone: 'good', text: `New home: ${here.name}` }] })
    return
  }
  play.update((draft) => {
    if (draft.rentals) delete draft.rentals[here.id]
  })
  play.narrate('You hand back the keys. The place feels like someone else\'s already.')
}

/** Rent falls due every week. Paid if you can; if you cannot, the locks are changed. Tenants pay you. */
export function payRent(play: Play): void {
  collectRents(play)
  for (const [id, lease] of Object.entries(play.state.rentals ?? {})) {
    if (play.state.clock.day < lease.paidUntil) continue
    const place = play.state.locations[id]
    if (play.state.party.money >= lease.weekly) {
      play.tool('change_money', { direction: 'lose', amount: lease.weekly, reason: `Rent on ${place.name}` })
      play.update((draft) => {
        draft.rentals![id].paidUntil += 7
      })
      play.system(`Rent paid on ${place.name}: $${lease.weekly}.`)
    } else {
      play.update((draft) => {
        delete draft.rentals![id]
      })
      play.system(`You could not pay the rent on ${place.name}. The landlord has changed the locks.`)
    }
  }
}

/** A night in your own bed: until seven, energy full, health and strain back. */
function sleep(play: Play): void {
  play.update((draft) => {
    const before = absolute(draft.clock.day, draft.clock.minute)
    const wake = draft.clock.minute < 7 * 60 ? absolute(draft.clock.day, 7 * 60) : absolute(draft.clock.day + 1, 7 * 60)
    advanceClock(draft, wake - before)
    const hours = (wake - before) / 60
    // Asleep you get hungry more slowly, and you neither miss company nor get bored.
    for (const id of draft.party.memberIds) {
      const member = draft.actors[id]
      member.hp = member.maxHp
      member.strain = member.maxStrain
    }
    draft.party.lastLongRestDay = draft.clock.day
    const player = draft.actors[draft.playerId]
    changeNeeds(player, { energy: 100, food: -Math.round(hours * 1.5) })
    draft.flags.needs_at = wake
  })
  play.narrate(ACTIVITIES.find((activity) => activity.id === 'sleep')!.done)
}

// Doing things: sleeping, cooking, a film, a workout, a course. What is on offer
// depends on where you are (content/activities.ts); the effects on needs and
// skills are worked out here, never by the AI.

import { ACTIVITIES, type Activity } from '../content/activities'
import { atWork } from '../engine/city'
import { absolute } from '../engine/calendar'
import { addSkillPoints, changeNeeds, readingFun } from '../engine/needs'
import { SKILLS } from '../engine/rules'
import { advanceClock, presentActors } from '../engine/state'
import type { GameState, SkillId } from '../engine/types'
import type { Play } from './play'

export interface ActivityHere {
  activity: Activity
  /** Why it cannot be done now, if it cannot. */
  blocked?: string
}

/** Everything that can be done here, with a reason when something is missing. */
export function activitiesHere(state: GameState): ActivityHere[] {
  const here = state.locations[state.currentLocationId]
  const type = here.building?.type
  const home = here.id === 'loc_home'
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
  return out
}

/** Does it: pays, spends the time, and changes needs and skills. */
export function doActivity(play: Play, id: string, skill?: SkillId): void {
  const entry = activitiesHere(play.state).find((item) => item.activity.id === id)
  if (!entry) return play.system('You can\'t do that here.')
  if (entry.blocked) return play.system(entry.blocked)
  const activity = entry.activity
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

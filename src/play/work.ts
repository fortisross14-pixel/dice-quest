// Steady jobs: being offered one, showing up for shifts, the pay, and the
// weekly review that can mean a promotion or the sack.

import { formatWhen, weekdayIndex } from '../engine/calendar'
import { DisplayName, relOf } from '../engine/people'
import type { Actor, Employment } from '../engine/types'
import { RANK_TITLES, jobFrom, recordMissedShifts, scheduleText, shiftNow, weeklyReview } from '../engine/work'
import { absolute } from '../engine/calendar'
import type { Play } from './play'
import { spec } from './resolve'
import { history, relShift, scaledPay } from './social'
import { giveXp, jot } from './world'

/** An employer mentions the job once they know and like the party a little. Returns true if they did. */
export function pitchJob(play: Play, person: Actor): boolean {
  const hiring = person.persona?.hiring
  if (!hiring || hiring.offered || jobFrom(play.state, person.id)) return false
  if ((person.persona?.talks ?? 0) < 1 || relOf(person).personal < 40) return false
  const place = play.state.locations[hiring.placeId].name
  play.speech(DisplayName(person), `"You looking for work? I need someone for ${hiring.title.toLowerCase()}: ${scheduleText(hiring.days, hiring.slot).toLowerCase()} at ${place}, $${hiring.pay} a shift. Interested?"`)
  play.update((draft) => {
    draft.actors[person.id].persona!.hiring!.offered = true
  })
  history(play, person.id, `Offered you steady work: ${hiring.title}, ${scheduleText(hiring.days, hiring.slot).toLowerCase()}, $${hiring.pay} a shift.`)
  return true
}

/** Takes a steady job. If it was not offered, asking for it is a roll. */
export async function takeJob(play: Play, actorId: string, person: Actor): Promise<void> {
  const hiring = person.persona?.hiring
  if (!hiring) return play.speech(DisplayName(person), '"I\'m not hiring, sorry."')
  if (jobFrom(play.state, person.id)) return play.system('You already work for them.')
  if (!hiring.offered) {
    const result = await play.check(spec(actorId, 'persuasion', relOf(person).personal >= 50 ? 'easy' : 'moderate', 'Ask for the job', person.id))
    if (!result.success) return play.speech(DisplayName(person), '"I\'ll think about it. Come back when I know you better."')
  }
  const id = `job_${person.id.replace(/^npc_/, '')}`
  const job: Employment = {
    id, employerId: person.id, title: hiring.title, placeId: hiring.placeId, days: hiring.days, slot: hiring.slot, pay: hiring.pay,
    skill: hiring.skill, rank: 1, worked: [], missed: [], hiredDay: play.state.clock.day,
    hiredAt: absolute(play.state.clock.day, play.state.clock.minute),
  }
  play.update((draft) => {
    draft.jobs[id] = job
  })
  play.speech(DisplayName(person), `"Good. ${scheduleText(hiring.days, hiring.slot)}, ${play.state.locations[hiring.placeId].name}. Miss two in a week and we're done."`)
  play.log({ kind: 'chips', chips: [{ tone: 'good', text: `New job: ${hiring.title}` }] })
  relShift(play, person.id, 'business', 15)
  history(play, person.id, `Hired you: ${hiring.title}.`)
  jot(play, `${person.name} hired you: ${hiring.title.toLowerCase()}.`)
}

/** Works the shift due now. Returns false if there is none here. */
export async function workShift(play: Play, actorId: string): Promise<boolean> {
  const job = shiftNow(play.state)
  if (!job) return false
  const result = await play.check(spec(actorId, job.skill, 'moderate', `Work your shift: ${job.title.toLowerCase()}`))
  const base = Math.round(job.pay * (1 + 0.25 * (job.rank - 1)))
  const pay = result.success ? scaledPay(base, result.total - result.target) : Math.round(base / 2)
  play.update((draft) => {
    draft.jobs[job.id].worked.push(draft.clock.minute < 6 * 60 ? draft.clock.day - 1 : draft.clock.day)
  })
  play.tool('advance_time', { minutes: 240 })
  play.narrate(result.success ? 'A long shift, done well. Your boss notices.' : 'A long shift. You get through it, just about.')
  play.tool('change_money', { direction: 'gain', amount: pay, reason: job.title })
  relShift(play, job.employerId, 'business', result.success ? 4 : -2, true)
  if (result.success) giveXp(play, 1)
  return true
}

/** Missed shifts, noticed as their slot passes. */
export function checkShifts(play: Play): void {
  let missed: { jobId: string; day: number }[] = []
  play.update((draft) => {
    missed = recordMissedShifts(draft)
  })
  for (const entry of missed) {
    const job = play.state.jobs[entry.jobId]
    if (!job) continue
    play.system(`You missed your shift: ${job.title.toLowerCase()}.`)
    relShift(play, job.employerId, 'business', -10)
    history(play, job.employerId, `You missed a shift (day ${entry.day}).`)
  }
}

/** Mondays: each job's weekly review. */
export function reviews(play: Play): void {
  if (weekdayIndex(play.state.clock.day) !== 0) return
  for (const job of Object.values(play.state.jobs)) {
    const outcome = weeklyReview(play.state, job)
    const boss = play.state.actors[job.employerId]
    if (outcome === 'fired') {
      play.update((draft) => {
        delete draft.jobs[job.id]
      })
      play.narrate(`${boss.name} lets you go: "You weren't there when I needed you." The ${job.title.toLowerCase()} job is gone.`)
      relShift(play, boss.id, 'personal', -10)
      history(play, boss.id, 'Fired you for missing shifts.')
      jot(play, `${boss.name} fired you.`)
    } else if (outcome === 'promoted') {
      const title = `${RANK_TITLES[job.rank + 1]} ${job.title.toLowerCase()}`.trim()
      play.update((draft) => {
        draft.jobs[job.id].rank += 1
      })
      play.narrate(`${boss.name} pulls you aside: "You've been reliable. That's rare. More money, more responsibility." You're now ${title}.`)
      play.log({ kind: 'chips', chips: [{ tone: 'good', text: `Promoted: pay +25%` }] })
      history(play, boss.id, `Promoted you (${title}).`)
      jot(play, `${boss.name} promoted you.`)
    }
  }
}

export function nextShiftText(play: Play, job: Employment): string {
  return formatWhen(play.state, { day: job.hiredDay, slot: job.slot })
}

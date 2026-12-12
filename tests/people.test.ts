import { describe, expect, it } from 'vitest'
import { formatWhen, nextSlot, now, slotAt, weekday } from '../src/engine/calendar'
import { changeRel, romanticallyOpen } from '../src/engine/people'
import type { Intent } from '../src/engine/intent'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter, interpretByKeywords } from '../src/interp/keyword'
import { runTurn, type TurnInput } from '../src/play/turn'
import { recordingUi, townGame } from './helpers'

const ctx = () => ({ ui: recordingUi(), interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = async (state: GameState, input: TurnInput) => structuredClone(await runTurn(state, input, ctx()))
const say = (to: string, extra: Partial<Intent & { kind: 'say' }> = {}): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: { kind: 'say', to, tone: 'ask', line: 'Hi', ...extra } })

function beside(state: GameState, id: string): GameState {
  state.actors[id].locationId = state.currentLocationId
  state.actors[id].pos = { x: 11, y: 9 }
  state.actors[id].persona!.home = state.currentLocationId
  return state
}

describe('the calendar', () => {
  it('day 1 is a Friday afternoon, and the small hours belong to the night before', () => {
    const state = townGame()
    expect(weekday(1)).toBe('Friday')
    expect(now(state)).toEqual({ day: 1, slot: 'afternoon' })
    expect(slotAt(2, 3 * 60)).toEqual({ day: 1, slot: 'night' })
    expect(formatWhen(state, nextSlot(state, 'night'))).toBe('tonight')
    expect(formatWhen(state, { day: 2, slot: 'morning' })).toBe('tomorrow morning')
  })
})

describe('getting to know people', () => {
  it('asking what someone does goes in their file, and so does how you met', async () => {
    let state = townGame(5)
    const id = Object.values(state.actors).find((actor) => actor.persona?.profile)!.id
    state = beside(state, id)
    state = await turn(state, say(id, { topic: 'name', asksName: true }))
    state = await turn(state, say(id, { topic: 'job' }))
    const persona = state.actors[id].persona!
    expect(persona.known!.job).toBe(true)
    expect(persona.history![0].text).toMatch(/^First met at/)
    expect(persona.rel!.personal).toBeGreaterThan(0)
    expect(interpretByKeywords(state, `${state.actors[id].name.split(' ')[0]}, what do you do for a living?`)).toMatchObject({ kind: 'say', topic: 'job' })
  })

  it('hearsay lands in the file of the person talked about, with what it reveals', async () => {
    let state = townGame(5)
    const driver = Object.values(state.actors).find((actor) => actor.persona?.profile?.traits.includes('treacherous') && actor.persona.profile.social === 'open')!
    const teacher = Object.values(state.actors).find((actor) => actor.persona?.gossip.some((entry) => entry.about === driver.id && entry.reveals === 'treacherous'))!
    state = beside(beside(state, driver.id), teacher.id)
    state = await turn(state, say(driver.id))
    state = await turn(state, say(teacher.id, { about: driver.id }))
    const persona = state.actors[driver.id].persona!
    expect(persona.hearsay![0].from).toBe(teacher.id)
    expect(persona.known!.traits).toContain('treacherous')
  })

  it('the friendly one robs you once you trust them, unless you heard in time', async () => {
    let robbed = false
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      let state = townGame(seed)
      const driver = Object.values(state.actors).find((actor) => actor.persona?.profile?.traits.includes('treacherous') && actor.persona.profile.social === 'open')!
      changeRel(state.actors[driver.id], 'personal', 40)
      state.party.money = 300
      for (let day = 2; day <= 6 && !robbed; day++) {
        state.clock = { day, minute: 9 * 60 }
        state = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'action', verb: 'wait' } })
        if (state.party.money < 300) {
          robbed = true
          expect(state.actors[driver.id].persona!.known!.traits).toContain('treacherous')
          expect(state.actors[driver.id].persona!.history!.at(-1)!.text).toMatch(/disappeared/)
        }
      }
    }
    expect(robbed).toBe(true)
  })

  it('a straight man is not interested in a man; a bi woman might be', () => {
    const state = townGame(5)
    const player = { ...state.actors.pc, gender: 'man' as const }
    const npc = Object.values(state.actors).find((actor) => actor.persona?.profile)!
    npc.persona!.profile!.gender = 'man'
    npc.persona!.profile!.orientation = 'straight'
    expect(romanticallyOpen(npc, player)).toBe(false)
    npc.persona!.profile!.gender = 'woman'
    npc.persona!.profile!.orientation = 'bi'
    expect(romanticallyOpen(npc, player)).toBe(true)
  })
})

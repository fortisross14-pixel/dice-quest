import { describe, expect, it } from 'vitest'
import type { Intent } from '../src/engine/intent'
import { arriveParty } from '../src/engine/map'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter } from '../src/interp/keyword'
import { activitiesHere } from '../src/play/activities'
import { runTurn, type TurnInput } from '../src/play/turn'
import { homePrice } from '../src/play/underground'
import { recordingUi, townGame } from './helpers'

const ctx = (ui = recordingUi()) => ({ ui, interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = async (state: GameState, input: TurnInput) => structuredClone(await runTurn(state, input, ctx()))
const act = (intent: Partial<Intent & { kind: 'action' }>): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: { kind: 'action', verb: 'wait', ...intent } as Intent })

function goTo(state: GameState, locationId: string): GameState {
  state.currentLocationId = locationId
  state.locations[locationId].visited = true
  arriveParty(state, null)
  return state
}

function placeOf(state: GameState, type: string): string {
  return Object.values(state.locations).find((place) => place.building?.type === type)!.id
}

/** Fights on until it is over, the enemies weakened so it does not take all day. */
async function fightItOut(state: GameState): Promise<GameState> {
  for (let round = 0; round < 40 && state.combat; round++) {
    for (const id of state.combat.enemies) state.actors[id].hp = Math.min(state.actors[id].hp, 1)
    const target = state.combat.enemies.find((id) => state.actors[id].hp > 0)!
    state = await turn(state, { kind: 'combat', action: { type: 'attack', target } })
    if (state.combat) state = await turn(state, { kind: 'combat', action: { type: 'end' } })
  }
  return state
}

describe('the city after dark', () => {
  it('keeps the pit shut to strangers, and opens it to someone vouched for', () => {
    let state = townGame(5)
    state = goTo(state, placeOf(state, 'warehouse'))
    state.clock = { day: 1, minute: 23 * 60 }
    const pit = activitiesHere(state).find((entry) => entry.activity.id === 'pit_fight')!
    expect(pit.blocked).toMatch(/vouch/)
    state.actors.pc.trained.push('streetwise')
    expect(activitiesHere(state).find((entry) => entry.activity.id === 'pit_fight')!.blocked).toBeUndefined()
    // In the day it is not there at all.
    state.clock.minute = 14 * 60
    expect(activitiesHere(state).some((entry) => entry.activity.id === 'pit_fight')).toBe(false)
  })

  it('pays the purse for a pit fight won, and nobody watching minds', async () => {
    let state = townGame(5)
    state = goTo(state, placeOf(state, 'warehouse'))
    state.clock = { day: 1, minute: 23 * 60 }
    state.actors.pc.trained.push('streetwise')
    const before = state.party.money
    state = await turn(state, act({ verb: 'activity', item: 'pit_fight' }))
    expect(state.combat).not.toBeNull()
    expect(state.bout?.kind).toBe('pit')
    state = await fightItOut(state)
    expect(state.combat).toBeNull()
    expect(state.bout).toBeNull()
    if (state.actors.pc.hp > 0 && state.flags.pit_wins) expect(state.party.money).toBe(before + 200)
    else expect(state.party.money).toBe(before)
  })

  it('runs a Saturday boxing tournament at the gym', () => {
    let state = townGame(5)
    state = goTo(state, placeOf(state, 'gym'))
    state.clock = { day: 2, minute: 15 * 60 }
    expect(activitiesHere(state).find((entry) => entry.activity.id === 'boxing_bout')!.blocked).toBeUndefined()
    state.clock = { day: 3, minute: 15 * 60 }
    expect(activitiesHere(state).find((entry) => entry.activity.id === 'boxing_bout')!.blocked).toMatch(/Only Sat/)
  })

  it('door work pays, or turns into a fight that pays more', async () => {
    let state = townGame(6)
    state = goTo(state, placeOf(state, 'club'))
    state.clock = { day: 1, minute: 21 * 60 + 30 }
    const before = state.party.money
    state = await turn(state, act({ verb: 'activity', item: 'door_shift' }))
    if (state.combat) {
      expect(state.bout?.kind).toBe('job')
      state = await fightItOut(state)
    }
    expect(state.combat).toBeNull()
    const told = state.log.map((block) => ('text' in block ? block.text : '')).join(' ')
    if (/No pay tonight/.test(told)) expect(state.bout).toBeNull()
    else expect(state.party.money).toBeGreaterThanOrEqual(before + 80)
  })

  it('can get you mugged alone on a night street, and handing it over costs half', async () => {
    let state = townGame(7)
    const street = Object.values(state.locations).find((place) => place.grid && place.district === 'Ropewalk')!
    state.clock = { day: 1, minute: 23 * 60 }
    state.party.money = 100
    let mugged = false
    for (let attempt = 0; attempt < 30 && !mugged; attempt++) {
      state = goTo(state, Object.values(state.locations).find((place) => place.grid && place.id !== street.id && place.district !== 'Ropewalk')!.id)
      delete state.flags[`mugged_${street.id}_${state.clock.day}`]
      state.flags.recovered_day = state.clock.day
      state = await turn(state, { kind: 'travel', locationId: street.id })
      mugged = state.encounter?.kind === 'mugging'
    }
    expect(mugged).toBe(true)
    state = await turn(state, act({ verb: 'comply' }))
    expect(state.encounter).toBeNull()
    expect(state.party.money).toBe(50)
  })
})

describe('owning homes', () => {
  it('buy, let out for weekly income, and sell', async () => {
    let state = townGame(3)
    const flat = Object.values(state.locations).find((place) => place.rental && place.district === 'Ropewalk')!
    state = goTo(state, flat.id)
    const price = homePrice(flat.rental!.weekly)
    state.party.money = price + 100
    state = await turn(state, act({ verb: 'activity', item: 'buy_home' }))
    expect(state.owned?.[flat.id]?.price).toBe(price)
    expect(state.party.money).toBe(100)
    state = await turn(state, act({ verb: 'activity', item: 'let_home' }))
    expect(state.owned![flat.id].letOut).toBe(true)
    // A week on, the tenant pays.
    const money = state.party.money
    state.clock = { day: state.owned![flat.id].nextIncome, minute: 9 * 60 }
    state = await turn(state, act({ verb: 'wait' }))
    expect(state.party.money).toBe(money + Math.round(flat.rental!.weekly * 0.9))
    state = await turn(state, act({ verb: 'activity', item: 'sell_home' }))
    expect(state.owned?.[flat.id]).toBeUndefined()
    expect(state.party.money).toBe(money + Math.round(flat.rental!.weekly * 0.9) + Math.round(price * 0.9))
  })
})

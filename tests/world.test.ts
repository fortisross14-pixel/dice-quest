import { describe, expect, it } from 'vitest'
import type { Intent } from '../src/engine/intent'
import type { GameState } from '../src/engine/types'
import { HEAT_PATROL, gainXp, shiftFaction } from '../src/engine/world'
import { KeywordInterpreter, interpretByKeywords } from '../src/interp/keyword'
import { runTurn, type TurnInput } from '../src/play/turn'
import { shopHere } from '../src/play/world'
import { recordingUi, townGame } from './helpers'

const ctx = (ui = recordingUi()) => ({ ui, interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
/** Plays a turn and returns a copy the test can change. */
const turn = async (state: GameState, input: TurnInput, ui = recordingUi()) => structuredClone(await runTurn(state, input, ctx(ui)))
const act = (intent: Intent): TurnInput => ({ kind: 'intent', actorId: 'pc', intent })

describe('heat', () => {
  it('rises when you start trouble, and cools a point a day', async () => {
    let state = townGame(2)
    const victim = Object.values(state.actors).find((actor) => actor.kind === 'npc' && actor.locationId === state.currentLocationId)
      ?? Object.values(state.actors).find((actor) => actor.kind === 'npc')!
    victim.locationId = state.currentLocationId
    victim.pos = { x: 11, y: 9 }
    state.actors.pc.pos = { x: 10, y: 9 }
    state = await turn(state, act({ kind: 'action', verb: 'attack', target: victim.id }))
    expect(state.heat.Ropewalk).toBeGreaterThanOrEqual(2)
    const before = state.heat.Ropewalk
    state.combat = null
    state.clock = { day: 3, minute: 9 * 60 }
    state = await turn(state, act({ kind: 'action', verb: 'wait' }))
    expect(state.heat.Ropewalk).toBe(Math.max(0, before - 2))
  })

  it('high heat brings the police; going along means a night in the cells and a fine', async () => {
    let state = townGame(2)
    state.heat.Ropewalk = HEAT_PATROL
    state = await turn(state, act({ kind: 'action', verb: 'go', target: 'loc_stopped_clock' }))
    expect(state.encounter?.kind).toBe('police')
    expect(state.choices.map((choice) => choice.label)).toEqual(['Talk your way out of it', 'Go along with it', 'Run for it'])
    // Anything else waits for an answer.
    const waiting = await turn(state, act({ kind: 'action', verb: 'examine' }))
    expect(waiting.encounter).not.toBeNull()
    const money = state.party.money
    expect(interpretByKeywords(state, 'I put my hands up and go quietly')).toMatchObject({ verb: 'comply' })
    state = await turn(state, act({ kind: 'action', verb: 'comply' }))
    expect(state.encounter).toBeNull()
    expect(state.currentLocationId).toBe('loc_clocktower_square')
    expect(state.clock).toMatchObject({ day: 2, minute: 8 * 60 })
    expect(state.party.money).toBeLessThan(money)
    expect(state.heat.Ropewalk).toBeLessThanOrEqual(2)
    expect(state.journal.map((entry) => entry.text).join(' ')).toContain('arrested')
  })

  it('talking your way out either works or ends in the cells; it never leaves you stuck', async () => {
    for (const seed of [1, 2, 3, 4]) {
      let state = townGame(seed)
      state.heat.Ropewalk = HEAT_PATROL + 1
      state = await turn(state, act({ kind: 'action', verb: 'go', target: 'loc_stopped_clock' }))
      const officer = state.encounter!.officers[0]
      state = await turn(state, act({ kind: 'say', to: officer, tone: 'persuade', line: 'Officer, I just got here.' }))
      expect(state.encounter).toBeNull()
    }
  })
})

describe('factions', () => {
  it('hitting one of theirs turns them, and their people, against you', async () => {
    let state = townGame(2)
    const member = Object.values(state.actors).find((actor) => actor.faction === 'tallymen')!
    const other = Object.values(state.actors).find((actor) => actor.faction === 'tallymen' && actor.id !== member.id)!
    const otherBefore = other.attitude
    member.locationId = state.currentLocationId
    member.pos = { x: 11, y: 9 }
    state.actors.pc.pos = { x: 10, y: 9 }
    state = await turn(state, act({ kind: 'action', verb: 'attack', target: member.id }))
    expect(state.factions.tallymen.standing).toBe(-1)
    expect(state.actors[other.id].attitude).toBe(Math.max(-2, otherBefore - 1))
  })

  it('their plans move on day by day, and you hear about it', async () => {
    let state = townGame(2)
    for (let day = 2; day <= 12; day++) {
      state.clock = { day, minute: 9 * 60 }
      state = await turn(state, act({ kind: 'action', verb: 'wait' }))
    }
    const clocks = Object.values(state.factions).map((entry) => entry.clock)
    expect(clocks.some((clock) => clock >= 2)).toBe(true)
    expect(state.log.some((block) => block.kind === 'narration' && block.text.startsWith('Word on the street'))).toBe(true)
    expect(shiftFaction(state, 'bureau', 9)).toBe(3)
  })
})

describe('levels', () => {
  it('experience brings levels, health and choices', () => {
    const state = townGame(2)
    const before = state.actors.pc.maxHp
    expect(gainXp(state, 9)).toEqual([])
    expect(gainXp(state, 20)).toEqual([2, 3])
    expect(state.actors.pc.level).toBe(3)
    expect(state.actors.pc.maxHp).toBeGreaterThan(before)
    expect(state.actors.pc.pendingTalents).toBe(2)
    expect(state.actors.pc.pendingSkills).toBe(1)
  })
})

describe('shops', () => {
  it('food heals on the spot; a gun only comes from a criminal who likes you', async () => {
    let state = townGame(2)
    state.actors.pc.hp = 3
    expect(shopHere(state).map((item) => item.name)).toContain('Bowl of noodles')
    expect(shopHere(state).map((item) => item.name)).not.toContain('Pistol')
    state = await turn(state, act({ kind: 'action', verb: 'buy', item: 'noodles' }))
    expect(state.actors.pc.hp).toBe(6)
    expect(state.party.money).toBe(120 - 8)

    const crook = Object.values(state.actors).find((actor) => actor.persona?.standing === 'criminal')!
    crook.locationId = state.currentLocationId
    crook.pos = { x: 11, y: 9 }
    crook.attitude = 1
    state.party.money = 400
    expect(interpretByKeywords(state, 'buy a pistol')).toMatchObject({ verb: 'buy', item: 'pistol' })
    state = await turn(state, act({ kind: 'action', verb: 'buy', item: 'pistol' }))
    expect(state.party.inventory.map((item) => item.name)).toContain('Pistol')
    expect(state.party.money).toBe(50)
  })
})

describe('the journal', () => {
  it('keeps a day-by-day story', async () => {
    const state = await turn(townGame(2), { kind: 'begin' })
    expect(state.journal[0]).toMatchObject({ day: 1 })
    expect(state.journal[0].text).toContain('You arrived in Saint Corvin.')
  })
})

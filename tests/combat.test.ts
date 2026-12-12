import { describe, expect, it } from 'vitest'
import { SPEED, WEAPONS, coverBonus, hitChance, inReach, lineOfSight, openCombat, reachable, weaponOf } from '../src/engine/combat'
import { approachTile, distance } from '../src/engine/map'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter } from '../src/interp/keyword'
import { runTurn, type TurnInput } from '../src/play/turn'
import { newGame, recordingUi } from './helpers'

const ctx = (ui = recordingUi()) => ({ ui, interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = (state: GameState, input: TurnInput, ui = recordingUi()) => runTurn(state, input, ctx(ui))
const attackPike: TurnInput = { kind: 'intent', actorId: 'pc', intent: { kind: 'action', verb: 'attack', target: 'npc_desmond_pike' } }

function besidePike(seed = 12345): GameState {
  const state = newGame(0, seed)
  state.actors.pc.pos = approachTile(state, 'pc', state.actors.npc_desmond_pike.pos!, 1)
  return state
}

describe('fight rules', () => {
  const state = newGame()
  const bar = state.locations.loc_stopped_clock

  it('walls block sight, open floor does not', () => {
    expect(lineOfSight(bar, { x: 2, y: 5 }, { x: 8, y: 5 })).toBe(true)
    expect(lineOfSight(bar, { x: 8, y: 3 }, { x: 11, y: 3 })).toBe(false)
  })

  it('tables give cover against shots, not against fists', () => {
    expect(coverBonus(bar, { x: 2, y: 11 }, { x: 2, y: 6 })).toBe(2)
    expect(coverBonus(bar, { x: 2, y: 7 }, { x: 2, y: 6 })).toBe(0)
  })

  it('moves at most six tiles, around people and furniture', () => {
    const options = [...reachable(state, 'pc', SPEED).values()]
    expect(options.length).toBeGreaterThan(10)
    expect(options.every((option) => option.cost <= SPEED)).toBe(true)
    expect(options.some((option) => Object.values(state.actors).some((actor) => actor.id !== 'pc' && actor.locationId === state.currentLocationId && actor.pos?.x === option.point.x && actor.pos?.y === option.point.y))).toBe(false)
  })

  it('finds the weapon the player carries', () => {
    const armed = structuredClone(state)
    armed.party.inventory.push({ id: 'item_revolver', name: 'Old revolver', description: '', quantity: 1 })
    expect(weaponOf(armed, armed.actors.pc)).toBe('pistol')
    expect(WEAPONS.pistol.range).toBeGreaterThan(1)
    expect(weaponOf(state, state.actors.pc)).toBe('fists')
  })

  it('needs to be next to someone to punch them', () => {
    const close = besidePike()
    expect(inReach(close, close.actors.pc, close.actors.npc_desmond_pike)).toBe(true)
    expect(inReach(state, state.actors.pc, state.actors.npc_desmond_pike)).toBe(distance(state.actors.pc.pos!, state.actors.npc_desmond_pike.pos!) <= 1)
    const chance = hitChance(close, close.actors.pc, close.actors.npc_desmond_pike)
    expect(chance).toBeGreaterThanOrEqual(5)
    expect(chance).toBeLessThanOrEqual(95)
  })
})

describe('a fight, start to finish', () => {
  it('always ends: won, lost, or someone gives up, and the story goes on', async () => {
    const endings = new Set<string>()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      let state = await turn(besidePike(seed), attackPike)
      // A fight can be over on the first blow (a lucky hit, or he gives up at once).
      expect(state.log.some((block) => block.kind === 'roll')).toBe(true)
      for (let round = 0; round < 40 && state.combat; round++) {
        const pike = state.actors.npc_desmond_pike
        const canHit = state.combat && !state.combat.acted && pike.hp > 0 && state.combat.enemies.includes(pike.id)
        state = await turn(state, canHit ? attackPike : { kind: 'combat', action: { type: 'end' } })
      }
      expect(state.combat).toBeNull()
      const pike = state.actors.npc_desmond_pike
      if (state.currentLocationId === 'loc_home') {
        endings.add('lost')
        expect(state.clock.minute).toBe(8 * 60)
        expect(state.actors.pc.hp).toBeGreaterThan(0)
      } else if (pike.hp === 0) endings.add('won')
      else endings.add('gave up')
      // Every roll in the story is there to read.
      expect(state.log.some((block) => block.kind === 'roll')).toBe(true)
    }
    expect(endings.size).toBeGreaterThanOrEqual(2)
  })

  it('enemies come to you', async () => {
    const state = newGame(0, 3)
    state.actors.pc.pos = { x: 2, y: 11 }
    let after = await turn(state, attackPike)
    if (after.combat && !after.combat.acted) after = await turn(after, { kind: 'combat', action: { type: 'end' } })
    after = after.combat ? await turn(after, { kind: 'combat', action: { type: 'end' } }) : after
    const pike = after.actors.npc_desmond_pike
    if (after.combat && pike.pos) expect(distance(pike.pos, after.actors.pc.pos!)).toBeLessThan(distance(state.actors.npc_desmond_pike.pos!, state.actors.pc.pos!))
  })

  it('you can run for the door', async () => {
    const state = newGame(0, 5)
    const door = state.locations.loc_stopped_clock.map.exits.loc_tallow_street
    state.actors.pc.pos = approachTile(state, 'pc', door, 1)
    openCombat(state, ['npc_desmond_pike'], 'pc')
    let after = state
    for (let tries = 0; tries < 8 && after.combat; tries++) {
      after = await turn(after, { kind: 'combat', action: { type: 'flee' } })
      if (after.combat && after.currentLocationId === 'loc_stopped_clock') after = await turn(after, { kind: 'combat', action: { type: 'end' } })
    }
    expect(after.combat).toBeNull()
  })

  it('in a fight, the turn waits for you; outside it, no suggested actions clutter the bar', async () => {
    const state = await turn(besidePike(), attackPike)
    expect(state.combat!.order[state.combat!.turn]).toBe('pc')
    expect(state.choices).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { energyRate, fullTemperament, tasteEffect } from '../src/engine/needs'
import { relOf, romanticallyOpen } from '../src/engine/people'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter } from '../src/interp/keyword'
import { doActivity } from '../src/play/activities'
import { Play } from '../src/play/play'
import { runTurn } from '../src/play/turn'
import { recordingUi, townGame } from './helpers'

const ctx = () => ({ ui: recordingUi(), interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })

describe('temperament', () => {
  it('older characters get every choice filled in', () => {
    const state = townGame()
    const player = state.actors[state.playerId]
    const full = fullTemperament({ attributes: player.attributes, temperament: { social: 'loner', reading: 'loves' } })
    expect(full.social).toBe('loner')
    expect(['active', 'balanced', 'lazy']).toContain(full.pace)
    expect(full.hours).toBe('either')
  })

  it('exercise is fun for the active and a chore for the lazy; the sofa the other way round', () => {
    const attributes = townGame().actors.pc.attributes
    const active = { attributes, temperament: { social: 'balanced' as const, reading: 'neutral' as const, pace: 'active' as const } }
    const lazy = { attributes, temperament: { social: 'balanced' as const, reading: 'neutral' as const, pace: 'lazy' as const } }
    expect(tasteEffect(active, ['exercise'], 60).fun).toBeGreaterThan(0)
    expect(tasteEffect(lazy, ['exercise'], 60).fun).toBeLessThan(0)
    expect(tasteEffect(lazy, ['exercise'], 60).energy).toBeLessThan(0)
    expect(tasteEffect(lazy, ['lounge'], 60).fun).toBeGreaterThan(0)
    expect(tasteEffect(active, ['lounge'], 60).fun).toBeLessThan(0)
  })

  it('night owls tire slowly late at night, early birds fast', () => {
    const attributes = townGame().actors.pc.attributes
    const owl = { attributes, temperament: { social: 'balanced' as const, reading: 'neutral' as const, hours: 'owl' as const } }
    const lark = { attributes, temperament: { social: 'balanced' as const, reading: 'neutral' as const, hours: 'lark' as const } }
    expect(energyRate(owl, 23 * 60)).toBeLessThan(1)
    expect(energyRate(lark, 23 * 60)).toBeGreaterThan(1)
    expect(energyRate(lark, 7 * 60)).toBeLessThan(1)
  })

  it('watching TV is more fun for a lazy person than an active one', async () => {
    const funAfter = async (pace: 'active' | 'lazy') => {
      const state = townGame()
      state.actors.pc.temperament = { social: 'balanced', reading: 'neutral', pace }
      state.actors.pc.needs = { food: 50, energy: 50, social: 50, fun: 40 }
      state.currentLocationId = 'loc_home'
      const play = new Play(state, recordingUi())
      await doActivity(play, 'tv')
      return play.state.actors.pc.needs!.fun
    }
    expect(await funAfter('lazy')).toBeGreaterThan(await funAfter('active'))
  })
})

describe('being turned down', () => {
  it('a failed flirt costs friendship and romance, and they do not change the subject', async () => {
    let checked = 0
    for (let seed = 1; seed < 60 && checked < 3; seed++) {
      const state: GameState = townGame(seed)
      const player = state.actors[state.playerId]
      const person = Object.values(state.actors).find((actor) => actor.persona?.profile && actor.id !== state.playerId && romanticallyOpen(actor, player))
      if (!person) continue
      person.locationId = state.currentLocationId
      person.pos = { x: 11, y: 9 }
      person.persona!.talks = 3
      person.persona!.rel = { personal: 50, business: 10, romantic: 30 }
      const before = relOf(person)
      const next = await runTurn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'say', to: person.id, tone: 'flirt', line: 'You look lovely', request: 'flirt' } }, ctx())
      const roll = next.log.findLast((block) => block.kind === 'roll')
      if (!roll || roll.kind !== 'roll' || roll.result.success) continue
      checked += 1
      const after = relOf(next.actors[person.id])
      expect(after.personal).toBeLessThan(before.personal)
      expect(after.romantic).toBeLessThan(before.romantic)
      const said = next.log.filter((block) => block.kind === 'speech' && block.speakerId === person.id)
      expect(said).toHaveLength(1)
      expect(next.log.some((block) => block.kind === 'system' && block.text.startsWith('Offer:'))).toBe(false)
    }
    expect(checked).toBeGreaterThan(0)
  })
})

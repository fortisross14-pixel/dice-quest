import { describe, expect, it } from 'vitest'
import { PREMADES } from '../src/content/world'
import { repairSheet, sheetLimits, validateSheet } from '../src/engine/character'
import { gradeCheck, previewCheck, resolveCheck } from '../src/engine/checks'
import { STANDARD_ARRAY, baseMaxHp, proficiencyBonus } from '../src/engine/rules'
import { rollDie } from '../src/engine/rng'
import type { CheckSpec } from '../src/engine/types'
import { newGame } from './helpers'

const spec = (overrides: Partial<CheckSpec> = {}): CheckSpec => ({
  actorId: 'pc', skill: 'medicine', difficulty: 'moderate', advantage: 'none',
  targetId: null, helperId: null, reason: 'test', ...overrides,
})

describe('dice', () => {
  it('produces the same sequence from the same seed', () => {
    const a = { seed: 42 }
    const b = { seed: 42 }
    const rollsA = Array.from({ length: 50 }, () => rollDie(a, 20))
    const rollsB = Array.from({ length: 50 }, () => rollDie(b, 20))
    expect(rollsA).toEqual(rollsB)
    expect(Math.min(...rollsA)).toBeGreaterThanOrEqual(1)
    expect(Math.max(...rollsA)).toBeLessThanOrEqual(20)
  })

  it('covers every face of a d20', () => {
    const rng = { seed: 7 }
    const seen = new Set(Array.from({ length: 2000 }, () => rollDie(rng, 20)))
    expect(seen.size).toBe(20)
  })
})

describe('rules', () => {
  it('scales proficiency with level', () => {
    expect([1, 2, 3, 4, 5, 6].map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 4])
  })
  it('computes health from grit and level', () => {
    expect(baseMaxHp(3, 1)).toBe(16)
    expect(baseMaxHp(-1, 1)).toBe(8)
    expect(baseMaxHp(1, 3)).toBe(24)
  })
})

describe('checks', () => {
  it('grades results', () => {
    expect(gradeCheck(20, 21, 30)).toBe('critical_success')
    expect(gradeCheck(15, 22, 12)).toBe('critical_success')
    expect(gradeCheck(10, 13, 12)).toBe('success')
    expect(gradeCheck(10, 11, 12)).toBe('failure')
    expect(gradeCheck(5, 5, 15)).toBe('critical_failure')
    expect(gradeCheck(1, 30, 5)).toBe('critical_failure')
  })

  it('adds attribute, training and talent bonuses', () => {
    const state = newGame(0) // Dani: wits +1, trained medicine, Field Medic
    const preview = previewCheck(state, spec())
    expect(preview.parts).toEqual([
      { label: 'Wits', value: 1 },
      { label: 'Trained', value: 2 },
      { label: 'Field Medic', value: 1 },
    ])
    expect(preview.bonus).toBe(4)
    expect(preview.target).toBe(12)
  })

  it('applies attitude only to persuasion and deception', () => {
    const state = newGame(0)
    const persuade = previewCheck(state, spec({ skill: 'persuasion', targetId: 'npc_mara_voss' }))
    expect(persuade.parts).toContainEqual({ label: "Mara Voss's attitude", value: 1 })
    const threaten = previewCheck(state, spec({ skill: 'intimidation', targetId: 'npc_mara_voss' }))
    expect(threaten.parts.some((part) => part.label.includes('attitude'))).toBe(false)
  })

  it('uses the knack attribute for knack checks', () => {
    const state = newGame(0) // Mend runs on Grit +3
    const preview = previewCheck(state, spec({ skill: 'knack' }))
    expect(preview.bonus).toBe(5)
  })

  it('replays identically from the same state', () => {
    const first = resolveCheck(structuredClone(newGame(0, 99)), spec())
    const second = resolveCheck(structuredClone(newGame(0, 99)), spec())
    expect(first).toEqual(second)
    expect(first.total).toBe(first.die + first.bonus)
  })

  it('keeps the better or worse die with advantage and disadvantage', () => {
    const adv = resolveCheck(newGame(0, 5), spec({ advantage: 'advantage' }))
    expect(adv.dice).toHaveLength(2)
    expect(adv.die).toBe(Math.max(...adv.dice))
    const dis = resolveCheck(newGame(0, 5), spec({ advantage: 'disadvantage' }))
    expect(dis.die).toBe(Math.min(...dis.dice))
  })
})

describe('character creation', () => {
  it('accepts every ready-made character', () => {
    for (const premade of PREMADES) expect(validateSheet(premade.sheet)).toEqual([])
  })

  it('repairs an over-generous proposal into a legal sheet', () => {
    const sheet = repairSheet({
      name: 'Max Power',
      concept: 'everything',
      attributes: { brawn: 5, reflex: 5, grit: 5, wits: 5, insight: 5, charm: 5 },
      trained: ['athletics', 'brawl', 'firearms', 'stealth', 'tech', 'medicine', 'persuasion', 'deception', 'nonsense'],
      knack: 'kindle',
      talents: ['tough', 'athlete', 'gearhead'],
      gear: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      hook: 'x',
    })
    expect(validateSheet(sheet)).toEqual([])
    expect(Object.values(sheet.attributes).sort((a, b) => b - a)).toEqual([...STANDARD_ARRAY])
    expect(sheet.trained).toHaveLength(sheetLimits('kindle').trained)
    expect(sheet.talents).toEqual(['tough'])
    expect(sheet.gear).toHaveLength(5)
  })

  it('fills in a sparse proposal', () => {
    const sheet = repairSheet({ name: 'Quiet One', attributes: { charm: 3, insight: 2 }, knack: 'none' })
    expect(validateSheet(sheet)).toEqual([])
    expect(sheet.attributes.charm).toBe(3)
    expect(sheet.attributes.insight).toBe(2)
    expect(sheet.knack).toBeNull()
    expect(sheet.trained).toHaveLength(6)
    expect(sheet.talents).toHaveLength(3)
    expect(sheet.talents).not.toContain('deep_reserves')
  })

  it('reports problems on an illegal sheet', () => {
    const sheet = { ...PREMADES[0].sheet, name: '', trained: [] }
    expect(validateSheet(sheet).length).toBe(2)
  })
})

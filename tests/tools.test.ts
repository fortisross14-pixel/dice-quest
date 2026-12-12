import { describe, expect, it } from 'vitest'
import { TOOL_NAMES, applyTool, checkSpecFromInput } from '../src/engine/tools'
import { GM_TOOLS } from '../src/gm/toolDefs'
import { newGame } from './helpers'

describe('tool schemas', () => {
  const forbidden = ['$schema', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'format', 'default']

  function walk(node: unknown, visit: (object: Record<string, unknown>) => void): void {
    if (Array.isArray(node)) return node.forEach((entry) => walk(entry, visit))
    if (node && typeof node === 'object') {
      visit(node as Record<string, unknown>)
      Object.values(node).forEach((entry) => walk(entry, visit))
    }
  }

  it('defines every tool once, in a stable order', () => {
    expect(GM_TOOLS.map((tool) => tool.name)).toEqual(TOOL_NAMES)
    expect(new Set(TOOL_NAMES).size).toBe(TOOL_NAMES.length)
  })

  it('uses only closed objects with every field required and no unsupported keywords', () => {
    for (const tool of GM_TOOLS) {
      walk(tool.input_schema, (node) => {
        for (const key of forbidden) expect(node, `${tool.name} has ${key}`).not.toHaveProperty(key)
        if (node.type === 'object') {
          expect(node.additionalProperties, tool.name).toBe(false)
          expect([...(node.required as string[])].sort(), tool.name).toEqual(Object.keys(node.properties as object).sort())
        }
      })
    }
  })
})

describe('tool handlers', () => {
  it('rejects unknown tools and malformed input', () => {
    const state = newGame()
    expect(applyTool(state, 'grant_wish', {}).ok).toBe(false)
    expect(applyTool(state, 'change_money', { direction: 'gain', amount: 'lots', reason: '' }).ok).toBe(false)
    expect(applyTool(state, 'propose_character', {}).ok).toBe(false)
  })

  it('caps money and refuses to overdraw', () => {
    const state = newGame()
    expect(applyTool(state, 'change_money', { direction: 'gain', amount: 1_000_000, reason: 'I find a million dollars' }).ok).toBe(false)
    expect(state.party.money).toBe(120)
    expect(applyTool(state, 'change_money', { direction: 'lose', amount: 500, reason: 'bribe' }).ok).toBe(false)
    expect(applyTool(state, 'change_money', { direction: 'lose', amount: 40, reason: 'drinks' }).ok).toBe(true)
    expect(state.party.money).toBe(80)
  })

  it('gives, stacks and takes items', () => {
    const state = newGame()
    const before = state.party.inventory.length
    applyTool(state, 'give_item', { name: 'Brass key', description: 'Old.', quantity: 1 })
    applyTool(state, 'give_item', { name: 'brass key', description: '', quantity: 2 })
    expect(state.party.inventory).toHaveLength(before + 1)
    expect(state.party.inventory.at(-1)?.quantity).toBe(3)
    expect(applyTool(state, 'take_item', { item: 'Brass key', quantity: 3 }).ok).toBe(true)
    expect(state.party.inventory).toHaveLength(before)
    expect(applyTool(state, 'take_item', { item: 'Brass key', quantity: 1 }).ok).toBe(false)
  })

  it('creates people from templates and finds them by name', () => {
    const state = newGame()
    const outcome = applyTool(state, 'create_npc', {
      name: 'Rosa Lind', role: 'tram driver', description: 'Tired.', wants: 'To go home.',
      tier: 'dangerous', strengths: ['brawn', 'grit', 'wits'], trained: ['driving'], knack: 'none', attitude: 'wary',
    })
    expect(outcome.ok).toBe(true)
    const rosa = state.actors.npc_rosa_lind
    expect(rosa.locationId).toBe(state.currentLocationId)
    expect(rosa.attitude).toBe(-1)
    expect(Math.max(...Object.values(rosa.attributes))).toBe(3)
    expect(Object.values(rosa.attributes).filter((value) => value === 3)).toHaveLength(2)
    expect(applyTool(state, 'set_attitude', { actor: 'Rosa Lind', change: 'much_better', reason: 'saved her' }).ok).toBe(true)
    expect(rosa.attitude).toBe(1)
  })

  it('keeps attitude within bounds', () => {
    const state = newGame()
    for (let i = 0; i < 5; i++) applyTool(state, 'set_attitude', { actor: 'npc_mara_voss', change: 'much_better', reason: '' })
    expect(state.actors.npc_mara_voss.attitude).toBe(2)
  })

  it('only travels to reachable places, and charges time', () => {
    const state = newGame()
    expect(applyTool(state, 'travel', { location: 'loc_home' }).ok).toBe(false)
    expect(applyTool(state, 'travel', { location: 'loc_nowhere' }).ok).toBe(false)
    const minute = state.clock.minute
    expect(applyTool(state, 'travel', { location: 'loc_tallow_street' }).ok).toBe(true)
    expect(state.currentLocationId).toBe('loc_tallow_street')
    expect(state.actors.pc.locationId).toBe('loc_tallow_street')
    expect(state.clock.minute).toBe(minute + 10)
    // Somewhere already visited can be reached from anywhere.
    applyTool(state, 'travel', { location: 'loc_home' })
    expect(applyTool(state, 'travel', { location: 'loc_stopped_clock' }).ok).toBe(true)
  })

  it('creates connected locations in known districts only', () => {
    const state = newGame()
    const bad = applyTool(state, 'create_location', { name: 'Moon Base', kind: 'other', district: 'The Moon', description: '', objects: [] })
    expect(bad.ok).toBe(false)
    const good = applyTool(state, 'create_location', {
      name: 'Spin Cycle Laundromat', kind: 'shop', district: 'ropewalk', description: 'Open all night.',
      objects: [{ name: 'Dryer 4', description: 'Out of order.' }],
    })
    expect(good.ok).toBe(true)
    const id = 'loc_spin_cycle_laundromat'
    expect(state.locations[id].district).toBe('Ropewalk')
    expect(state.locations[state.currentLocationId].exits).toContain(id)
    expect(applyTool(state, 'travel', { location: 'Spin Cycle Laundromat' }).ok).toBe(true)
  })

  it('rolls damage inside the impact range and marks the downed', () => {
    const state = newGame()
    const pc = state.actors.pc
    applyTool(state, 'apply_effect', { actor: 'pc', effect: 'damage', impact: 'minor', reason: 'punch' })
    expect(pc.maxHp - pc.hp).toBeGreaterThanOrEqual(1)
    expect(pc.maxHp - pc.hp).toBeLessThanOrEqual(4)
    for (let i = 0; i < 10; i++) applyTool(state, 'apply_effect', { actor: 'pc', effect: 'damage', impact: 'major', reason: 'car' })
    expect(pc.hp).toBe(0)
    expect(pc.conditions).toContain('downed')
    applyTool(state, 'apply_effect', { actor: 'pc', effect: 'heal', impact: 'solid', reason: 'medic' })
    expect(pc.conditions).not.toContain('downed')
  })

  it('charges strain and refuses when it runs out', () => {
    const state = newGame(0) // Dani has a knack and 4 strain
    expect(applyTool(state, 'spend_strain', { actor: 'pc', amount: 3, reason: '' }).ok).toBe(true)
    expect(applyTool(state, 'spend_strain', { actor: 'pc', amount: 2, reason: '' }).ok).toBe(false)
    expect(state.actors.pc.strain).toBe(1)
    const noKnack = newGame(1)
    expect(applyTool(noKnack, 'spend_strain', { actor: 'pc', amount: 1, reason: '' }).ok).toBe(false)
  })

  it('allows one long rest per day', () => {
    const state = newGame(0)
    state.actors.pc.hp = 1
    expect(applyTool(state, 'rest', { kind: 'long' }).ok).toBe(true)
    expect(state.actors.pc.hp).toBe(state.actors.pc.maxHp)
    expect(state.clock.day).toBe(2)
    expect(applyTool(state, 'rest', { kind: 'long' }).ok).toBe(false)
  })

  it('tracks quests and facts', () => {
    const state = newGame()
    applyTool(state, 'update_quest', { quest: 'The Envelope', action: 'start', note: 'Got it.' })
    expect(applyTool(state, 'update_quest', { quest: 'quest_the_envelope', action: 'complete', note: 'Done.' }).ok).toBe(true)
    expect(state.quests.quest_the_envelope.status).toBe('done')
    expect(applyTool(state, 'update_quest', { quest: 'Nothing', action: 'advance', note: '' }).ok).toBe(false)
    applyTool(state, 'record_fact', { subject: 'Mara', fact: 'Mara owes you a favour.' })
    applyTool(state, 'record_fact', { subject: 'Mara', fact: 'Mara owes you a favour.' })
    expect(state.facts).toHaveLength(1)
  })

  it('only lets party members roll checks', () => {
    const state = newGame(1)
    const base = { skill: 'stealth', difficulty: 'hard', advantage: 'none', target: 'none', helper: 'none', reason: '' } as const
    expect(typeof checkSpecFromInput(state, { ...base, actor: 'npc_mara_voss' })).toBe('string')
    expect(typeof checkSpecFromInput(state, { ...base, actor: 'pc', skill: 'knack' })).toBe('string')
    expect(checkSpecFromInput(state, { ...base, actor: 'you' })).toMatchObject({ actorId: 'pc', targetId: null })
  })
})

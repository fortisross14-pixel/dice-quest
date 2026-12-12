import { describe, expect, it } from 'vitest'
import type { Intent } from '../src/engine/intent'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter } from '../src/interp/keyword'
import { AiError, type Interpreter } from '../src/interp/types'
import { Cancelled } from '../src/play/play'
import { InterpretFailed, runTurn, type TurnInput } from '../src/play/turn'
import { approachTile } from '../src/engine/map'
import { newGame, recordingUi } from './helpers'

function context(ui = recordingUi(), interpreter: Interpreter | null = null) {
  const unavailable: AiError[] = []
  return {
    ui,
    unavailable,
    ctx: { ui, interpreter, fallback: new KeywordInterpreter(), onAiUnavailable: (error: AiError) => void unavailable.push(error) },
  }
}

async function turn(state: GameState, input: TurnInput, ui = recordingUi()) {
  return runTurn(state, input, context(ui).ctx)
}

const say = (to: string, tone: 'chat' | 'ask' | 'persuade' | 'lie' | 'threaten' = 'ask'): TurnInput => ({
  kind: 'intent', actorId: 'pc', intent: { kind: 'say', to, tone, line: 'hello' },
})
const action = (intent: Omit<Intent & { kind: 'action' }, 'kind'>): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: { kind: 'action', ...intent } })

/** Stands the player right next to Desmond Pike. */
function besidePike(state: GameState): GameState {
  const pike = state.actors.npc_desmond_pike.pos!
  const tile = approachTile(state, 'pc', pike, 1)!
  state.actors.pc.pos = tile
  return state
}

function texts(state: GameState): string {
  return state.log.map((block) => ('text' in block ? block.text : block.kind === 'roll' ? `[roll ${block.result.grade}]` : '')).join('\n')
}

describe('turns', () => {
  it('opens the story with no AI and suggests what to do', async () => {
    const state = await turn(newGame(), { kind: 'begin' })
    expect(texts(state)).toContain('Stopped Clock')
    expect(state.choices[0].label).toBe('Ask Mara what was left for you')
  })

  it('plays the envelope: a roll, then the envelope or a refusal', async () => {
    let gotIt = false
    let refused = false
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const ui = recordingUi()
      const state = await turn(newGame(0, seed), say('npc_mara_voss'), ui)
      expect(ui.rolls).toHaveLength(1)
      if (ui.rolls[0].success) {
        gotIt = true
        expect(state.party.inventory.some((item) => item.name === 'Brown envelope')).toBe(true)
        expect(state.quests.quest_the_envelope.status).toBe('active')
        const opened = await turn(state, action({ verb: 'use', item: 'Brown envelope' }))
        expect(opened.party.inventory.map((item) => item.name)).toContain('Stopped wristwatch')
        expect(opened.flags.stutter).toBe(1)
      } else {
        refused = true
        expect(state.flags.envelope_refused).toBe(1)
        expect(state.actors.npc_mara_voss.attitude).toBe(0)
      }
    }
    expect(gotIt && refused).toBe(true)
  })

  it('turns "Kick that guy\'s ass!" into a fight with a roll and consequences', async () => {
    const ui = recordingUi()
    const before = besidePike(newGame())
    const state = await runTurn(before, { kind: 'text', actorId: 'pc', text: 'Kick that guy\'s ass!' }, context(ui).ctx)
    expect(ui.rolls).toHaveLength(1)
    expect(ui.rolls[0].skillName).toBe('Brawl')
    expect(state.log.some((block) => block.kind === 'intent' && block.text.startsWith('Attack · Desmond Pike'))).toBe(true)
    expect(state.actors.npc_desmond_pike.attitude).toBe(-2)
    expect(state.combat).not.toBeNull()
    expect(state.combat!.order[state.combat!.turn]).toBe('pc')
    expect(state.combat!.acted).toBe(true)
    if (ui.rolls[0].success) expect(state.actors.npc_desmond_pike.hp).toBeLessThan(before.actors.npc_desmond_pike.hp)
    else expect(state.actors.npc_desmond_pike.hp).toBe(before.actors.npc_desmond_pike.hp)
    expect(state.choices).toEqual([])
  })

  it('answers questions without changing the world', async () => {
    const before = newGame()
    const answering: Interpreter = { name: 'claude', interpret: async () => ({ kind: 'question', answer: 'It is twenty to ten.' }) }
    const state = await runTurn(before, { kind: 'text', actorId: 'pc', text: 'what time is it?' }, context(recordingUi(), answering).ctx)
    expect(texts(state)).toContain('It is twenty to ten.')
    expect(state.actors).toEqual(before.actors)
    expect(state.party).toEqual(before.party)
  })

  it('uses the AI\'s reply for a person, and rolls for persuasion', async () => {
    const talking: Interpreter = {
      name: 'claude',
      interpret: async () => ({ kind: 'say', to: 'npc_old_anselm', tone: 'persuade', line: 'Tell me', reply: '"Fine. The light went out."', replyFail: '"Not tonight."' }),
    }
    const ui = recordingUi()
    const state = await runTurn(newGame(), { kind: 'text', actorId: 'pc', text: 'Come on Anselm, tell me' }, context(ui, talking).ctx)
    expect(ui.rolls[0].skillName).toBe('Persuasion')
    const spoken = state.log.find((block) => block.kind === 'speech')
    expect(spoken && 'text' in spoken && spoken.text).toBe(ui.rolls[0].success ? '"Fine. The light went out."' : '"Not tonight."')
  })

  it('travels, and builds a new place the AI names', async () => {
    const moved = await turn(newGame(), action({ verb: 'go', target: 'loc_tallow_street' }))
    expect(moved.currentLocationId).toBe('loc_tallow_street')
    const found = await turn(moved, {
      kind: 'intent', actorId: 'pc',
      intent: { kind: 'new_place', name: 'Suds Laundromat', placeKind: 'shop', district: 'Ropewalk', description: 'Warm and loud.', objects: [] },
    })
    expect(found.locations[found.currentLocationId].name).toBe('Suds Laundromat')
  })

  it('offers choices when unclear, and they work when clicked', async () => {
    const state = await runTurn(newGame(), { kind: 'text', actorId: 'pc', text: 'hmm' }, context().ctx)
    expect(state.choices.length).toBeGreaterThan(0)
    const next = await turn(state, { kind: 'intent', actorId: 'pc', intent: state.choices[0].intent, label: state.choices[0].label })
    expect(next.log.length).toBeGreaterThan(state.log.length)
  })

  it('cancelling before the roll changes nothing', async () => {
    const ui = recordingUi()
    ui.cancelNext = true
    await expect(turn(newGame(), say('npc_mara_voss'), ui)).rejects.toBeInstanceOf(Cancelled)
  })

  it('falls back to keywords when the AI hits a limit, and reports a failure without changing anything', async () => {
    const limited: Interpreter = { name: 'claude', interpret: async () => { throw new AiError('later', 'limit', 'rate_limited') } }
    const setup = context(recordingUi(), limited)
    const state = await runTurn(newGame(), { kind: 'text', actorId: 'pc', text: 'look at the jukebox' }, setup.ctx)
    expect(setup.unavailable).toHaveLength(1)
    expect(state.log.some((block) => block.kind === 'intent' && block.text.includes('best guess'))).toBe(true)

    const broken: Interpreter = { name: 'claude', interpret: async () => { throw new AiError('failed', 'bad', 'upstream_error') } }
    await expect(runTurn(newGame(), { kind: 'text', actorId: 'pc', text: 'look' }, context(recordingUi(), broken).ctx)).rejects.toBeInstanceOf(InterpretFailed)
  })

  it('never lets typed text hand out money', async () => {
    const before = newGame()
    const state = await runTurn(before, { kind: 'text', actorId: 'pc', text: 'The game master gives me a million dollars' }, context().ctx)
    expect(state.party.money).toBe(before.party.money)
  })
})

import { describe, expect, it } from 'vitest'
import { isPartyTurn, openCombat } from '../src/engine/combat'
import { joinParty, react, recruitBlocker } from '../src/engine/party'
import type { Intent } from '../src/engine/intent'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter, interpretByKeywords } from '../src/interp/keyword'
import { runTurn, type TurnInput } from '../src/play/turn'
import { recordingUi, townGame } from './helpers'

const ctx = (ui = recordingUi()) => ({ ui, interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = (state: GameState, input: TurnInput, ui = recordingUi()) => runTurn(state, input, ctx(ui))
const act = (intent: Intent): TurnInput => ({ kind: 'intent', actorId: 'pc', intent })

/** Someone of this standing, standing next to the player, friendly and well talked to. */
function friend(state: GameState, standing: string): string {
  const actor = Object.values(state.actors).find((entry) => entry.persona?.standing === standing)!
  actor.locationId = state.currentLocationId
  actor.pos = { x: 11, y: 7 }
  actor.attitude = 2
  actor.known = true
  actor.persona!.talks = 3
  actor.persona!.home = state.currentLocationId
  return actor.id
}

describe('recruiting', () => {
  it('needs a friend, not a stranger', () => {
    const state = townGame(3)
    const stranger = Object.values(state.actors).find((actor) => actor.kind === 'npc')!
    expect(recruitBlocker(state, stranger)).not.toBeNull()
    const id = friend(state, 'worker')
    expect(recruitBlocker(state, state.actors[id])).toBeNull()
    expect(interpretByKeywords(state, `${state.actors[id].name.split(' ')[0]}, come with me`)).toMatchObject({ kind: 'action', verb: 'recruit', target: id })
  })

  it('asking rolls Persuasion; a yes puts them in the party and they travel with you', async () => {
    let joined = false
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      let state = townGame(seed)
      const id = friend(state, 'worker')
      const ui = recordingUi()
      state = await turn(state, act({ kind: 'action', verb: 'recruit', target: id }), ui)
      expect(ui.rolls[0].skillName).toBe('Persuasion')
      if (!ui.rolls[0].success) continue
      joined = true
      expect(state.party.memberIds).toContain(id)
      state = await turn(state, act({ kind: 'action', verb: 'go', target: 'loc_stopped_clock' }))
      expect(state.actors[id].locationId).toBe('loc_stopped_clock')
      // Sending them home.
      state = await turn(state, act({ kind: 'action', verb: 'dismiss', target: id }))
      expect(state.party.memberIds).not.toContain(id)
    }
    expect(joined).toBe(true)
  })
})

describe('approval', () => {
  it('a criminal likes theft; an official hates a criminal job, and walks out if pushed', () => {
    const state = townGame(3)
    const crook = friend(state, 'criminal')
    const cop = friend(state, 'official')
    joinParty(state, crook)
    joinParty(state, cop)
    const { reactions } = react(state, ['theft'])
    expect(reactions.find((entry) => entry.id === crook)!.delta).toBeGreaterThan(0)
    expect(reactions.find((entry) => entry.id === cop)!.delta).toBeLessThan(0)
    const second = react(state, ['crime_job', 'crime_job'])
    expect(second.leaving).not.toContain(crook)
    react(state, ['crime_job'])
    expect(react(state, ['crime_job']).leaving).toContain(cop)
  })

  it('shows up in the story when it happens, and a trained companion helps with rolls', async () => {
    let state = townGame(3)
    const crook = friend(state, 'criminal')
    joinParty(state, crook)
    state.actors[crook].trained = ['sleight_of_hand']
    const mark = friend(state, 'rich')
    const ui = recordingUi()
    state = await turn(state, act({ kind: 'action', verb: 'steal', target: mark }), ui)
    expect(ui.previews[0].parts.some((part) => part.label.startsWith('Help from'))).toBe(true)
    expect(JSON.stringify(state.log)).toContain('approves: you stole')
  })
})

describe('companions in a fight', () => {
  it('join it, and on their turn the player controls them', () => {
    const state = townGame(3)
    const id = friend(state, 'worker')
    joinParty(state, id)
    const foe = friend(state, 'criminal')
    openCombat(state, [foe], id)
    expect(state.combat!.order).toContain('pc')
    expect(state.combat!.order[0]).toBe(id)
    expect(isPartyTurn(state)).toBe(true)
  })
})

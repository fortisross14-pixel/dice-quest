import { describe, expect, it } from 'vitest'
import type { Intent } from '../src/engine/intent'
import type { GameState } from '../src/engine/types'
import { buildPrompt, buildVoicePrompt, cleanVoice } from '../src/interp/digest'
import { KeywordInterpreter } from '../src/interp/keyword'
import type { Interpreter, VoiceRequest } from '../src/interp/types'
import { runTurn } from '../src/play/turn'
import { recordingUi, townGame } from './helpers'

function scene(): { state: GameState; id: string } {
  const state = townGame(5)
  const id = Object.values(state.actors).find((actor) => actor.persona?.profile)!.id
  state.actors[id].locationId = state.currentLocationId
  state.actors[id].pos = { x: 11, y: 9 }
  return { state, id }
}

function fakeAi(intent: Intent, voice: (request: VoiceRequest) => Promise<string>, seen: VoiceRequest[]): Interpreter {
  return {
    name: 'claude',
    interpret: async () => intent,
    voice: async (_state, request) => {
      seen.push(request)
      return voice(request)
    },
  }
}

const run = (state: GameState, interpreter: Interpreter | null, text: string) =>
  runTurn(state, { kind: 'text', actorId: 'pc', text }, { ui: recordingUi(), interpreter, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })

describe('people answer in their own words', () => {
  it('the AI rewrites the reply to fit what was said, keeping the game\'s line as the decision', async () => {
    const { state, id } = scene()
    const seen: VoiceRequest[] = []
    const ai = fakeAi({ kind: 'say', to: id, tone: 'compliment', line: 'Nice tracksuit' }, async () => '"Ha, thanks. Just off a run."', seen)
    const next = await run(state, ai, 'That tracksuit fits you good. What are you up to?')
    const spoken = next.log.filter((block) => block.kind === 'speech' && block.speakerId === id)
    expect(spoken.at(-1)).toMatchObject({ text: '"Ha, thanks. Just off a run."' })
    expect(seen).toHaveLength(1)
    expect(seen[0].playerLine).toContain('tracksuit')
    expect(seen[0].lines.length).toBeGreaterThan(0)
  })

  it('if the AI cannot answer, the game\'s own line stays', async () => {
    const { state, id } = scene()
    const ai = fakeAi({ kind: 'say', to: id, tone: 'compliment', line: 'Nice tracksuit' }, async () => {
      throw new Error('down')
    }, [])
    const next = await run(state, ai, 'Nice tracksuit')
    expect(next.log.some((block) => block.kind === 'speech' && block.speakerId === id)).toBe(true)
  })

  it('without the AI the line says it was read by keywords', async () => {
    const { state } = scene()
    const next = await run(state, null, 'what time is it?')
    expect(next.log.find((block) => block.kind === 'intent')).toMatchObject({ text: expect.stringContaining('read by keywords') })
  })

  it('the prompts tell inviting someone out apart from asking for an invitation', () => {
    const { state, id } = scene()
    const style = { tone: 'gritty' as const, language: 'English' }
    expect(buildPrompt(state, 'pc', 'can I invite you to anything?', style)).toContain('"can I invite you to something?", is "hangout"')
    const voice = buildVoicePrompt(state, { personId: id, playerLine: 'hi', lines: ['"Hello."'], outcome: [] }, style)
    expect(voice).toContain('Keep the game\'s decision')
    expect(voice).toContain('"Hello."')
  })

  it('tidies the answer', () => {
    expect(cleanVoice('Bea: "Hi."')).toBe('"Hi."')
    expect(cleanVoice('Sure thing')).toBe('"Sure thing"')
  })
})

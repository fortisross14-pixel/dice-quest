// Asks Claude, through the artifact's `sample` capability, what a typed line
// means. One small request on the quick model per line; the answer is checked
// before the engine sees it.

import { repairSheet, type CharacterSheet } from '../engine/character'
import { IntentSchema, checkIntent, type Intent } from '../engine/intent'
import type { GameState } from '../engine/types'
import { buildCharacterPrompt, buildPrompt, buildVoicePrompt, cleanVoice, type StyleSettings } from './digest'
import { AiError, type CharacterMaker, type Interpreter, type SampleFn, type SampleMessage, type VoiceRequest } from './types'

/** Maps a rejected `sample` call to what the game should do about it. */
export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : ''
  switch (code) {
    case 'cancelled':
      return new AiError('cancelled', 'Cancelled.', code)
    case 'not_granted':
    case 'sampling_disabled':
    case 'not_declared':
    case 'capability_disabled':
    case 'capability_removed':
      return new AiError('off', 'The AI is not available here, so the game is reading what you type by keywords.', code)
    case 'rate_limited':
      return new AiError('later', 'You have reached your Claude usage limit for now. The game is reading what you type by keywords until it resets.', code)
    case 'session_expired':
      return new AiError('failed', 'Your Claude session has expired. Sign in again, then try again.', code)
    case 'refused':
      return new AiError('failed', 'Claude would not read that line. Try putting it differently.', code)
    default:
      return new AiError('failed', 'The AI did not answer properly.', code || 'unknown')
  }
}

export class ClaudeInterpreter implements Interpreter, CharacterMaker {
  readonly name = 'claude' as const
  /** Requests made, for the counter in settings. */
  requests = 0

  constructor(
    private readonly sample: SampleFn,
    private readonly style: () => StyleSettings,
    private readonly onRequest: () => void = () => {},
  ) {}

  private async ask<T>(input: string | SampleMessage[], tier: 'quick' | 'default', signal?: AbortSignal): Promise<T> {
    this.requests += 1
    this.onRequest()
    try {
      return await this.sample.json<T>(input, { modelTier: tier, cache: false, signal })
    } catch (error) {
      const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : ''
      if (code === 'invalid_json') throw new AiError('failed', 'The AI\'s answer could not be read.', code)
      throw toAiError(error)
    }
  }

  async interpret(state: GameState, actorId: string, text: string, signal?: AbortSignal): Promise<Intent> {
    const prompt = buildPrompt(state, actorId, text, this.style())
    const first = await this.ask<unknown>(prompt, 'quick', signal)
    const checked = validate(state, first)
    if (checked.ok) return checked.intent
    // One corrective retry, telling it exactly what was wrong.
    const second = await this.ask<unknown>(
      [
        { role: 'user', content: prompt },
        { role: 'assistant', content: JSON.stringify(first) },
        { role: 'user', content: `That answer cannot be used: ${checked.error} Reply again with only the corrected JSON object.` },
      ],
      'quick',
      signal,
    )
    const again = validate(state, second)
    if (again.ok) return again.intent
    throw new AiError('failed', 'The AI\'s answer did not fit the scene.', 'bad_intent')
  }

  async voice(state: GameState, request: VoiceRequest, signal?: AbortSignal): Promise<string> {
    this.requests += 1
    this.onRequest()
    try {
      const answer = await this.sample(buildVoicePrompt(state, request, this.style()), { modelTier: 'quick', cache: false, signal })
      const line = cleanVoice(answer.text)
      if (!line) throw new AiError('failed', 'Empty answer.', 'empty')
      return line
    } catch (error) {
      throw toAiError(error)
    }
  }

  async proposeCharacter(description: string, signal?: AbortSignal): Promise<CharacterSheet> {
    const raw = await this.ask<unknown>(buildCharacterPrompt(description), 'default', signal)
    if (!raw || typeof raw !== 'object') throw new AiError('failed', 'The AI did not return a character sheet. Please try again.')
    return repairSheet(raw as Record<string, unknown>)
  }
}

export function validate(state: GameState, raw: unknown): { ok: true; intent: Intent } | { ok: false; error: string } {
  const parsed = IntentSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: `Field "${issue?.path.join('.') || 'kind'}": ${issue?.message ?? 'invalid'}.` }
  }
  return checkIntent(state, parsed.data)
}

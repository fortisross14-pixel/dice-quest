import type { CharacterSheet } from '../engine/character'
import type { Intent } from '../engine/intent'
import type { GameState } from '../engine/types'

/** Turns one typed line into an intent. */
export interface Interpreter {
  readonly name: 'claude' | 'keyword'
  interpret(state: GameState, actorId: string, text: string, signal?: AbortSignal): Promise<Intent>
}

export interface CharacterMaker {
  proposeCharacter(description: string, signal?: AbortSignal): Promise<CharacterSheet>
}

/** Why the AI could not answer. `off` means stop using it for this visit; `later` means back off for a while. */
export type AiErrorKind = 'off' | 'later' | 'failed' | 'cancelled'

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
    readonly code = '',
  ) {
    super(message)
    this.name = 'AiError'
  }
}

/** The artifact runtime's `sample` function, as much of it as the game uses. */
export interface SampleOptions {
  modelTier?: 'quick' | 'default' | 'complex'
  cache?: boolean
  signal?: AbortSignal
}
export type SampleMessage = { role: 'user' | 'assistant'; content: string }
export interface SampleFn {
  (input: string | SampleMessage[], options?: SampleOptions): Promise<{ text: string; truncated: boolean }>
  json<T = unknown>(input: string | SampleMessage[], options?: SampleOptions): Promise<T>
}

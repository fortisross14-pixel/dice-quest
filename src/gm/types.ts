import type { ChapterMessage } from '../engine/types'

export type Effort = 'low' | 'medium' | 'high'

export interface GmToolDef {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface GmRequest {
  /** Stable instructions, identical for every request. */
  systemStatic: string
  /** Per-chapter block; empty for requests outside a campaign. */
  systemCampaign: string
  messages: ChapterMessage[]
  tools: GmToolDef[]
  effort: Effort
}

export interface GmToolCall {
  id: string
  name: string
  input: unknown
}

export interface GmUsage {
  inputTokens: number
  cacheWriteTokens: number
  cacheReadTokens: number
  outputTokens: number
}

export interface GmResponse {
  /** The assistant content exactly as returned, to be appended to the conversation unchanged. */
  content: unknown
  text: string
  toolCalls: GmToolCall[]
  stop: 'end' | 'tools' | 'refusal' | 'max_tokens'
  usage: GmUsage
  /** The model that actually answered. */
  model: string
}

/** One model call. Implemented by the Claude client and by the scripted game master. */
export interface GmBackend {
  readonly model: string
  complete(request: GmRequest, onText: (delta: string) => void, signal?: AbortSignal): Promise<GmResponse>
}

export type GmErrorKind = 'auth' | 'rate_limit' | 'overloaded' | 'bad_request' | 'network' | 'aborted' | 'other'

export class GmError extends Error {
  constructor(
    readonly kind: GmErrorKind,
    message: string,
    readonly detail = '',
  ) {
    super(message)
    this.name = 'GmError'
  }
}

import Anthropic from '@anthropic-ai/sdk'
import { GmError, type GmBackend, type GmRequest, type GmResponse, type GmToolCall } from './types'

type BetaParams = Anthropic.Beta.MessageCreateParamsNonStreaming

const FALLBACK_BETA = 'server-side-fallback-2026-07-01'

interface Features {
  fallbacks: boolean
  strict: boolean
}

export interface ClaudeOptions {
  apiKey: string
  model: string
  /** Test seam: replaces the network layer. */
  fetch?: typeof fetch
}

/**
 * Talks to the Claude API straight from the browser with the player's own key.
 * The key is only ever sent to the API host.
 */
export class ClaudeBackend implements GmBackend {
  readonly model: string
  private readonly client: Anthropic
  /**
   * Optional request features. Both are safe to drop: the engine validates
   * every tool call itself, and a declined request is handled either way.
   */
  private features: Features = { fallbacks: true, strict: true }

  constructor(options: ClaudeOptions) {
    this.model = options.model
    this.client = new Anthropic({
      apiKey: options.apiKey,
      dangerouslyAllowBrowser: true,
      maxRetries: 2,
      fetch: options.fetch,
    })
  }

  private params(request: GmRequest, features: Features): BetaParams {
    const system: Anthropic.Beta.BetaTextBlockParam[] = [
      { type: 'text', text: request.systemStatic, cache_control: { type: 'ephemeral' } },
    ]
    if (request.systemCampaign) {
      system.push({ type: 'text', text: request.systemCampaign, cache_control: { type: 'ephemeral' } })
    }
    return {
      model: this.model,
      max_tokens: 16000,
      system,
      // Tool inputs here are a few short fields, so they are left to arrive
      // complete and server-validated rather than streamed eagerly.
      tools: request.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.input_schema as Anthropic.Beta.BetaTool.InputSchema,
        ...(features.strict ? { strict: true } : {}),
      })),
      messages: request.messages as Anthropic.Beta.BetaMessageParam[],
      // Caches the conversation up to the newest block; the two system blocks
      // above are separate, longer-lived read points.
      cache_control: { type: 'ephemeral' },
      output_config: { effort: request.effort },
      // Ask the API to retry a declined request on its default fallback model.
      ...(features.fallbacks ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    }
  }

  async complete(request: GmRequest, onText: (delta: string) => void, signal?: AbortSignal): Promise<GmResponse> {
    let started = false
    const forward = (delta: string) => {
      started = true
      onText(delta)
    }

    // If the service or the network objects to an optional feature, try again
    // without it, and remember whichever combination worked.
    const ladder: Features[] = [this.features]
    if (this.features.fallbacks) ladder.push({ ...this.features, fallbacks: false })
    if (this.features.strict) ladder.push({ fallbacks: false, strict: false })

    let failure: unknown
    for (const features of ladder) {
      try {
        const stream = this.client.beta.messages.stream(this.params(request, features), { signal })
        stream.on('text', forward)
        const message = await stream.finalMessage()
        this.features = features
        return toResponse(message)
      } catch (error) {
        failure = error
        if (started || error instanceof Anthropic.APIUserAbortError) break
        const rejected = error instanceof Anthropic.BadRequestError && (features.fallbacks || features.strict)
        const blocked = error instanceof Anthropic.APIConnectionError && features.fallbacks
        if (!rejected && !blocked) break
      }
    }
    throw toGmError(failure)
  }

  /** Makes the smallest possible request to confirm the key and model work. */
  async testKey(): Promise<void> {
    try {
      await this.client.messages.create({
        model: this.model,
        max_tokens: 256,
        output_config: { effort: 'low' },
        messages: [{ role: 'user', content: 'Reply with the single word: ready' }],
      })
    } catch (error) {
      throw toGmError(error)
    }
  }
}

function toResponse(message: Anthropic.Beta.BetaMessage): GmResponse {
  const toolCalls: GmToolCall[] = []
  let text = ''
  for (const block of message.content) {
    if (block.type === 'text') text += block.text
    else if (block.type === 'tool_use') toolCalls.push({ id: block.id, name: block.name, input: block.input })
  }
  const stop: GmResponse['stop'] =
    message.stop_reason === 'refusal' ? 'refusal'
    : message.stop_reason === 'max_tokens' ? 'max_tokens'
    : toolCalls.length > 0 ? 'tools'
    : 'end'
  return {
    content: message.content,
    text,
    toolCalls,
    stop,
    model: message.model,
    usage: {
      inputTokens: message.usage.input_tokens,
      cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      outputTokens: message.usage.output_tokens,
    },
  }
}

export function toGmError(error: unknown): GmError {
  if (error instanceof GmError) return error
  if (error instanceof Anthropic.APIUserAbortError) return new GmError('aborted', 'Cancelled.')
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new GmError('auth', 'The Claude service did not accept this API key.', error.message)
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new GmError('rate_limit', 'The Claude service is limiting requests on this key right now. Wait a moment and try again.', error.message)
  }
  if (error instanceof Anthropic.BadRequestError || error instanceof Anthropic.NotFoundError) {
    return new GmError('bad_request', 'The Claude service rejected the request.', error.message)
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new GmError('network', 'Could not reach the Claude service. Check the connection and try again.', error.message)
  }
  if (error instanceof Anthropic.APIError) {
    const overloaded = error.status === 529 || error.status === 503
    return new GmError(
      overloaded ? 'overloaded' : 'other',
      overloaded ? 'The Claude service is busy. Try again in a moment.' : 'The Claude service returned an error.',
      error.message,
    )
  }
  return new GmError('other', 'Something went wrong while talking to the game master.', error instanceof Error ? error.message : String(error))
}

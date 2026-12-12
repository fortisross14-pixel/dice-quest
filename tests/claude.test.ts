import { describe, expect, it } from 'vitest'
import { ClaudeBackend } from '../src/gm/claude'
import { estimateCost } from '../src/gm/pricing'
import { GM_SYSTEM } from '../src/gm/prompt'
import { GM_TOOLS } from '../src/gm/toolDefs'
import type { GmRequest } from '../src/gm/types'

type Event = Record<string, unknown>

function sse(events: Event[]): Response {
  const body = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function reply(stopReason: string, blocks: Event[]): Event[] {
  const events: Event[] = [
    {
      type: 'message_start',
      message: {
        id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [],
        stop_reason: null, stop_sequence: null,
        usage: { input_tokens: 40, cache_creation_input_tokens: 900, cache_read_input_tokens: 6000, output_tokens: 1 },
      },
    },
  ]
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      for (const piece of (block.text as string).split(/(?<= )/)) {
        events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: piece } })
      }
    } else {
      events.push({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
    }
    events.push({ type: 'content_block_stop', index })
  })
  events.push({ type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 120 } })
  events.push({ type: 'message_stop' })
  return events
}

const request: GmRequest = {
  systemStatic: GM_SYSTEM,
  systemCampaign: '<campaign>test</campaign>',
  messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
  tools: GM_TOOLS,
  effort: 'low',
}

function capture(respond: (call: number) => Response) {
  const calls: { url: string; headers: Headers; body: Record<string, any> }[] = []
  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    })
    return respond(calls.length)
  }) as typeof fetch
  return { calls, fetchStub }
}

describe('Claude client', () => {
  it('sends a cached, strict, streaming request and reads text and tool calls', async () => {
    const { calls, fetchStub } = capture(() =>
      sse(reply('tool_use', [
        { type: 'text', text: 'She studies you.' },
        { type: 'tool_use', id: 'toolu_1', name: 'offer_choices', input: { choices: ['Wait'] } },
      ])),
    )
    const backend = new ClaudeBackend({ apiKey: 'sk-ant-test', model: 'claude-opus-5-5', fetch: fetchStub })
    let streamed = ''
    const response = await backend.complete(request, (delta) => (streamed += delta))

    expect(streamed).toBe('She studies you.')
    expect(response.text).toBe('She studies you.')
    expect(response.stop).toBe('tools')
    expect(response.toolCalls).toEqual([{ id: 'toolu_1', name: 'offer_choices', input: { choices: ['Wait'] } }])
    expect(response.usage).toEqual({ inputTokens: 40, cacheWriteTokens: 900, cacheReadTokens: 6000, outputTokens: 120 })
    expect(estimateCost('claude-opus-5-5', response.usage)).toBeCloseTo(0.00826, 5)

    const { body, headers, url } = calls[0]
    expect(url).toContain('api.anthropic.com/v1/messages')
    expect(headers.get('authorization') ?? headers.get('x-api-key')).toContain('sk-ant-test')
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true')
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    expect(body.model).toBe('claude-opus-5-5')
    expect(body.stream).toBe(true)
    expect(body.fallbacks).toBe('default')
    expect(body.output_config).toEqual({ effort: 'low' })
    expect(body.cache_control).toEqual({ type: 'ephemeral' })
    expect(body.thinking).toBeUndefined()
    expect(body.tool_choice).toBeUndefined()
    expect(body.temperature).toBeUndefined()
    expect(body.system).toHaveLength(2)
    expect(body.system.every((block: any) => block.cache_control?.type === 'ephemeral')).toBe(true)
    expect(body.tools).toHaveLength(GM_TOOLS.length)
    expect(body.tools.every((tool: any) => tool.strict === true)).toBe(true)
  })

  it('keeps the request prefix identical between calls', async () => {
    const { calls, fetchStub } = capture(() => sse(reply('end_turn', [{ type: 'text', text: 'Ok.' }])))
    const backend = new ClaudeBackend({ apiKey: 'k', model: 'claude-opus-5-5', fetch: fetchStub })
    await backend.complete(request, () => {})
    await backend.complete({ ...request, messages: [...request.messages, { role: 'assistant', content: 'Ok.' }, { role: 'user', content: 'more' }] }, () => {})
    expect(JSON.stringify(calls[1].body.tools)).toBe(JSON.stringify(calls[0].body.tools))
    expect(JSON.stringify(calls[1].body.system)).toBe(JSON.stringify(calls[0].body.system))
    expect(calls[1].body.messages[0]).toEqual(calls[0].body.messages[0])
  })

  it('reports a refusal', async () => {
    const { fetchStub } = capture(() => sse(reply('refusal', [])))
    const backend = new ClaudeBackend({ apiKey: 'k', model: 'claude-opus-5-5', fetch: fetchStub })
    expect((await backend.complete(request, () => {})).stop).toBe('refusal')
  })

  it('turns a rejected key into a readable error', async () => {
    const { fetchStub } = capture(
      () => new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), { status: 401, headers: { 'content-type': 'application/json' } }),
    )
    const backend = new ClaudeBackend({ apiKey: 'bad', model: 'claude-opus-5-5', fetch: fetchStub })
    await expect(backend.complete(request, () => {})).rejects.toMatchObject({ kind: 'auth' })
    await expect(backend.testKey()).rejects.toMatchObject({ kind: 'auth' })
  })

  it('drops the optional fallback feature if the service rejects it', async () => {
    const { calls, fetchStub } = capture((call) =>
      call === 1
        ? new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: unsupported' } }), { status: 400, headers: { 'content-type': 'application/json' } })
        : sse(reply('end_turn', [{ type: 'text', text: 'Fine.' }])),
    )
    const backend = new ClaudeBackend({ apiKey: 'k', model: 'claude-opus-5-5', fetch: fetchStub })
    expect((await backend.complete(request, () => {})).text).toBe('Fine.')
    expect(calls).toHaveLength(2)
    expect(calls[1].body.fallbacks).toBeUndefined()
    expect(calls[1].headers.get('anthropic-beta')).toBeNull()
    await backend.complete(request, () => {})
    expect(calls[2].body.fallbacks).toBeUndefined()
    expect(calls[2].body.tools[0].strict).toBe(true)
  })

  it('drops strict tool schemas too if that is what the service rejects', async () => {
    const { calls, fetchStub } = capture((call) =>
      call <= 2
        ? new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'tools: schema not supported' } }), { status: 400, headers: { 'content-type': 'application/json' } })
        : sse(reply('end_turn', [{ type: 'text', text: 'Fine.' }])),
    )
    const backend = new ClaudeBackend({ apiKey: 'k', model: 'claude-opus-5-5', fetch: fetchStub })
    expect((await backend.complete(request, () => {})).text).toBe('Fine.')
    expect(calls).toHaveLength(3)
    expect(calls[2].body.tools[0].strict).toBeUndefined()
  })

  it('reports an unrelated rejection and keeps its features for next time', async () => {
    let fail = true
    const { calls, fetchStub } = capture(() =>
      fail
        ? new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }), { status: 400, headers: { 'content-type': 'application/json' } })
        : sse(reply('end_turn', [{ type: 'text', text: 'Fine.' }])),
    )
    const backend = new ClaudeBackend({ apiKey: 'k', model: 'claude-opus-5-5', fetch: fetchStub })
    await expect(backend.complete(request, () => {})).rejects.toMatchObject({ kind: 'bad_request', detail: expect.stringContaining('credit balance') })
    fail = false
    await backend.complete(request, () => {})
    expect(calls.at(-1)!.body.fallbacks).toBe('default')
    expect(calls.at(-1)!.body.tools[0].strict).toBe(true)
  })
})

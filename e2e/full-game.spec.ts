import { expect, test, type Route } from '@playwright/test'

// Plays the real (non-demo) path in the browser against a stand-in for the
// Claude service, so the key screen, the SDK's streaming and the cost meter
// are all exercised without a real key or any spending.

type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown }

function message(blocks: Block[], stop: string) {
  return {
    id: 'msg_e2e', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: blocks,
    stop_reason: stop, stop_sequence: null,
    usage: { input_tokens: 300, cache_creation_input_tokens: 500, cache_read_input_tokens: 7000, output_tokens: 150 },
  }
}

function sse(blocks: Block[], stop: string): string {
  const events: Record<string, unknown>[] = [
    { type: 'message_start', message: { ...message([], stop), stop_reason: null, usage: { ...message([], stop).usage, output_tokens: 1 } } },
  ]
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } })
    } else {
      events.push({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
    }
    events.push({ type: 'content_block_stop', index })
  })
  events.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 150 } })
  events.push({ type: 'message_stop' })
  return events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')
}

let toolId = 0
const tool = (name: string, input: unknown): Block => ({ type: 'tool_use', id: `toolu_e2e_${++toolId}`, name, input })

function reply(lastUser: string): { blocks: Block[]; stop: string } {
  if (lastUser.includes('<player_description>')) {
    return {
      stop: 'tool_use',
      blocks: [tool('propose_character', {
        name: 'Vera Kost', concept: 'retired stage magician', description: 'You drive a taxi at night.',
        attributes: { brawn: -1, reflex: 3, grit: 0, wits: 1, insight: 1, charm: 2 },
        trained: ['sleight_of_hand', 'deception', 'driving', 'perception', 'persuasion', 'stealth'],
        knack: 'none', talents: ['steady_hands', 'silver_tongue', 'sharp_eyes'],
        gear: ['Deck of cards', 'Taxi keys'], hook: 'You owe money to the wrong people.',
      })],
    }
  }
  if (lastUser.includes('Result:')) {
    return {
      stop: 'tool_use',
      blocks: [
        { type: 'text', text: 'The card is in your sleeve before Pike blinks.' },
        tool('give_item', { name: 'Pike\'s phone', description: 'Unlocked, for now.', quantity: 1 }),
        tool('offer_choices', { choices: ['Read his messages', 'Walk out'] }),
      ],
    }
  }
  if (lastUser.includes('<player_action')) {
    return {
      stop: 'tool_use',
      blocks: [
        { type: 'text', text: 'Pike\'s phone sits by his elbow.' },
        tool('request_check', {
          actor: 'pc', skill: 'sleight_of_hand', difficulty: 'hard', advantage: 'none',
          target: 'npc_desmond_pike', helper: 'none', reason: 'Lift the phone unseen',
        }),
      ],
    }
  }
  return {
    stop: 'tool_use',
    blocks: [
      { type: 'text', text: 'The Stopped Clock smells of rain and old beer.' },
      tool('offer_choices', { choices: ['Ask for the envelope', 'Watch the room'] }),
    ],
  }
}

function lastUserText(body: { messages: { role: string; content: unknown }[] }): string {
  const user = [...body.messages].reverse().find((entry) => entry.role === 'user')
  if (!user) return ''
  if (typeof user.content === 'string') return user.content
  return (user.content as { type: string; text?: string; content?: string }[])
    .map((block) => block.text ?? block.content ?? '')
    .join('\n')
}

test('full game against a stand-in Claude service', async ({ page }) => {
  const requests: { headers: Record<string, string>; body: any }[] = []
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const request = route.request()
    const body = request.postDataJSON()
    requests.push({ headers: request.headers(), body })
    const headers = { 'access-control-allow-origin': '*' }
    if (!body.stream) {
      await route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(message([{ type: 'text', text: 'ready' }], 'end_turn')) })
      return
    }
    const { blocks, stop } = reply(lastUserText(body))
    await route.fulfill({ status: 200, contentType: 'text/event-stream', headers, body: sse(blocks, stop) })
  })

  await page.goto('./')
  await page.getByRole('button', { name: 'New game' }).click()
  await page.getByLabel('Claude API key').fill('sk-ant-e2e-test-key')
  await page.getByRole('button', { name: 'Check and save key' }).click()

  // The key worked, so we are taken to character creation.
  await page.getByPlaceholder(/retired stage magician/).fill('A retired stage magician who drives a taxi at night.')
  await page.getByRole('button', { name: 'Create from this description' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Vera Kost')
  await page.getByRole('button', { name: 'Begin', exact: true }).click()

  const story = page.getByTestId('story-log')
  await expect(story).toContainText('smells of rain and old beer')
  await page.getByLabel('What do you do?').fill('I palm Pike\'s phone while he looks at the door.')
  await page.getByLabel('What do you do?').press('Enter')
  await page.getByRole('button', { name: 'Roll the die' }).click()
  await expect(story).toContainText('before Pike blinks')
  await expect(story.locator('.chip', { hasText: 'Pike\'s phone' })).toBeVisible()

  // The cost meter moved, and the request carried what the design promises.
  await expect(page.locator('.topbar')).toContainText(/Session \$0\.\d\d of \$3\.00/)
  const turn = requests.filter((entry) => entry.body.stream).at(-1)!
  expect(turn.headers['anthropic-dangerous-direct-browser-access']).toBe('true')
  expect(turn.body.model).toBe('claude-opus-5-5')
  expect(turn.body.system[0].text).toContain('game master of Dice Quest')
  expect(turn.body.system[1].text).toContain('Vera Kost')
  const toolResult = turn.body.messages.at(-1).content[0]
  expect(toolResult.type).toBe('tool_result')
  expect(toolResult.content).toMatch(/total \d+ against 15/)

  // The key lives in the browser but never in an exported save.
  const stored = await page.evaluate(() => localStorage.getItem('dice-quest:api-key'))
  expect(stored).toBe('sk-ant-e2e-test-key')
  await page.getByRole('button', { name: 'Saves' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export to a file' }).click()
  const file = await (await download).createReadStream()
  let exported = ''
  for await (const chunk of file) exported += chunk
  expect(exported).toContain('Vera Kost')
  expect(exported).not.toContain('sk-ant-e2e-test-key')
})

test('a failed turn can be retried without losing anything', async ({ page }) => {
  let failNext = false
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const body = route.request().postDataJSON()
    const headers = { 'access-control-allow-origin': '*' }
    if (!body.stream) {
      await route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(message([{ type: 'text', text: 'ready' }], 'end_turn')) })
    } else if (failNext) {
      await route.fulfill({ status: 401, contentType: 'application/json', headers, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) })
    } else {
      const { blocks, stop } = reply(lastUserText(body))
      await route.fulfill({ status: 200, contentType: 'text/event-stream', headers, body: sse(blocks, stop) })
    }
  })

  await page.goto('./')
  await page.getByRole('button', { name: 'New game' }).click()
  await page.getByLabel('Claude API key').fill('sk-ant-e2e-test-key')
  await page.getByRole('button', { name: 'Check and save key' }).click()
  await page.getByRole('button', { name: /Ines Varga/ }).click()
  await page.getByRole('button', { name: 'Begin', exact: true }).click()
  await expect(page.getByTestId('story-log')).toContainText('smells of rain')

  failNext = true
  await page.getByTestId('choices').getByRole('button', { name: 'Watch the room' }).click()
  await expect(page.getByRole('alert')).toContainText('did not accept this API key')
  failNext = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: 'Roll the die' })).toBeVisible()
})

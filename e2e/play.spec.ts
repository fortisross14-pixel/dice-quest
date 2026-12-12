import { expect, test, type Page } from '@playwright/test'

// Plays the game in a browser. The first test has no AI at all (as on GitHub
// Pages); the second runs inside a stand-in for the Claude artifact runtime,
// with a fake Claude, a fake database and a fake signed-in user.

async function start(page: Page) {
  await page.getByRole('button', { name: 'New game' }).click()
  await page.getByRole('button', { name: /Dani Okafor/ }).click()
  await page.getByRole('button', { name: 'Begin', exact: true }).click()
  await expect(page.getByTestId('story-log')).toContainText('Rain ticks on the windows')
}

async function rollIfAsked(page: Page) {
  const roll = page.getByRole('button', { name: 'Roll the die' })
  await roll.click()
  await expect(page.getByTestId('pending-roll')).toHaveCount(0, { timeout: 5000 })
}

test('without the AI: keywords, the envelope roll, and buttons', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText(/read by keywords/)).toBeVisible()
  await start(page)
  await expect(page.getByRole('button', { name: 'AI off' })).toBeVisible()

  // A suggested action is already understood: no AI needed. It asks for a roll.
  await page.getByTestId('choices').getByRole('button', { name: 'Ask Mara what was left for you' }).click()
  await expect(page.getByTestId('pending-roll')).toContainText('Empathy')
  await rollIfAsked(page)
  await expect(page.getByTestId('story-log')).toContainText(/You're who it's for|come back when you can say who sent you/)

  // Typed lines are read by keywords.
  const box = page.getByLabel('What do you do?')
  await box.fill('look at the jukebox')
  await box.press('Enter')
  await expect(page.getByTestId('story-log')).toContainText('Examine · Jukebox')
  await expect(page.getByTestId('story-log')).toContainText('Half the buttons stick')
})

const FAKE_RUNTIME = () => {
  const docs = new Map<string, unknown>()
  const snap = (path: string) => ({ id: path.split('/').pop(), exists: docs.has(path), data: () => (docs.has(path) ? structuredClone(docs.get(path)) : undefined) })
  const doc = (path: string): unknown => ({
    id: path.split('/').pop(),
    get: async () => snap(path),
    set: async (data: unknown) => void docs.set(path, structuredClone(data)),
    delete: async () => void docs.delete(path),
    collection: (sub: string) => collection(`${path}/${sub}`),
  })
  const collection = (path: string): unknown => ({
    doc: (id: string) => doc(`${path}/${id}`),
    get: async () => ({ docs: [...docs.keys()].filter((key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/')).map(snap) }),
  })
  const prompts: string[] = []
  const sample = Object.assign(async () => ({ text: '', truncated: false }), {
    json: async (input: string | { content: string }[]) => {
      const text = typeof input === 'string' ? input : input.map((turn) => turn.content).join('\n')
      prompts.push(text)
      const line = /<player_line[^>]*>\n([\s\S]*?)\n<\/player_line>/.exec(text)?.[1] ?? ''
      await new Promise((resolve) => setTimeout(resolve, 150))
      if (/kick/i.test(line)) return { kind: 'action', verb: 'attack', target: 'npc_desmond_pike', summary: 'Kick his ass' }
      if (/time/i.test(line)) return { kind: 'question', answer: 'The clock over the till says 3:07, but your phone says twenty to ten.' }
      return { kind: 'unclear', options: [{ label: 'Talk to Mara', intent: { kind: 'say', to: 'npc_mara_voss', tone: 'chat', line: 'hi', reply: '"Evening."' } }] }
    },
  })
  const capabilities: Record<string, unknown> = {
    sample,
    db: { doc, collection },
    user: { id: async () => 'u_e2e' },
    downloads: null,
  }
  ;(window as unknown as { claude: unknown; __prompts: string[] }).claude = { use: async (name: string) => capabilities[name] ?? null }
  ;(window as unknown as { __prompts: string[] }).__prompts = prompts
}

test('as a Claude artifact: Claude reads the line, the rules play it', async ({ page }) => {
  await page.addInitScript(FAKE_RUNTIME)
  await page.goto('./')
  await expect(page.getByText(/Claude reads it, on your Claude plan/)).toBeVisible()
  await start(page)
  await expect(page.getByRole('button', { name: 'AI on' })).toBeVisible()

  const box = page.getByLabel('What do you do?')
  await box.fill('Kick that guy\'s ass!')
  await box.press('Enter')
  await expect(page.getByTestId('story-log')).toContainText('Attack · Desmond Pike')
  await expect(page.getByTestId('pending-roll')).toContainText('Brawl')
  await rollIfAsked(page)
  await expect(page.getByRole('button', { name: 'Desmond Pike' })).toBeVisible()

  await box.fill('what time is it?')
  await box.press('Enter')
  await expect(page.getByTestId('story-log')).toContainText('your phone says twenty to ten')

  // One small request per typed line, with the scene in it and no secrets.
  const prompts = await page.evaluate(() => (window as unknown as { __prompts: string[] }).__prompts)
  expect(prompts).toHaveLength(2)
  expect(prompts[0]).toContain('[npc_desmond_pike] Desmond Pike')

  // Saves go to the Claude account.
  await page.getByRole('button', { name: 'Saves' }).click()
  await expect(page.getByText('to your Claude account')).toBeVisible()
  await expect(page.getByText('Autosave')).toBeVisible()
})

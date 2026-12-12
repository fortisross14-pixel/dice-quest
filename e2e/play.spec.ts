import { expect, test, type Page } from '@playwright/test'

// Plays the game in a browser. The first test has no AI at all (as on GitHub
// Pages); the others run inside a stand-in for the Claude artifact runtime,
// with a fake Claude, a fake database and a fake signed-in user.

async function start(page: Page) {
  await page.getByRole('button', { name: 'New game' }).click()
  await page.getByRole('button', { name: /Dani Okafor/ }).click()
  await page.getByLabel(/Why are you coming/).fill('A cousin promised me work.')
  await page.getByRole('button', { name: 'Arrive in town' }).click()
  await expect(page.getByTestId('story-log')).toContainText('Tallow Street')
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dice-quest:settings', JSON.stringify({ graphics: 'flat' })))
})

async function roll(page: Page) {
  await page.getByRole('button', { name: 'Roll the die' }).click()
  await expect(page.getByTestId('pending-roll')).toHaveCount(0, { timeout: 5000 })
}

test('without the AI: a stranger in town learns a name, and keywords work', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText(/read by keywords/)).toBeVisible()
  await start(page)
  await expect(page.getByRole('button', { name: 'AI off' })).toBeVisible()
  await expect(page.getByTestId('story-log')).toContainText('A cousin promised me work.')

  // Nobody's name is known yet; asking is a suggested action.
  const ask = page.getByTestId('choices').getByRole('button', { name: /^Ask .* their name$/ }).first()
  await ask.click()
  await expect(page.getByTestId('story-log')).toContainText('You now know them as')

  const box = page.getByLabel('What do you do?')
  await box.fill('look at the parked van')
  await box.press('Enter')
  await expect(page.getByTestId('story-log')).toContainText('Examine · Parked van')
  await expect(page.getByTestId('story-log')).toContainText('grey panel van')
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
      await new Promise((resolve) => setTimeout(resolve, 100))
      // The town: reply with something unusable, so the built-in town is used.
      if (text.includes('starting situation for one playthrough')) return { people: [] }
      const line = /<player_line[^>]*>\n([\s\S]*?)\n<\/player_line>/.exec(text)?.[1] ?? ''
      const someone = /- \[(npc_[a-z0-9_]+)\]/.exec(text.split('PEOPLE HERE:')[1] ?? '')?.[1]
      if (/kick/i.test(line) && someone) return { kind: 'action', verb: 'attack', target: someone, summary: 'Kick their ass' }
      if (/time/i.test(line)) return { kind: 'question', answer: 'Your phone says half past four.' }
      return { kind: 'refuse', reason: 'Try something else.' }
    },
  })
  const capabilities: Record<string, unknown> = { sample, db: { doc, collection }, user: { id: async () => 'u_e2e' }, downloads: null }
  ;(window as unknown as { claude: unknown }).claude = { use: async (name: string) => capabilities[name] ?? null }
  ;(window as unknown as { __prompts: string[] }).__prompts = prompts
}

test('as a Claude artifact: a question, then "Kick their ass!" starts a turn-based fight', async ({ page }) => {
  await page.addInitScript(FAKE_RUNTIME)
  await page.goto('./')
  await expect(page.getByText(/Claude reads it, on your Claude plan/)).toBeVisible()
  await start(page)
  await expect(page.getByRole('button', { name: 'AI on' })).toBeVisible()
  // Claude's town did not fit, so the built-in one was used, and the game says so.
  await expect(page.getByTestId('story-log')).toContainText('built-in town')

  const box = page.getByLabel('What do you do?')
  await box.fill('what time is it?')
  await box.press('Enter')
  await expect(page.getByTestId('story-log')).toContainText('half past four')

  await box.fill('Kick their ass!')
  await box.press('Enter')
  await expect(page.getByTestId('story-log')).toContainText('Fight! Initiative')
  await expect(page.getByTestId('combat-bar')).toBeVisible()

  // Play the fight out with the buttons until it ends one way or another.
  for (let turn = 0; turn < 30; turn++) {
    if (await page.getByTestId('combat-bar').count() === 0) break
    if (await page.getByTestId('pending-roll').count()) await roll(page)
    const end = page.getByRole('button', { name: 'End turn' })
    // The fight can end between the check and the click.
    if (await end.isEnabled().catch(() => false)) await end.click({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(150)
  }
  await expect(page.getByTestId('combat-bar')).toHaveCount(0)

  const prompts = await page.evaluate(() => (window as unknown as { __prompts: string[] }).__prompts)
  expect(prompts.filter((prompt) => prompt.includes('<player_line'))).toHaveLength(2)

  await page.getByRole('button', { name: 'Saves' }).click()
  await expect(page.getByText('to your Claude account')).toBeVisible()
  await expect(page.getByText('Autosave')).toBeVisible()
})

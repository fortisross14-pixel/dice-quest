import { expect, test } from '@playwright/test'

// The game on a phone held upright: everything reachable by touch, nothing off screen.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dice-quest:settings', JSON.stringify({ graphics: 'flat' })))
})

test('plays on a phone: menu, map close-up, suggestions and typing', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'New game' }).tap()
  await page.getByRole('button', { name: /Dani Okafor/ }).tap()
  await page.getByRole('button', { name: 'Arrive in town' }).tap()
  const choices = page.getByTestId('choices')
  await expect(choices.getByRole('button').first()).toBeVisible()

  // The page itself never scrolls sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)

  // The map is a close-up that can show the whole place.
  await expect(page.getByTestId('stage')).toBeVisible()
  await page.getByRole('button', { name: 'Whole map' }).tap()
  await expect(page.getByRole('button', { name: 'Close-up' })).toBeVisible()

  // Every screen is in the menu.
  await page.getByRole('button', { name: 'Menu' }).tap()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  await menu.getByRole('button', { name: 'Journal' }).tap()
  const journal = page.getByRole('dialog', { name: 'Journal' })
  await expect(journal).toBeVisible()
  const box = await journal.boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(380)
  await journal.getByRole('button', { name: 'Close' }).tap()

  // A suggestion and a typed line both work.
  const story = page.getByTestId('story-log')
  const before = (await story.innerText()).length
  await choices.getByRole('button').first().tap()
  await expect.poll(async () => (await story.innerText()).length).toBeGreaterThan(before)
  const input = page.getByLabel('What do you do?')
  await input.fill('look at the parked van')
  await input.press('Enter')
  await expect(page.getByTestId('story-log')).toContainText('grey panel van')
})

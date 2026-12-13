import { expect, test, type Page } from '@playwright/test'

// Buying at a stand, the effects of a turn, and getting around people's pages.

/** Streets are bigger than the screen: zoom out to the whole map before clicking far things. */
async function wholeMap(page: Page) {
  const button = page.getByRole('button', { name: 'Whole map' })
  if (await button.count()) await button.click()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dice-quest:settings', JSON.stringify({ graphics: 'flat' })))
})

test('buy at a stand, see what changed, and go back and forth between people', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'New game' }).click()
  await page.getByRole('button', { name: /Dani Okafor/ }).click()
  await page.getByRole('button', { name: 'Arrive in town' }).click()
  await expect(page.getByTestId('choices').getByRole('button').first()).toBeVisible()
  const story = page.getByTestId('story-log')

  // No shop button: you buy at the noodle counter itself.
  await expect(page.getByRole('button', { name: 'Buy something' })).toHaveCount(0)
  await wholeMap(page)
  await page.getByRole('button', { name: 'Noodle counter', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Buy…' }).click()
  await page.getByTestId('shop').getByRole('button', { name: /Buy Umbrella/ }).click()
  await expect(story).toContainText('−$12')
  await expect(page.locator('.effect', { hasText: 'Umbrella' })).toBeVisible()

  // Ask a name: you get a name, then the face opens their page, and Back returns to the story.
  await page.getByTestId('choices').getByRole('button', { name: /their name$/ }).first().click()
  await expect(story).toContainText('You now know them as')
  await page.locator('.face-button').last().click()
  const person = page.getByRole('dialog').last()
  await expect(person.getByRole('button', { name: 'Story' })).toBeVisible()
  await person.getByRole('button', { name: 'Story' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // From the People list, Back returns to the list.
  await page.getByRole('button', { name: 'People', exact: true }).click()
  const list = page.getByRole('dialog', { name: 'People' })
  await list.getByRole('listitem').first().click()
  await page.getByRole('button', { name: 'People', exact: true }).last().click()
  await expect(page.getByRole('dialog', { name: 'People' })).toBeVisible()
})

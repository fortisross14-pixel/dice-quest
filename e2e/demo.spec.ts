import { expect, test } from '@playwright/test'

// Plays the free demo end to end with the scripted game master: no API key, no cost.
test('demo: create a character, play a scene, roll, save and reload', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Dice Quest' })).toBeVisible()
  await page.getByRole('button', { name: 'Try the free demo' }).click()

  // Character creation: pick a ready-made character, break the sheet, fix it.
  await page.getByRole('button', { name: /Leo Marsh/ }).click()
  const begin = page.getByRole('button', { name: 'Begin', exact: true })
  await expect(begin).toBeEnabled()
  await page.getByRole('button', { name: /^Tech/ }).click()
  await expect(page.getByText('Pick exactly 6 trained skills (7 picked).')).toBeVisible()
  await expect(begin).toBeDisabled()
  await page.getByRole('button', { name: /^Tech/ }).click()
  await begin.click()

  // Opening scene: narration, people, suggested actions.
  const story = page.getByTestId('story-log')
  await expect(story).toContainText('Rain ticks on the windows')
  await expect(page.getByRole('button', { name: /Mara Voss/ })).toBeVisible()
  const choices = page.getByTestId('choices')
  await expect(choices.getByRole('button')).toHaveCount(3)

  // A suggested action leads to a visible check that the player rolls.
  await choices.getByRole('button', { name: 'Ask Mara what was left for you' }).click()
  const pending = page.getByTestId('pending-roll')
  await expect(pending).toContainText('Leo Marsh · Empathy')
  await expect(pending).toContainText('Trained')
  await pending.getByRole('button', { name: 'Roll the die' }).click()
  await expect(story.locator('.roll .grade')).toBeVisible()
  await expect(story.locator('.chip').first()).toBeVisible()
  await expect(choices.getByRole('button')).toHaveCount(3)

  // Free text works, and the context menu on a person offers actions.
  await page.getByLabel('What do you do?').fill('I buy the old man a drink and ask about that night.')
  await page.getByRole('button', { name: 'Do it' }).click()
  await expect(story).toContainText('You felt that one too')
  await page.getByRole('button', { name: /Old Anselm/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Talk' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Something else…' }).click()
  await expect(page.getByLabel('What do you do?')).toHaveValue('To Old Anselm: ')

  // The journal remembers what was established.
  await page.getByRole('button', { name: 'Journal' }).click()
  await page.getByRole('button', { name: 'Story so far' }).click()
  await expect(page.getByText(/A stutter froze the Stopped Clock/)).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()

  // Autosave: reloading the page offers Continue and restores the story.
  await page.reload()
  await page.getByRole('button', { name: /Continue/ }).click()
  await expect(page.getByTestId('story-log')).toContainText('You felt that one too')
  await expect(page.getByTestId('choices').getByRole('button')).toHaveCount(2)
})

test('new game without a key asks for one and offers the demo', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'New game' }).click()
  await expect(page.getByRole('heading', { name: 'Connect the game master' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check and save key' })).toBeDisabled()
  await page.getByRole('button', { name: 'Play the free demo instead' }).click()
  await expect(page.getByRole('heading', { name: 'Who are you in Saint Corvin?' })).toBeVisible()
})

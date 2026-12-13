import { expect, test, type Page } from '@playwright/test'

// The 3D view: drawn, lined up with the clickable map, and switchable to the flat map.

/** Streets are bigger than the screen: zoom out to the whole map before clicking far things. */
async function wholeMap(page: Page) {
  const button = page.getByRole('button', { name: 'Whole map' })
  if (await button.count()) await button.click()
}

async function startDemo(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'New game' }).click()
  await page.getByRole('button', { name: /Dani Okafor/ }).click()
  await page.getByRole('button', { name: 'Arrive in town' }).click()
  await expect(page.getByTestId('choices').getByRole('button').first()).toBeVisible()
  // New games start on Tallow Street; the map tests start in the bar next door.
  await wholeMap(page)
  await page.getByRole('button', { name: 'Way out: The Stopped Clock' }).click()
  await page.getByRole('menuitem', { name: /Go there/ }).click()
  await expect(page.getByTestId('stage')).toHaveAttribute('data-location', 'loc_stopped_clock')
}

test('places are drawn in 3D, and Settings can switch to the flat map', async ({ page }) => {
  await startDemo(page)
  const stage = page.getByTestId('stage')
  await expect(stage).toHaveAttribute('data-view', '3d')
  await expect(page.getByTestId('stage-3d')).toBeVisible()
  // The canvas really has a picture on it: a flat colour would compress to almost nothing.
  await page.waitForTimeout(600)
  const picture = await page.getByTestId('stage-3d').screenshot()
  expect(picture.length).toBeGreaterThan(40_000)

  await page.getByRole('button', { name: 'Settings' }).first().click()
  await page.getByLabel('Scenes').selectOption('flat')
  await expect(stage).toHaveAttribute('data-view', 'flat')
  await expect(page.getByTestId('stage-3d')).toHaveCount(0)
})

test('Settings can take you back to the main menu, and Continue picks the game up again', async ({ page }) => {
  await startDemo(page)
  await page.getByRole('button', { name: 'Settings' }).first().click()
  await page.getByRole('button', { name: 'Back to main menu' }).click()
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible()
  await page.getByRole('button', { name: /Continue/ }).click()
  await expect(page.getByTestId('stage')).toHaveAttribute('data-location', 'loc_stopped_clock')
})

import { expect, test, type Page } from '@playwright/test'

// Walking, doors and the city map, played in the free demo with the mouse only.

async function startDemo(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Try the free demo' }).click()
  await page.getByRole('button', { name: /Dani Okafor/ }).click()
  await page.getByRole('button', { name: 'Begin', exact: true }).click()
  await expect(page.getByTestId('choices').getByRole('button')).toHaveCount(3)
}

function distance(a: string, b: string): number {
  const [ax, ay] = a.split(',').map(Number)
  const [bx, by] = b.split(',').map(Number)
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by))
}

test('walk around a place, act on a thing, leave by a door', async ({ page }) => {
  await startDemo(page)
  const stage = page.getByTestId('stage')
  const player = page.getByTestId('player-token')
  await expect(stage).toHaveAttribute('data-location', 'loc_stopped_clock')
  await expect(player).toHaveAttribute('data-pos', '8,11')

  // Clicking open floor walks there. It is free: the story does not change.
  const story = page.getByTestId('story-log')
  const before = await story.innerText()
  await page.locator('[data-tile="12,6"]').click()
  await expect(player).toHaveAttribute('data-pos', '12,6')
  expect(await story.innerText()).toBe(before)

  // Acting on a thing walks the character over to it first.
  await page.getByRole('button', { name: 'Jukebox' }).click()
  await page.getByRole('menuitem', { name: 'Something else…' }).click()
  await expect(page.getByLabel('What do you do?')).toHaveValue('With the jukebox: ')
  const beside = await player.getAttribute('data-pos')
  expect(distance(beside!, '1,10')).toBeLessThanOrEqual(2)

  // A door leads to the next place; the party arrives just inside the matching door.
  await page.getByRole('button', { name: 'Way out: Tallow Street' }).click()
  await page.getByRole('menuitem', { name: /Go there/ }).click()
  await expect(stage).toHaveAttribute('data-location', 'loc_tallow_street')
  await expect(page.getByRole('heading', { name: 'Tallow Street' })).toBeVisible()
  await expect(story).toContainText('Tallow Street · 10 min')
  await expect(page.getByRole('button', { name: 'Way out: The Stopped Clock' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Way out: Your place' })).toBeVisible()
})

test('cross the city on the city map, and find the same spot after a reload', async ({ page }) => {
  await startDemo(page)
  await page.getByRole('button', { name: 'City map', exact: true }).click()
  const map = page.getByRole('dialog', { name: 'City map' })
  await expect(map.getByText('You are here', { exact: true }).first()).toBeVisible()
  await expect(map.getByRole('button', { name: 'Go to Tallow Street' })).toContainText('10 min')

  await map.getByRole('button', { name: /Saltmarsh Flats/ }).click()
  await map.getByRole('button', { name: 'Go to Gate Nine' }).click()
  const stage = page.getByTestId('stage')
  await expect(stage).toHaveAttribute('data-location', 'loc_gate_nine')
  await expect(page.getByTestId('story-log')).toContainText('Gate Nine · 30 min')
  await expect(page.getByRole('button', { name: 'Rosalind Achebe' })).toBeVisible()

  // The map is locked until the game master has described the arrival and the turn is saved.
  await expect(page.getByRole('button', { name: 'Rosalind Achebe' })).not.toHaveClass(/locked/)
  await page.locator('[data-tile="4,10"]').click()
  await expect(page.getByTestId('player-token')).toHaveAttribute('data-pos', '4,10')

  // Walking is saved in the background; wait for it to land before reloading.
  await expect.poll(() => page.evaluate(() => new Promise<string>((resolve) => {
    const open = indexedDB.open('dice-quest')
    open.onsuccess = () => {
      const all = open.result.transaction('saves').objectStore('saves').getAll()
      all.onsuccess = () => {
        const pos = all.result[0]?.state.actors.pc.pos
        open.result.close()
        resolve(pos ? `${pos.x},${pos.y}` : '')
      }
    }
  }))).toBe('4,10')

  await page.reload()
  await page.getByRole('button', { name: /Continue/ }).click()
  await expect(page.getByTestId('stage')).toHaveAttribute('data-location', 'loc_gate_nine')
  await expect(page.getByTestId('player-token')).toHaveAttribute('data-pos', '4,10')
})

import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { applyTool } from '../src/engine/tools'
import { autosave, exportSave, importSave, listSaves, loadSave, saveManual } from '../src/store/saves'
import { newGame } from './helpers'

describe('saves', () => {
  it('round-trips a game through export and import', () => {
    const state = newGame()
    applyTool(state, 'give_item', { name: 'Brass key', description: '', quantity: 1 })
    const text = exportSave(state)
    expect(importSave(text)).toEqual(state)
  })

  it('never contains anything that looks like an API key', () => {
    expect(exportSave(newGame())).not.toMatch(/sk-ant|apiKey|api_key/i)
  })

  it('rejects files that are not saves', () => {
    expect(() => importSave('hello')).toThrow('not a Dice Quest save')
    expect(() => importSave('{"format":"other"}')).toThrow('not a Dice Quest save')
    expect(() => importSave(JSON.stringify({ format: 'dice-quest-save', state: { version: 99 } }))).toThrow('damaged')
    const broken = JSON.parse(exportSave(newGame()))
    broken.state.playerId = 'nobody'
    expect(() => importSave(JSON.stringify(broken))).toThrow('damaged')
  })

  it('keeps one autosave per campaign and lists newest first', async () => {
    const state = newGame()
    await autosave(state)
    await autosave(state)
    await saveManual(state, 'Before the bar fight')
    const saves = await listSaves()
    expect(saves.map((save) => save.kind).sort()).toEqual(['auto', 'manual'])
    expect(saves[0].summary).toContain('Dani Okafor')
    expect(await loadSave(saves[0].id)).toEqual(state)
  })
})

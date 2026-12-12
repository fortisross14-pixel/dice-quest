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

  it('brings a save from before maps existed up to date', () => {
    // Rebuild what a version 1 save looked like: no maps, no positions, no hubs.
    const old = JSON.parse(exportSave(newGame()))
    old.state.version = 1
    for (const id of Object.keys(old.state.locations)) {
      const location = old.state.locations[id]
      if (location.hub && id !== 'loc_tallow_street') {
        delete old.state.locations[id]
        continue
      }
      delete location.map
      delete location.hub
      for (const object of location.objects) delete object.pos
    }
    for (const id of Object.keys(old.state.actors)) {
      const actor = old.state.actors[id]
      if (!old.state.locations[actor.locationId]) delete old.state.actors[id]
      else delete actor.pos
    }
    old.state.party.money = 77

    const state = importSave(JSON.stringify(old))
    expect(state.version).toBe(2)
    expect(state.party.money).toBe(77)
    expect(state.actors.pc.pos).not.toBeNull()
    expect(state.actors.npc_mara_voss.pos).toEqual(newGame().actors.npc_mara_voss.pos)
    expect(state.locations.loc_stopped_clock.map.rows).toHaveLength(14)
    expect(state.locations.loc_stopped_clock.objects.every((object) => object.pos)).toBe(true)
    expect(state.locations.loc_tallow_street.hub).toBe(true)
    expect(state.locations.loc_gate_nine.hub).toBe(true)
    expect(state.actors.npc_rosalind_achebe.pos).not.toBeNull()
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

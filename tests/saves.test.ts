import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { applyTool } from '../src/engine/tools'
import { AccountSaveStore, BrowserSaveStore, autosaveInfo, coalescing, exportSave, importSave, manualInfo } from '../src/store/saves'
import { fakeDb } from './helpers'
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

  it('refuses a save from a newer version of the game, with a message', () => {
    const newer = JSON.parse(exportSave(newGame()))
    newer.state.version += 1
    expect(() => importSave(JSON.stringify(newer))).toThrow('newer version')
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
    expect(state.version).toBe(6)
    expect(state.flags).toEqual(old.state.flags)
    expect(state.party.money).toBe(77)
    expect(state.actors.pc.pos).not.toBeNull()
    expect(state.actors.npc_mara_voss.pos).toEqual(newGame().actors.npc_mara_voss.pos)
    expect(state.locations.loc_stopped_clock.map.rows).toHaveLength(14)
    expect(state.locations.loc_stopped_clock.objects.every((object) => object.pos)).toBe(true)
    expect(state.locations.loc_tallow_street.hub).toBe(true)
    expect(state.locations.loc_gate_nine.hub).toBe(true)
    expect(state.actors.npc_rosalind_achebe.pos).not.toBeNull()
  })

  it('brings a save from the API-key version up to date', () => {
    const old = JSON.parse(exportSave(newGame()))
    old.state.version = 2
    old.state.demo = false
    old.state.chapter = { number: 1, campaignBlock: 'x', messages: [{ role: 'user', content: 'hi' }], pendingToolResults: [], lastInputTokens: 0 }
    old.state.spend = { usd: 1.2 }
    old.state.choices = ['Open the envelope']
    old.state.party.inventory.push({ id: 'item_brown_envelope', name: 'Brown envelope', description: '', quantity: 1 })
    delete old.state.flags
    const state = importSave(JSON.stringify(old))
    expect(state.version).toBe(6)
    expect(state).not.toHaveProperty('chapter')
    expect(state).not.toHaveProperty('spend')
    expect(state.choices).toEqual([])
    expect(state.flags.envelope_given).toBe(1)
    expect(state.town).toBeNull()
    expect(state.combat).toBeNull()
  })

  for (const [where, make] of [
    ['this browser', () => new BrowserSaveStore()],
    ['the Claude account', () => new AccountSaveStore(fakeDb(), 'u_test')],
  ] as const) {
    it(`keeps one autosave per campaign and lists newest first, in ${where}`, async () => {
      const store = make()
      const state = newGame()
      await store.put(autosaveInfo(state), state)
      await store.put(autosaveInfo(state), state)
      await new Promise((resolve) => setTimeout(resolve, 5))
      await store.put(manualInfo(state, 'Before the bar fight'), state)
      const saves = await store.list()
      expect(saves.map((save) => save.kind).sort()).toEqual(['auto', 'manual'])
      expect(saves[0].name).toBe('Before the bar fight')
      expect(saves[0].summary).toContain('Dani Okafor')
      expect(await store.load(saves[0].id)).toEqual(state)
      await store.remove(saves[0].id)
      expect(await store.list()).toHaveLength(1)
    })
  }

  it('splits a large save into pieces in the account and reads it back', async () => {
    const db = fakeDb()
    const store = new AccountSaveStore(db, 'u_test')
    const state = newGame()
    for (let index = 0; index < 400; index++) state.facts.push({ id: `fact_${index}`, subject: 'x', text: 'y'.repeat(600), day: 1 })
    await store.put(autosaveInfo(state), state)
    expect(db.paths().filter((path) => path.includes('/chunks/')).length).toBeGreaterThan(1)
    expect(db.largest()).toBeLessThan(256 * 1024)
    expect(await store.load(autosaveInfo(state).id)).toEqual(state)
  })

  it('makes one write for a burst of autosaves', async () => {
    const db = fakeDb()
    const store = new AccountSaveStore(db, 'u_test')
    const save = coalescing(store)
    const state = newGame()
    await Promise.all([save(state), save({ ...state, nextLogId: 2 }), save({ ...state, nextLogId: 3 })])
    expect((await store.load(autosaveInfo(state).id))?.nextLogId).toBe(3)
    // No more writes than two saves would make: the burst is coalesced.
    const single = fakeDb()
    await new AccountSaveStore(single, 'u_test').put(autosaveInfo(state), state)
    expect(db.writes()).toBeLessThanOrEqual(single.writes() * 2)
  })
})

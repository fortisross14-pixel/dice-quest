import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
import { formatClock } from '../engine/state'
import { SAVE_VERSION, type GameState } from '../engine/types'
import { OLDEST_SAVE_VERSION, migrateState } from './migrate'

export interface SaveRecord {
  id: string
  kind: 'auto' | 'manual'
  campaignId: string
  name: string
  updatedAt: number
  summary: string
  state: GameState
}

export type SaveInfo = Omit<SaveRecord, 'state'>

class SaveDb extends Dexie {
  saves!: Table<SaveRecord, string>
  constructor() {
    super('dice-quest')
    this.version(1).stores({ saves: 'id, updatedAt, campaignId' })
  }
}

const db = new SaveDb()

function summarise(state: GameState): string {
  const player = state.actors[state.playerId]
  const place = state.locations[state.currentLocationId]
  return `${player.name}, level ${player.level} · ${place.name} · ${formatClock(state.clock)}`
}

function record(state: GameState, id: string, kind: SaveRecord['kind'], name: string): SaveRecord {
  return { id, kind, campaignId: state.campaignId, name, updatedAt: Date.now(), summary: summarise(state), state }
}

/** One rolling autosave per campaign, overwritten after every turn. */
export async function autosave(state: GameState): Promise<void> {
  await db.saves.put(record(state, `auto:${state.campaignId}`, 'auto', 'Autosave'))
}

export async function saveManual(state: GameState, name: string): Promise<void> {
  const id = `manual:${state.campaignId}:${Date.now()}`
  await db.saves.put(record(state, id, 'manual', name.trim() || 'Saved game'))
}

export async function listSaves(): Promise<SaveInfo[]> {
  const all = await db.saves.orderBy('updatedAt').reverse().toArray()
  return all.map(({ state: _state, ...info }) => info)
}

export async function loadSave(id: string): Promise<GameState | undefined> {
  const state = (await db.saves.get(id))?.state
  return state && migrateState(state)
}

export async function deleteSave(id: string): Promise<void> {
  await db.saves.delete(id)
}

// --- Export and import ---------------------------------------------------------

const ImportedState = z.looseObject({
  version: z.number().min(OLDEST_SAVE_VERSION).max(SAVE_VERSION),
  campaignId: z.string(),
  demo: z.boolean(),
  rng: z.object({ seed: z.number() }),
  clock: z.object({ day: z.number(), minute: z.number() }),
  playerId: z.string(),
  party: z.looseObject({ memberIds: z.array(z.string()), money: z.number(), inventory: z.array(z.unknown()) }),
  actors: z.record(z.string(), z.looseObject({ id: z.string(), name: z.string() })),
  locations: z.record(z.string(), z.looseObject({ id: z.string(), name: z.string() })),
  districts: z.array(z.string()),
  currentLocationId: z.string(),
  quests: z.record(z.string(), z.unknown()),
  facts: z.array(z.unknown()),
  journal: z.array(z.unknown()),
  log: z.array(z.unknown()),
  nextLogId: z.number(),
  choices: z.array(z.string()),
  chapter: z.looseObject({ number: z.number(), messages: z.array(z.unknown()), pendingToolResults: z.array(z.unknown()) }),
  spend: z.looseObject({ usd: z.number() }),
})

export function exportSave(state: GameState): string {
  return JSON.stringify({ format: 'dice-quest-save', state }, null, 2)
}

/** Parses an exported file. Throws with a readable message if it is not a valid save. */
export function importSave(text: string): GameState {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('This file is not a Dice Quest save.')
  }
  const wrapper = parsed as { format?: string; state?: unknown }
  if (wrapper?.format !== 'dice-quest-save') throw new Error('This file is not a Dice Quest save.')
  const result = ImportedState.safeParse(wrapper.state)
  if (!result.success) throw new Error('This save file is damaged or from a different version of the game.')
  const state = result.data as unknown as GameState
  if (!state.actors[state.playerId] || !state.locations[state.currentLocationId]) {
    throw new Error('This save file is damaged.')
  }
  return migrateState(state)
}

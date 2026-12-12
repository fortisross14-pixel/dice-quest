import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
import { formatClock } from '../engine/state'
import { SAVE_VERSION, type GameState } from '../engine/types'
import type { DbApi } from '../platform/claude'
import { OLDEST_SAVE_VERSION, migrateState } from './migrate'

export interface SaveInfo {
  id: string
  kind: 'auto' | 'manual'
  campaignId: string
  name: string
  updatedAt: number
  summary: string
}

/** Where saves live: the player's Claude account (in the artifact) or this browser (anywhere else). */
export interface SaveStore {
  readonly where: 'account' | 'browser'
  list(): Promise<SaveInfo[]>
  load(id: string): Promise<GameState | undefined>
  put(info: SaveInfo, state: GameState): Promise<void>
  remove(id: string): Promise<void>
}

function summarise(state: GameState): string {
  const player = state.actors[state.playerId]
  const place = state.locations[state.currentLocationId]
  return `${player.name}, level ${player.level} · ${place.name} · ${formatClock(state.clock)}`
}

export function autosaveInfo(state: GameState): SaveInfo {
  return { id: `auto-${state.campaignId}`, kind: 'auto', campaignId: state.campaignId, name: 'Autosave', updatedAt: Date.now(), summary: summarise(state) }
}

export function manualInfo(state: GameState, name: string): SaveInfo {
  return {
    id: `manual-${state.campaignId}-${Date.now()}`, kind: 'manual', campaignId: state.campaignId,
    name: name.trim() || 'Saved game', updatedAt: Date.now(), summary: summarise(state),
  }
}

// --- In this browser (IndexedDB) --------------------------------------------------

interface SaveRecord extends SaveInfo {
  state: GameState
}

class SaveDb extends Dexie {
  saves!: Table<SaveRecord, string>
  constructor() {
    super('dice-quest')
    this.version(1).stores({ saves: 'id, updatedAt, campaignId' })
  }
}

export class BrowserSaveStore implements SaveStore {
  readonly where = 'browser' as const
  private db = new SaveDb()

  async list(): Promise<SaveInfo[]> {
    const all = await this.db.saves.orderBy('updatedAt').reverse().toArray()
    return all.map(({ state: _state, ...info }) => info)
  }

  async load(id: string): Promise<GameState | undefined> {
    const state = (await this.db.saves.get(id))?.state
    return state && migrateState(state)
  }

  async put(info: SaveInfo, state: GameState): Promise<void> {
    await this.db.saves.put({ ...info, state })
  }

  async remove(id: string): Promise<void> {
    await this.db.saves.delete(id)
  }
}

// --- In the player's Claude account (the artifact's private db area) -------------

/** Documents are capped at 256 KiB, so a save is split into pieces of this many characters. */
const CHUNK = 120_000

/**
 * Layout, all private to the player:
 *   data/users/<id>/<saveId>                  the save's details and how many pieces it has
 *   data/users/<id>/<saveId>/chunks/<n>       the game state as JSON, in pieces
 * Pieces carry the revision of the details document that names them, so a
 * half-written save is never read as a whole one.
 */
export class AccountSaveStore implements SaveStore {
  readonly where = 'account' as const
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly db: DbApi,
    private readonly userId: string,
  ) {}

  private saves() {
    return this.db.collection(`data/users/${this.userId}`)
  }

  /** One write at a time, in order. */
  private serial<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task)
    this.queue = next.catch(() => {})
    return next
  }

  async list(): Promise<SaveInfo[]> {
    const snapshot = await this.saves().get()
    return snapshot.docs
      .map((doc) => doc.data() as (SaveInfo & { chunks?: number }) | undefined)
      .filter((info): info is SaveInfo => !!info && typeof info.id === 'string' && typeof info.updatedAt === 'number')
      .map(({ id, kind, campaignId, name, updatedAt, summary }) => ({ id, kind, campaignId, name, updatedAt, summary }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async load(id: string): Promise<GameState | undefined> {
    const meta = await this.saves().doc(id).get()
    const info = meta.data() as { chunks?: number; rev?: string } | undefined
    if (!meta.exists || !info?.chunks || !info.rev) return undefined
    const pieces: string[] = []
    for (let index = 0; index < info.chunks; index++) {
      const piece = (await this.saves().doc(id).collection('chunks').doc(String(index)).get()).data() as { rev?: string; text?: string } | undefined
      if (!piece || piece.rev !== info.rev || typeof piece.text !== 'string') throw new Error('This save is incomplete. Try the autosave or another slot.')
      pieces.push(piece.text)
    }
    return migrateState(JSON.parse(pieces.join('')) as GameState)
  }

  put(info: SaveInfo, state: GameState): Promise<void> {
    return this.serial(async () => {
      const text = JSON.stringify(state)
      const rev = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const count = Math.max(1, Math.ceil(text.length / CHUNK))
      const chunks = this.saves().doc(info.id).collection('chunks')
      for (let index = 0; index < count; index++) {
        await chunks.doc(String(index)).set({ rev, text: text.slice(index * CHUNK, (index + 1) * CHUNK) })
      }
      await this.saves().doc(info.id).set({ ...info, chunks: count, rev })
    })
  }

  remove(id: string): Promise<void> {
    return this.serial(async () => {
      const meta = (await this.saves().doc(id).get()).data() as { chunks?: number } | undefined
      await this.saves().doc(id).delete()
      for (let index = 0; index < (meta?.chunks ?? 0); index++) {
        await this.saves().doc(id).collection('chunks').doc(String(index)).delete()
      }
    })
  }
}

/** Keeps the newest autosave request and drops the ones it replaces, so a burst of turns makes one write. */
export function coalescing(store: SaveStore): (state: GameState) => Promise<void> {
  let latest: GameState | null = null
  let running: Promise<void> | null = null
  const drain = async () => {
    while (latest) {
      const state = latest
      latest = null
      await store.put(autosaveInfo(state), state)
    }
  }
  return (state) => {
    latest = state
    running ??= drain().finally(() => {
      running = null
    })
    return running
  }
}

// --- Export and import ---------------------------------------------------------

const ImportedState = z.looseObject({
  version: z.number().min(OLDEST_SAVE_VERSION).max(SAVE_VERSION),
  campaignId: z.string(),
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

import { PREMADES, WORLD } from '../src/content/world'
import { createGame } from '../src/engine/state'
import type { CheckPreview, CheckResult, GameState } from '../src/engine/types'
import type { DbApi, DocSnapshot } from '../src/platform/claude'
import type { PlayUi } from '../src/play/play'

export function newGame(premade = 0, seed = 12345): GameState {
  return createGame({ sheet: PREMADES[premade].sheet, world: WORLD, seed, campaignId: 'test' })
}

export interface RecordingUi extends PlayUi {
  rolls: CheckResult[]
  previews: CheckPreview[]
  published: GameState[]
  /** Set to make the next roll be cancelled before the die is thrown. */
  cancelNext: boolean
}

export function recordingUi(): RecordingUi {
  const ui: RecordingUi = {
    rolls: [],
    previews: [],
    published: [],
    cancelNext: false,
    publish: (state) => void ui.published.push(state),
    roll: async (preview, roll) => {
      ui.previews.push(preview)
      if (ui.cancelNext) {
        ui.cancelNext = false
        return false
      }
      ui.rolls.push(roll())
      return true
    },
  }
  return ui
}

/** An in-memory stand-in for the artifact's db, enough for the save store. */
export function fakeDb(): DbApi & { paths(): string[]; largest(): number; writes(): number } {
  const docs = new Map<string, Record<string, unknown>>()
  let writes = 0
  const snapshot = (path: string): DocSnapshot => {
    const data = docs.get(path)
    return { id: path.split('/').pop() ?? '', exists: !!data, data: () => (data ? structuredClone(data) : undefined) }
  }
  const doc = (path: string) => ({
    id: path.split('/').pop() ?? '',
    get: async () => snapshot(path),
    set: async (data: Record<string, unknown>) => {
      writes++
      docs.set(path, structuredClone(data))
    },
    delete: async () => void docs.delete(path),
    collection: (sub: string) => collection(`${path}/${sub}`),
  })
  const collection = (path: string) => ({
    doc: (id: string) => doc(`${path}/${id}`),
    get: async () => ({
      docs: [...docs.keys()].filter((key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/')).map(snapshot),
    }),
  })
  return {
    doc,
    collection,
    paths: () => [...docs.keys()],
    largest: () => Math.max(0, ...[...docs.values()].map((data) => JSON.stringify(data).length)),
    writes: () => writes,
  }
}

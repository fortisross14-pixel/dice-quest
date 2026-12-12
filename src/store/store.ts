import { produce } from 'immer'
import { create } from 'zustand'
import { approachTile, moveActor } from '../engine/map'
import type { Point } from '../engine/types'
import { START_HINT } from '../content/setting'
import { WORLD } from '../content/world'
import type { CharacterSheet } from '../engine/character'
import { createGame } from '../engine/state'
import type { CheckPreview, CheckResult, GameState } from '../engine/types'
import { ClaudeBackend, toGmError } from '../gm/claude'
import { createDemoBackend } from '../gm/scripted'
import { TurnRunner, proposeCharacter, type TurnInput, type TurnUi } from '../gm/turn'
import type { GmBackend } from '../gm/types'
import { autosave, deleteSave, exportSave, importSave, listSaves, loadSave, saveManual, type SaveInfo } from './saves'
import { loadApiKey, loadSettings, storeApiKey, storeSettings, type Settings } from './settings'

export type Screen = 'title' | 'key' | 'create' | 'game'
export type Modal = null | 'sheet' | 'inventory' | 'journal' | 'settings' | 'saves' | 'map'

/** A walk being shown on the map: the tiles a token passes through, start to finish. */
export interface Walk {
  id: number
  actorId: string
  path: Point[]
}

export interface PendingRoll {
  preview: CheckPreview
  result: CheckResult | null
}

export interface TurnError {
  message: string
  detail: string
}

interface Store {
  screen: Screen
  modal: Modal
  settings: Settings
  apiKey: string
  /** True while creating or playing without the AI. */
  demo: boolean
  /** The committed game: what is saved. */
  game: GameState | null
  /** The working copy while a game-master turn is running or has failed. */
  live: GameState | null
  busy: boolean
  status: string | null
  streaming: string
  pendingRoll: PendingRoll | null
  error: TurnError | null
  sessionUsd: number
  /** Set when the session spending limit stops a turn until the player decides. */
  limitHit: boolean
  /** Text put back into the input box after a cancelled turn. */
  restoredText: string
  saves: SaveInfo[]
  walk: Walk | null

  /** Walk the player's character to a tile. Free: no game-master turn. */
  moveTo(point: Point): void
  /** Walk the player's character next to something at this tile. */
  approach(target: Point): void
  go(screen: Screen): void
  openModal(modal: Modal): void
  updateSettings(patch: Partial<Settings>): void
  setApiKey(key: string): void
  testApiKey(key: string): Promise<void>
  startCreation(demo: boolean): void
  describeCharacter(description: string): Promise<CharacterSheet>
  newGame(sheet: CharacterSheet): Promise<void>
  begin(): Promise<void>
  act(text: string): Promise<void>
  travelTo(locationId: string): Promise<void>
  retry(): Promise<void>
  cancelTurn(): void
  rollNow(): void
  finishRoll(): void
  raiseLimit(): Promise<void>
  dismissLimit(): void
  refreshSaves(): Promise<void>
  saveNow(name: string): Promise<void>
  load(id: string): Promise<void>
  remove(id: string): Promise<void>
  exportCurrent(): string | null
  importFile(text: string): Promise<void>
  quitToTitle(): void
}

// Things that are not state: the running turn and the callbacks of an open roll.
let runner: TurnRunner | null = null
let pendingInput: TurnInput | null = null
let rollCallbacks: { roll: () => CheckResult; done: () => void } | null = null
let backendCache: { key: string; backend: GmBackend } | null = null
let walkCounter = 0

export const useStore = create<Store>((set, get) => {
  function backendFor(demo: boolean): GmBackend {
    if (demo) return createDemoBackend()
    const { apiKey, settings } = get()
    const key = `${apiKey}|${settings.model}`
    if (backendCache?.key !== key) {
      backendCache = { key, backend: new ClaudeBackend({ apiKey, model: settings.model }) }
    }
    return backendCache.backend
  }

  function addSpend(usd: number): void {
    if (!usd) return
    const settings = { ...get().settings, lifetimeUsd: get().settings.lifetimeUsd + usd }
    storeSettings(settings)
    set({ settings, sessionUsd: get().sessionUsd + usd })
  }

  const ui: TurnUi = {
    publish: (state) => set({ live: state }),
    streamText: (delta) => set({ streaming: get().streaming + delta }),
    streamReset: () => set({ streaming: '' }),
    status: (status) => set({ status }),
    spent: addSpend,
    roll: (preview, roll) =>
      new Promise<void>((resolve) => {
        rollCallbacks = { roll, done: resolve }
        set({ pendingRoll: { preview, result: null }, status: null })
      }),
  }

  async function execute(): Promise<void> {
    if (!runner) return
    const active = runner
    set({ busy: true, error: null })
    try {
      await active.run()
      runner = null
      pendingInput = null
      set({ game: active.work, live: null })
      await autosave(active.work).catch(() => {})
    } catch (error) {
      const gmError = toGmError(error)
      set({ live: active.work, error: { message: gmError.message, detail: gmError.detail } })
    } finally {
      rollCallbacks = null
      set({ busy: false, pendingRoll: null, status: null, streaming: '' })
    }
  }

  async function startTurn(input: TurnInput): Promise<void> {
    const { game, busy, settings, sessionUsd } = get()
    if (!game || busy || runner) return
    if (!game.demo && sessionUsd >= settings.sessionLimitUsd) {
      pendingInput = input
      set({ limitHit: true })
      return
    }
    pendingInput = input
    runner = new TurnRunner(game, input, {
      backend: backendFor(game.demo),
      ui,
      style: { tone: settings.tone, language: settings.language },
    })
    await execute()
  }

  function walkPlayer(to: Point): void {
    const { game, busy, error } = get()
    if (!game || busy || error || runner) return
    const from = game.actors[game.playerId].pos
    let path: Point[] | null = null
    const next = produce(game, (draft) => {
      path = moveActor(draft, draft.playerId, to)
    })
    const steps = path as Point[] | null
    if (!from || !steps || steps.length === 0) return
    set({ game: next, walk: { id: ++walkCounter, actorId: game.playerId, path: [from, ...steps] } })
    void autosave(next).catch(() => {})
  }

  return {
    screen: 'title',
    modal: null,
    walk: null,

    moveTo: walkPlayer,

    approach(target) {
      const game = get().game
      if (!game) return
      const tile = approachTile(game, game.playerId, target)
      if (tile) walkPlayer(tile)
    },

    settings: loadSettings(),
    apiKey: loadApiKey(),
    demo: false,
    game: null,
    live: null,
    busy: false,
    status: null,
    streaming: '',
    pendingRoll: null,
    error: null,
    sessionUsd: 0,
    limitHit: false,
    restoredText: '',
    saves: [],

    go: (screen) => set({ screen }),
    openModal: (modal) => set({ modal }),

    updateSettings(patch) {
      const settings = { ...get().settings, ...patch }
      storeSettings(settings)
      set({ settings })
    },

    setApiKey(key) {
      storeApiKey(key)
      backendCache = null
      set({ apiKey: key })
    },

    async testApiKey(key) {
      await new ClaudeBackend({ apiKey: key, model: get().settings.model }).testKey()
    },

    startCreation(demo) {
      set({ demo, screen: 'create' })
    },

    async describeCharacter(description) {
      try {
        const { sheet, usd } = await proposeCharacter(backendFor(get().demo), description)
        addSpend(usd)
        return sheet
      } catch (error) {
        throw toGmError(error)
      }
    },

    async newGame(sheet) {
      const seed = crypto.getRandomValues(new Int32Array(1))[0]
      const game = createGame({ sheet, world: WORLD, seed, campaignId: crypto.randomUUID(), demo: get().demo })
      runner = null
      set({ game, live: null, error: null, screen: 'game', modal: null, restoredText: '', walk: null })
      await startTurn({ kind: 'begin', hint: START_HINT })
    },

    async begin() {
      await startTurn({ kind: 'begin', hint: START_HINT })
    },

    async act(text) {
      const game = get().game
      if (!game || !text.trim()) return
      set({ restoredText: '' })
      await startTurn({ kind: 'action', actorId: game.playerId, text })
    },

    async travelTo(locationId) {
      await startTurn({ kind: 'travel', locationId })
    },

    async retry() {
      if (get().busy) return
      await execute()
    },

    cancelTurn() {
      if (get().busy) return
      const restoredText = pendingInput?.kind === 'action' ? pendingInput.text : ''
      runner = null
      pendingInput = null
      set({ live: null, error: null, restoredText })
    },

    rollNow() {
      const pending = get().pendingRoll
      if (!pending || pending.result || !rollCallbacks) return
      set({ pendingRoll: { ...pending, result: rollCallbacks.roll() } })
    },

    finishRoll() {
      const callbacks = rollCallbacks
      rollCallbacks = null
      set({ pendingRoll: null, status: 'The game master is thinking…' })
      callbacks?.done()
    },

    async raiseLimit() {
      const input = pendingInput
      const settings = get().settings
      get().updateSettings({ sessionLimitUsd: Math.max(settings.sessionLimitUsd, get().sessionUsd) + 2 })
      set({ limitHit: false })
      if (input) await startTurn(input)
    },

    dismissLimit() {
      const restoredText = pendingInput?.kind === 'action' ? pendingInput.text : ''
      pendingInput = null
      set({ limitHit: false, restoredText })
    },

    async refreshSaves() {
      set({ saves: await listSaves().catch(() => []) })
    },

    async saveNow(name) {
      const game = get().game
      if (!game) return
      await saveManual(game, name)
      await get().refreshSaves()
    },

    async load(id) {
      const game = await loadSave(id)
      if (!game) return
      runner = null
      pendingInput = null
      set({ game, live: null, error: null, demo: game.demo, screen: 'game', modal: null, restoredText: '', walk: null })
    },

    async remove(id) {
      await deleteSave(id)
      await get().refreshSaves()
    },

    exportCurrent() {
      const game = get().game
      return game ? exportSave(game) : null
    },

    async importFile(text) {
      const game = importSave(text)
      await autosave(game)
      runner = null
      pendingInput = null
      set({ game, live: null, error: null, demo: game.demo, screen: 'game', modal: null })
      await get().refreshSaves()
    },

    quitToTitle() {
      if (get().busy) return
      runner = null
      pendingInput = null
      set({ screen: 'title', modal: null, game: null, live: null, error: null })
      void get().refreshSaves()
    },
  }
})

/** The state to draw: the working copy during a turn, otherwise the committed game. */
export function useShownGame(): GameState | null {
  return useStore((state) => state.live ?? state.game)
}

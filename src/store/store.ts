import { produce } from 'immer'
import { create } from 'zustand'
import { WORLD } from '../content/world'
import type { CharacterSheet } from '../engine/character'
import type { Intent } from '../engine/intent'
import { approachTile, findPath, moveActor } from '../engine/map'
import { createGame } from '../engine/state'
import type { CheckPreview, CheckResult, Choice, GameState, Point } from '../engine/types'
import { ClaudeInterpreter, toAiError } from '../interp/claude'
import { generateTown } from '../interp/worldgen'
import type { SampleFn } from '../interp/types'
import type { CombatAction } from '../play/combat'
import { pushLog } from '../engine/state'
import { derivedMaxHp, derivedMaxStrain } from '../engine/character'
import type { SkillId, TalentId } from '../engine/rules'
import type { Slot } from '../engine/calendar'
import { currentFighter } from '../engine/combat'
import { KeywordInterpreter } from '../interp/keyword'
import { AiError } from '../interp/types'
import { getDb, getDownloads, getSample, getUser, inArtifact } from '../platform/claude'
import { Cancelled, type PlayUi } from '../play/play'
import { InterpretFailed, runTurn, type TurnInput } from '../play/turn'
import {
  AccountSaveStore, BrowserSaveStore, coalescing, exportSave, importSave, manualInfo,
  type SaveInfo, type SaveStore,
} from './saves'
import { loadSettings, storeSettings, type Settings } from './settings'

export type Screen = 'title' | 'create' | 'game'
export type Modal = null | 'sheet' | 'inventory' | 'journal' | 'settings' | 'saves' | 'map' | 'agenda' | 'people' | 'person'

/** Where a person's page was opened from, so Back goes there. */
export type PersonFrom = 'chat' | 'scene' | 'list'

/** Whether typed lines go to Claude: checking at start-up, on, off (not available / switched off), or paused after a usage limit. */
export type AiStatus = 'checking' | 'on' | 'off' | 'paused'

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
  /** The AI failed; the keyword reading can be used instead. */
  canGuess: boolean
}

interface Store {
  screen: Screen
  modal: Modal
  settings: Settings
  ai: AiStatus
  /** Why the AI is off or paused, in plain words. */
  aiNote: string
  aiRequests: number
  /** Set while a new game's town is being written. */
  creating: string | null
  /** Where saves are kept, once known. */
  saveWhere: 'checking' | 'account' | 'browser'
  saveProblem: string
  /** The committed game: what is saved. */
  game: GameState | null
  /** The working copy while a turn runs. */
  live: GameState | null
  busy: boolean
  status: string | null
  pendingRoll: PendingRoll | null
  error: TurnError | null
  /** Text put back into the input box after a cancelled turn. */
  restoredText: string
  saves: SaveInfo[]
  walk: Walk | null

  moveTo(point: Point): void
  approach(target: Point): void
  go(screen: Screen): void
  openModal(modal: Modal): void
  /** The person whose page is open, and where it was opened from. */
  personView: { id: string; from: PersonFrom } | null
  openPerson(id: string, from: PersonFrom): void
  /** Back from a person's page: to the people list, or to the game. */
  closePerson(): void
  updateSettings(patch: Partial<Settings>): void
  retryAi(): void
  startCreation(): void
  canDescribe(): boolean
  describeCharacter(description: string): Promise<CharacterSheet>
  newGame(sheet: CharacterSheet, reason: string): Promise<void>
  combatAct(action: CombatAction): Promise<void>
  chooseTalent(id: TalentId): void
  addNote(day: number, slot: Slot, text: string): void
  removeNote(id: string): void
  chooseSkill(id: SkillId): void
  begin(): Promise<void>
  act(text: string): Promise<void>
  choose(choice: Choice): Promise<void>
  doIntent(intent: Intent, label?: string): Promise<void>
  travelTo(locationId: string): Promise<void>
  retry(): Promise<void>
  useBestGuess(): Promise<void>
  cancelTurn(): void
  rollNow(): void
  cancelRoll(): void
  finishRoll(): void
  refreshSaves(): Promise<void>
  saveNow(name: string): Promise<void>
  load(id: string): Promise<void>
  remove(id: string): Promise<void>
  exportCurrent(): Promise<boolean>
  importFile(text: string): Promise<void>
  quitToTitle(): void
}

/** Who acts: in a fight, whichever party member's turn it is; otherwise the player. */
function actingId(game: GameState): string {
  const current = game.combat ? currentFighter(game) : null
  return current && game.party.memberIds.includes(current.id) ? current.id : game.playerId
}

// Things that are not state: the platform, the running turn and an open roll.
const keyword = new KeywordInterpreter()
let claude: ClaudeInterpreter | null = null
let sampleFn: SampleFn | null = null
let saveStore: SaveStore = new BrowserSaveStore()
let autosave = coalescing(saveStore)
let pendingInput: TurnInput | null = null
let rollCallbacks: { roll: () => CheckResult; done: (kept: boolean) => void } | null = null
let abort: AbortController | null = null
let pausedUntil = 0
let walkCounter = 0

export const useStore = create<Store>((set, get) => {
  function aiStatus(): AiStatus {
    if (!claude) return get().ai === 'checking' ? 'checking' : 'off'
    if (!get().settings.useAi) return 'off'
    if (Date.now() < pausedUntil) return 'paused'
    return 'on'
  }

  function refreshAi(note?: string): void {
    set({ ai: aiStatus(), ...(note !== undefined ? { aiNote: note } : {}) })
  }

  function onAiUnavailable(error: AiError): void {
    if (error.kind === 'later') pausedUntil = Date.now() + 10 * 60_000
    if (error.kind === 'off') claude = null
    refreshAi(error.message)
  }

  const ui: PlayUi = {
    publish: (state) => {
      const last = state.log[state.log.length - 1]
      set({ live: state, ...(last && last.kind !== 'player' ? { status: null } : {}) })
    },
    roll: (preview, roll) =>
      new Promise<boolean>((resolve) => {
        rollCallbacks = { roll, done: resolve }
        set({ pendingRoll: { preview, result: null }, status: null })
      }),
  }

  function save(state: GameState): void {
    void autosave(state).then(
      () => get().saveProblem && set({ saveProblem: '' }),
      () => set({ saveProblem: 'The last autosave did not go through. Your game is still running; try saving by hand from Saves.' }),
    )
  }

  async function execute(options: { forceFallback?: boolean } = {}): Promise<void> {
    const { game, busy } = get()
    const input = pendingInput
    if (!game || busy || !input) return
    abort = new AbortController()
    const aiOn = aiStatus() === 'on'
    set({
      busy: true,
      error: null,
      status: input.kind === 'text' && aiOn && !options.forceFallback ? 'Reading what you wrote…' : null,
    })
    try {
      const next = await runTurn(game, input, {
        ui,
        interpreter: aiOn ? claude : null,
        fallback: keyword,
        forceFallback: options.forceFallback,
        signal: abort.signal,
        onAiUnavailable,
      })
      pendingInput = null
      set({ game: next, live: null, aiRequests: claude?.requests ?? get().aiRequests })
      save(next)
    } catch (error) {
      if (error instanceof Cancelled) {
        const restoredText = input.kind === 'text' ? input.text : ''
        pendingInput = null
        set({ live: null, restoredText })
      } else if (error instanceof InterpretFailed) {
        set({ live: null, error: { message: error.message, canGuess: true } })
      } else {
        console.error(error)
        set({ live: null, error: { message: 'Something went wrong with that turn. Nothing has changed.', canGuess: input.kind === 'text' } })
      }
    } finally {
      rollCallbacks = null
      abort = null
      set({ busy: false, pendingRoll: null, status: null, aiRequests: claude?.requests ?? get().aiRequests })
    }
  }

  async function startTurn(input: TurnInput): Promise<void> {
    const { game, busy, error } = get()
    if (!game || busy || error) return
    pendingInput = input
    await execute()
  }

  function walkPlayer(to: Point): void {
    const { game, busy, error } = get()
    if (!game || busy || error || game.combat) return
    const from = game.actors[game.playerId].pos
    let path: Point[] | null = null
    const next = produce(game, (draft) => {
      path = moveActor(draft, draft.playerId, to)
    })
    const steps = path as Point[] | null
    if (!from || !steps || steps.length === 0) return
    set({ game: next, walk: { id: ++walkCounter, actorId: game.playerId, path: [from, ...steps] } })
    save(next)
  }

  function enter(game: GameState): void {
    pendingInput = null
    set({ game, live: null, error: null, screen: 'game', modal: null, restoredText: '', walk: null })
  }

  // --- Start-up: find out what this page can use ------------------------------
  async function connect(): Promise<void> {
    if (!inArtifact()) {
      set({ ai: 'off', aiNote: 'Open the game on claude.ai to let Claude read what you type. Here, typed lines are read by keywords.', saveWhere: 'browser' })
      void get().refreshSaves()
      return
    }
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 15_000))
    const [sample, db, user] = await Promise.all([
      Promise.race([getSample(), timeout]),
      Promise.race([getDb(), timeout]),
      Promise.race([getUser(), timeout]),
    ])
    if (sample) {
      sampleFn = sample
      claude = new ClaudeInterpreter(
        sample,
        () => ({ tone: get().settings.tone, language: get().settings.language }),
        () => set({ aiRequests: (claude?.requests ?? 0) }),
      )
      refreshAi('')
    } else {
      set({ ai: 'off', aiNote: 'Claude is not available in this view. Typed lines are read by keywords.' })
    }
    const userId = user ? await user.id().catch(() => null) : null
    if (db && userId) {
      saveStore = new AccountSaveStore(db, userId)
      autosave = coalescing(saveStore)
      set({ saveWhere: 'account' })
    } else {
      set({ saveWhere: 'browser', saveProblem: 'Saving to your Claude account is not available here, so saves stay in this browser.' })
    }
    await get().refreshSaves()
  }
  setTimeout(() => void connect(), 0)

  return {
    screen: 'title',
    modal: null,
    personView: null,
    settings: loadSettings(),
    ai: 'checking',
    aiNote: '',
    aiRequests: 0,
    saveWhere: 'checking',
    saveProblem: '',
    creating: null,
    game: null,
    live: null,
    busy: false,
    status: null,
    pendingRoll: null,
    error: null,
    restoredText: '',
    saves: [],
    walk: null,

    moveTo: walkPlayer,

    approach(target) {
      const game = get().game
      if (!game) return
      const tile = approachTile(game, game.playerId, target)
      if (tile) walkPlayer(tile)
    },

    go: (screen) => set({ screen }),
    openModal: (modal) => set({ modal }),
    openPerson: (id, from) => set({ modal: 'person', personView: { id, from } }),
    closePerson: () => set((state) => ({ modal: state.personView?.from === 'list' ? 'people' : null, personView: null })),

    updateSettings(patch) {
      const settings = { ...get().settings, ...patch }
      storeSettings(settings)
      set({ settings })
      refreshAi()
    },

    retryAi() {
      pausedUntil = 0
      if (!get().settings.useAi) get().updateSettings({ useAi: true })
      refreshAi('')
    },

    startCreation() {
      set({ screen: 'create' })
    },

    canDescribe: () => aiStatus() === 'on',

    async describeCharacter(description) {
      if (!claude || aiStatus() !== 'on') throw new Error('Creating a character from a description needs the AI. Pick a ready-made character or fill in a blank sheet.')
      try {
        const sheet = await claude.proposeCharacter(description)
        set({ aiRequests: claude.requests })
        return sheet
      } catch (error) {
        const aiError = toAiError(error)
        if (aiError.kind === 'off' || aiError.kind === 'later') onAiUnavailable(aiError)
        throw new Error(aiError.message)
      }
    },

    async newGame(sheet, reason) {
      if (get().creating) return
      const seed = crypto.getRandomValues(new Int32Array(1))[0]
      const useAi = aiStatus() === 'on' && !!sampleFn
      set({ creating: useAi ? 'Claude is writing the town and its people… this can take up to a minute.' : 'Building the town…' })
      try {
        const settings = get().settings
        const town = await generateTown(useAi ? sampleFn : null, sheet, reason, settings, seed)
        if (useAi && claude) {
          claude.requests += 1
          set({ aiRequests: claude.requests })
        }
        let game = createGame({ sheet, world: WORLD, seed, campaignId: crypto.randomUUID(), cast: town.cast })
        if (town.problem) {
          game = produce(game, (draft) => {
            pushLog(draft, { kind: 'system', text: town.problem! })
          })
        }
        enter(game)
      } finally {
        set({ creating: null })
      }
      await startTurn({ kind: 'begin' })
    },

    addNote(day, slot, text) {
      const game = get().game
      if (!game || !text.trim()) return
      const next = produce(game, (draft) => {
        draft.agenda.push({ id: `note_${Date.now()}`, day, slot, title: text.trim().slice(0, 80), kind: 'note', status: 'planned' })
      })
      set({ game: next })
      save(next)
    },

    removeNote(id) {
      const game = get().game
      if (!game) return
      const next = produce(game, (draft) => {
        draft.agenda = draft.agenda.filter((entry) => entry.id !== id)
      })
      set({ game: next })
      save(next)
    },

    chooseTalent(id) {
      const game = get().game
      if (!game || get().busy) return
      const next = produce(game, (draft) => {
        const player = draft.actors[draft.playerId]
        if (!player.pendingTalents || player.talents.includes(id)) return
        player.talents.push(id)
        player.pendingTalents -= 1
        const oldMax = player.maxHp
        player.maxHp = derivedMaxHp(player)
        player.hp += player.maxHp - oldMax
        const oldStrain = player.maxStrain
        player.maxStrain = derivedMaxStrain(player)
        player.strain += player.maxStrain - oldStrain
      })
      set({ game: next })
      save(next)
    },

    chooseSkill(id) {
      const game = get().game
      if (!game || get().busy) return
      const next = produce(game, (draft) => {
        const player = draft.actors[draft.playerId]
        if (!player.pendingSkills || player.trained.includes(id)) return
        player.trained.push(id)
        player.pendingSkills -= 1
      })
      set({ game: next })
      save(next)
    },

    async combatAct(action) {
      const game = get().game
      if (!game?.combat) return
      const mover = actingId(game)
      const before = game.actors[mover].pos
      await startTurn({ kind: 'combat', action })
      const after = get().game?.actors[mover].pos
      if (action.type === 'move' && before && after && (before.x !== after.x || before.y !== after.y)) {
        const path = findPath(game.locations[game.currentLocationId], before, after) ?? [after]
        set({ walk: { id: ++walkCounter, actorId: mover, path: [before, ...path] } })
      }
    },

    async begin() {
      await startTurn({ kind: 'begin' })
    },

    async act(text) {
      const game = get().game
      if (!game || !text.trim()) return
      set({ restoredText: '' })
      await startTurn({ kind: 'text', actorId: actingId(game), text })
    },

    async choose(choice) {
      await get().doIntent(choice.intent, choice.label)
    },

    async doIntent(intent, label) {
      const game = get().game
      if (!game) return
      await startTurn({ kind: 'intent', actorId: actingId(game), intent, label })
    },

    async travelTo(locationId) {
      await startTurn({ kind: 'travel', locationId })
    },

    async retry() {
      if (get().busy) return
      set({ error: null })
      await execute()
    },

    async useBestGuess() {
      if (get().busy) return
      set({ error: null })
      await execute({ forceFallback: true })
    },

    cancelTurn() {
      if (get().busy) {
        abort?.abort()
        return
      }
      const restoredText = pendingInput?.kind === 'text' ? pendingInput.text : ''
      pendingInput = null
      set({ live: null, error: null, restoredText })
    },

    rollNow() {
      const pending = get().pendingRoll
      if (!pending || pending.result || !rollCallbacks) return
      set({ pendingRoll: { ...pending, result: rollCallbacks.roll() } })
    },

    cancelRoll() {
      const pending = get().pendingRoll
      if (!pending || pending.result || !rollCallbacks) return
      const callbacks = rollCallbacks
      rollCallbacks = null
      set({ pendingRoll: null })
      callbacks.done(false)
    },

    finishRoll() {
      const callbacks = rollCallbacks
      rollCallbacks = null
      set({ pendingRoll: null })
      callbacks?.done(true)
    },

    async refreshSaves() {
      set({ saves: await saveStore.list().catch(() => []) })
    },

    async saveNow(name) {
      const game = get().game
      if (!game) return
      await saveStore.put(manualInfo(game, name), game)
      await get().refreshSaves()
    },

    async load(id) {
      const game = await saveStore.load(id)
      if (game) enter(game)
    },

    async remove(id) {
      await saveStore.remove(id)
      await get().refreshSaves()
    },

    async exportCurrent() {
      const game = get().game
      if (!game) return false
      const text = exportSave(game)
      const filename = `dice-quest-${game.actors[game.playerId].name.replace(/\W+/g, '-').toLowerCase()}-day${game.clock.day}.json`
      const downloads = await getDownloads()
      if (downloads) {
        await downloads.save({ filename, data: text })
        return true
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return true
    },

    async importFile(text) {
      const game = importSave(text)
      await autosave(game)
      enter(game)
      await get().refreshSaves()
    },

    quitToTitle() {
      if (get().busy) return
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

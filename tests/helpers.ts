import { randomCast } from '../src/content/town'
import { PREMADES, WORLD } from '../src/content/world'
import type { CastSpec } from '../src/engine/cast'
import { createGame } from '../src/engine/state'
import { setAttitude, updateSchedules } from '../src/engine/people'
import { decayNeeds } from '../src/engine/needs'
import type { CheckPreview, CheckResult, GameState } from '../src/engine/types'
import type { DbApi, DocSnapshot } from '../src/platform/claude'
import type { PlayUi } from '../src/play/play'

/** The original hand-written cast at the Stopped Clock, everyone known by name. Older tests use it. */
export function classicCast(): CastSpec {
  return {
    background: 'Test town.',
    arrival: 'You arrive.',
    reason: 'Testing.',
    start: 'loc_stopped_clock',
    people: WORLD.npcs.map((npc) => ({
      key: npc.id!, name: npc.name, look: `someone called ${npc.name}`, role: npc.role, standing: 'worker' as const,
      personality: npc.description, wants: npc.wants, secret: 'Nothing.', home: npc.locationId!, schedule: 'any' as const,
      attitude: npc.attitude, intro: `"${npc.name}."`, description: npc.description, tier: npc.tier, strengths: npc.strengths,
      trained: npc.trained, weapon: 'fists' as const, faction: 'none' as const, offer: null, gossip: [],
      gender: 'man' as const, age: 40, orientation: 'straight' as const, residence: 'Ropewalk', social: 'reserved' as const, traits: [], hiring: null,
    })),
  }
}

export function newGame(premade = 0, seed = 12345): GameState {
  // The hand-made bar scene of the older tests: no townsfolk crowding it.
  const state = createGame({ sheet: PREMADES[premade].sheet, world: WORLD, seed, campaignId: 'test', cast: classicCast(), crowd: false })
  for (const actor of Object.values(state.actors)) {
    actor.known = true
    if (actor.locationId === state.currentLocationId) actor.met = true
    setAttitude(actor, WORLD.npcs.find((npc) => npc.id === actor.id)?.attitude ?? actor.attitude)
    if (actor.knack === null) actor.knack = WORLD.npcs.find((npc) => npc.id === actor.id)?.knack ?? null
  }
  state.town = null
  state.clock.minute = 21 * 60 + 40
  // Everyone where their day puts them at that hour, and needs up to date.
  updateSchedules(state)
  decayNeeds(state)
  return state
}

/** A generated town, as a new game starts. */
export function townGame(seed = 777, premade = 0): GameState {
  return createGame({ sheet: PREMADES[premade].sheet, world: WORLD, seed, campaignId: 'test', cast: randomCast(seed) })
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

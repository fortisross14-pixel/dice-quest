import { PREMADES, WORLD } from '../src/content/world'
import { createGame } from '../src/engine/state'
import type { CheckPreview, CheckResult, GameState } from '../src/engine/types'
import type { TurnUi } from '../src/gm/turn'

export function newGame(premade = 0, seed = 12345): GameState {
  return createGame({ sheet: PREMADES[premade].sheet, world: WORLD, seed, campaignId: 'test', demo: true })
}

export interface RecordingUi extends TurnUi {
  text: string
  rolls: CheckResult[]
  previews: CheckPreview[]
  published: GameState[]
  usd: number
}

export function recordingUi(): RecordingUi {
  const ui: RecordingUi = {
    text: '',
    rolls: [],
    previews: [],
    published: [],
    usd: 0,
    publish: (state) => void ui.published.push(state),
    streamText: (delta) => void (ui.text += delta),
    streamReset: () => {},
    status: () => {},
    spent: (usd) => void (ui.usd += usd),
    roll: async (preview, roll) => {
      ui.previews.push(preview)
      ui.rolls.push(roll())
    },
  }
  return ui
}

export const STYLE = { tone: 'gritty', language: 'English' } as const

import { createDraft, finishDraft, produce } from 'immer'
import { GRADE_LABELS, previewCheck, resolveCheck } from '../engine/checks'
import { repairSheet, type CharacterSheet } from '../engine/character'
import { pushChips, pushLog } from '../engine/state'
import { CheckInput, applyTool, checkSpecFromInput } from '../engine/tools'
import type { CheckPreview, CheckResult, GameState, PendingToolResult } from '../engine/types'
import { estimateCost } from './pricing'
import {
  ARRIVAL_REQUEST, CHAPTER_REQUEST, GM_SYSTEM, OPENING_REQUEST,
  buildCampaignBlock, buildSceneState, creationRequest, engineRequestBlock, playerActionBlock,
  type StyleSettings,
} from './prompt'
import { GM_TOOLS } from './toolDefs'
import { GmError, type GmBackend, type GmResponse, type GmUsage } from './types'

/** Close the chapter once a request grows past this many input tokens. */
export const CHAPTER_TOKEN_LIMIT = 40_000
const MAX_STEPS = 8

export type TurnInput =
  | { kind: 'begin'; hint: string }
  | { kind: 'action'; actorId: string; text: string }
  | { kind: 'travel'; locationId: string }

/** How the turn talks to the screen. Tests pass a stub. */
export interface TurnUi {
  /** Show the working state (log, chips, sheet changes) while the turn runs. */
  publish(state: GameState): void
  streamText(delta: string): void
  streamReset(): void
  status(text: string | null): void
  /** Show the roll, call `roll()` when the player commits, resolve when they have seen the result. */
  roll(preview: CheckPreview, roll: () => CheckResult): Promise<void>
  spent(usd: number): void
}

export interface TurnContext {
  backend: GmBackend
  ui: TurnUi
  style: StyleSettings
  signal?: AbortSignal
}

function toolResultBlock(result: PendingToolResult) {
  return { type: 'tool_result', tool_use_id: result.tool_use_id, content: result.content, is_error: result.is_error }
}

function describeResult(result: CheckResult): string {
  const dice = result.dice.length > 1 ? ` (rolled ${result.dice.join(' and ')}, kept ${result.die})` : ''
  return `${result.actorName}, ${result.skillName}: die ${result.die}${dice}, bonus ${result.bonus}, total ${result.total} against ${result.target}. Result: ${GRADE_LABELS[result.grade]}.`
}

function addSpend(state: GameState, model: string, usage: GmUsage): number {
  const usd = estimateCost(model, usage)
  state.spend.inputTokens += usage.inputTokens
  state.spend.cacheWriteTokens += usage.cacheWriteTokens
  state.spend.cacheReadTokens += usage.cacheReadTokens
  state.spend.outputTokens += usage.outputTokens
  state.spend.usd += usd
  return usd
}

/**
 * Runs one game-master turn against a working copy of the state. Nothing is
 * committed until the caller takes `work` after a successful run, and a failed
 * run can be resumed from where it stopped.
 */
export class TurnRunner {
  work: GameState
  private readonly start: GameState
  private prepared = false
  private stepsThisTurn = 0

  constructor(
    state: GameState,
    private readonly input: TurnInput,
    private readonly context: TurnContext,
  ) {
    this.start = state
    this.work = state
  }

  /** Start the turn, or pick it up again after an error. */
  async run(): Promise<'done' | 'refused'> {
    const { ui } = this.context
    try {
      if (!this.prepared) {
        if (this.work.chapter.lastInputTokens > CHAPTER_TOKEN_LIMIT) await this.closeChapter()
        if (!this.prepare()) return 'done'
        this.prepared = true
      }
      return await this.loop()
    } finally {
      ui.status(null)
      ui.streamReset()
    }
  }

  private update(recipe: (draft: GameState) => void): void {
    this.work = produce(this.work, recipe)
    this.context.ui.publish(this.work)
  }

  /** Applies the player's input and appends the user message. Returns false if no game-master reply is needed. */
  private prepare(): boolean {
    const { input, context } = this
    let needsGm = true
    this.update((draft) => {
      if (!draft.chapter.campaignBlock) draft.chapter.campaignBlock = buildCampaignBlock(draft)
      let request: string
      if (input.kind === 'begin') {
        request = engineRequestBlock(OPENING_REQUEST(input.hint, draft.hook))
      } else if (input.kind === 'travel') {
        const outcome = applyTool(draft, 'travel', { location: input.locationId })
        if (!outcome.ok) {
          pushLog(draft, { kind: 'system', text: outcome.message })
          needsGm = false
          return
        }
        pushChips(draft, outcome.chips ?? [])
        request = engineRequestBlock(ARRIVAL_REQUEST(draft.locations[draft.currentLocationId].name))
      } else {
        pushLog(draft, { kind: 'player', text: input.text.trim() })
        request = playerActionBlock(draft, input.actorId, input.text)
      }
      draft.choices = []
      draft.chapter.messages.push({
        role: 'user',
        content: [
          ...draft.chapter.pendingToolResults.map(toolResultBlock),
          { type: 'text', text: `${buildSceneState(draft, context.style)}\n${request}` },
        ],
      })
      draft.chapter.pendingToolResults = []
    })
    return needsGm
  }

  private async call(messages: GameState['chapter']['messages'], stream: boolean): Promise<GmResponse> {
    const { backend, ui, signal } = this.context
    const response = await backend.complete(
      {
        systemStatic: GM_SYSTEM,
        systemCampaign: this.work.chapter.campaignBlock,
        messages,
        tools: GM_TOOLS,
        effort: 'low',
      },
      stream ? (delta) => ui.streamText(delta) : () => {},
      signal,
    )
    let usd = 0
    this.work = produce(this.work, (draft) => {
      usd = addSpend(draft, backend.model, response.usage)
    })
    ui.spent(usd)
    return response
  }

  private async loop(): Promise<'done' | 'refused'> {
    const { ui, style } = this.context
    while (this.stepsThisTurn < MAX_STEPS) {
      ui.status('The game master is thinking…')
      ui.streamReset()
      const response = await this.call(this.work.chapter.messages, true)
      ui.status(null)

      if (response.stop === 'refusal') {
        // Nothing from a declined reply is kept. If it was the first reply of
        // the turn, the player's action is withdrawn as well.
        const spend = this.work.spend
        const base = this.stepsThisTurn === 0 ? this.start : this.work
        this.work = produce(base, (draft) => {
          draft.spend = spend
          pushLog(draft, {
            kind: 'system',
            text: 'The game master stepped out of the story: this is not something the game can play out. Try a different approach.',
          })
        })
        ui.publish(this.work)
        return 'refused'
      }
      if (response.stop === 'max_tokens' && response.toolCalls.length > 0) {
        throw new GmError('other', 'The game master\'s reply was cut off.')
      }

      const draft = createDraft(this.work)
      draft.chapter.messages.push({ role: 'assistant', content: response.content })
      if (response.text.trim()) pushLog(draft, { kind: 'narration', text: response.text.trim() })

      const results: PendingToolResult[] = []
      let needsReply = false
      for (const call of response.toolCalls) {
        if (call.name === 'request_check') {
          const parsed = CheckInput.safeParse(call.input)
          const spec = parsed.success ? checkSpecFromInput(draft, parsed.data) : 'Invalid input for request_check.'
          needsReply = true
          if (typeof spec === 'string') {
            results.push({ tool_use_id: call.id, content: spec, is_error: true })
            continue
          }
          let result: CheckResult | undefined
          await ui.roll(previewCheck(draft, spec), () => (result ??= resolveCheck(draft, spec)))
          result ??= resolveCheck(draft, spec)
          pushLog(draft, { kind: 'roll', result })
          results.push({ tool_use_id: call.id, content: describeResult(result), is_error: false })
          continue
        }
        const outcome = applyTool(draft, call.name, call.input)
        pushChips(draft, outcome.chips ?? [])
        let content = outcome.message
        if (!outcome.ok) needsReply = true
        if (outcome.ok && call.name === 'travel') {
          // The game master has not seen the destination yet: send it the new scene.
          content += `\n${buildSceneState(draft, style)}`
          needsReply = true
        }
        results.push({ tool_use_id: call.id, content, is_error: !outcome.ok })
      }

      if (needsReply) draft.chapter.messages.push({ role: 'user', content: results.map(toolResultBlock) })
      else draft.chapter.pendingToolResults = results
      draft.chapter.lastInputTokens =
        response.usage.inputTokens + response.usage.cacheReadTokens + response.usage.cacheWriteTokens
      if (!needsReply) draft.spend.turns += 1

      this.work = finishDraft(draft)
      this.stepsThisTurn += 1
      ui.streamReset()
      ui.publish(this.work)
      if (!needsReply) return 'done'
    }
    throw new GmError('other', 'The game master took too many steps on one turn.')
  }

  /** Summarises the chapter into the journal and starts a fresh conversation. */
  private async closeChapter(): Promise<void> {
    const { ui } = this.context
    ui.status('Writing up the story so far…')
    const chapter = this.work.chapter
    const response = await this.call(
      [
        ...chapter.messages,
        {
          role: 'user',
          content: [
            ...chapter.pendingToolResults.map(toolResultBlock),
            { type: 'text', text: engineRequestBlock(CHAPTER_REQUEST) },
          ],
        },
      ],
      false,
    )
    this.update((draft) => {
      const fallback = draft.log
        .filter((block) => block.kind === 'narration')
        .slice(-3)
        .map((block) => (block.kind === 'narration' ? block.text : ''))
        .join(' ')
        .slice(0, 700)
      draft.journal.push({ day: draft.clock.day, text: response.text.trim() || fallback })
      draft.chapter = {
        number: chapter.number + 1,
        campaignBlock: '',
        messages: [],
        pendingToolResults: [],
        lastInputTokens: 0,
      }
      draft.chapter.campaignBlock = buildCampaignBlock(draft)
    })
  }
}

/** Character creation: one call that turns a free-text description into a legal sheet. */
export async function proposeCharacter(
  backend: GmBackend,
  description: string,
  signal?: AbortSignal,
): Promise<{ sheet: CharacterSheet; usd: number }> {
  const response = await backend.complete(
    {
      systemStatic: GM_SYSTEM,
      systemCampaign: '',
      messages: [{ role: 'user', content: creationRequest(description) }],
      tools: GM_TOOLS,
      effort: 'medium',
    },
    () => {},
    signal,
  )
  const usd = estimateCost(backend.model, response.usage)
  if (response.stop === 'refusal') {
    throw new GmError('other', 'The game master declined that description. Try describing the character differently.')
  }
  const call = response.toolCalls.find((entry) => entry.name === 'propose_character')
  if (!call || typeof call.input !== 'object' || call.input === null) {
    throw new GmError('other', 'The game master did not return a character sheet. Please try again.')
  }
  return { sheet: repairSheet(call.input as Record<string, unknown>), usd }
}

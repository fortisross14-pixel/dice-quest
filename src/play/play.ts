import { addSkillPoints } from '../engine/needs'
import { SKILLS } from '../engine/rules'
import { produce } from 'immer'
import { previewCheck, resolveCheck } from '../engine/checks'
import { pushChips, pushLog } from '../engine/state'
import { applyTool, type ToolName } from '../engine/tools'
import type { CheckPreview, CheckResult, CheckSpec, GameState, LogBlock } from '../engine/types'
import { fill, pick } from '../content/lines'
import { helperFor, type PartyEvent } from '../engine/party'

/** How a turn talks to the screen. Tests pass a stub. */
export interface PlayUi {
  /** Show the state as it is now, while the turn is still running. */
  publish(state: GameState): void
  /**
   * Show the roll and wait. Call `roll()` when the player commits. Resolve
   * true once they have seen the result, or false if they cancelled first.
   */
  roll(preview: CheckPreview, roll: () => CheckResult): Promise<boolean>
}

/** Thrown when the player cancels before the dice are rolled. Nothing from the turn is kept. */
export class Cancelled extends Error {
  constructor() {
    super('Cancelled')
    this.name = 'Cancelled'
  }
}

type NewBlock = LogBlock extends infer B ? (B extends LogBlock ? Omit<B, 'id'> : never) : never

/** A turn in progress: a sequence of small committed steps, published as they happen. */
export class Play {
  /** What the party did this turn, for companions to react to. */
  events: PartyEvent[] = []

  note(event: PartyEvent): void {
    this.events.push(event)
  }

  constructor(
    public state: GameState,
    private readonly ui: PlayUi,
  ) {}

  update(recipe: (draft: GameState) => void): void {
    this.state = produce(this.state, recipe)
    this.ui.publish(this.state)
  }

  log(block: NewBlock): void {
    this.update((draft) => pushLog(draft, block))
  }

  narrate(text: string): void {
    if (text.trim()) this.log({ kind: 'narration', text: text.trim() })
  }

  speech(speaker: string, text: string): void {
    if (!text.trim()) return
    // Who said it, for their portrait: someone here first, then anyone by that name.
    const named = (actor: GameState['actors'][string]) => actor.name === speaker || (actor.known === false && !!actor.look && actor.look.toLowerCase() === speaker.toLowerCase())
    const actors = Object.values(this.state.actors)
    const who = actors.find((actor) => actor.locationId === this.state.currentLocationId && named(actor)) ?? actors.find(named)
    this.log({ kind: 'speech', speaker, text: text.trim(), ...(who ? { speakerId: who.id } : {}) })
  }

  system(text: string): void {
    this.log({ kind: 'system', text })
  }

  /** A line from a list of variants, with fill-ins. */
  line(variants: readonly string[] | undefined, values: Record<string, string>): string {
    return fill(pick(variants, this.state.nextLogId + this.state.clock.minute), values)
  }

  /** Applies one engine move. Its chips are shown; a refusal is returned, not thrown. */
  tool(name: ToolName, input: unknown): { ok: boolean; message: string } {
    let outcome = { ok: false, message: '' }
    this.update((draft) => {
      const result = applyTool(draft, name, input)
      pushChips(draft, result.chips ?? [])
      outcome = { ok: result.ok, message: result.message }
    })
    return outcome
  }

  flag(name: string): number {
    return this.state.flags[name] ?? 0
  }

  setFlag(name: string, value = 1): void {
    this.update((draft) => {
      draft.flags[name] = value
    })
  }

  /** Rolls a check in front of the player. Throws Cancelled if they back out first. */
  async check(spec: CheckSpec): Promise<CheckResult> {
    // A companion trained in the skill helps without being asked.
    if (!spec.helperId && !spec.target) spec = { ...spec, helperId: helperFor(this.state, spec.actorId, spec.skill) }
    const preview = previewCheck(this.state, spec)
    let result: CheckResult | null = null
    const roll = () => {
      if (!result) {
        this.state = produce(this.state, (draft) => {
          result = resolveCheck(draft, spec)
        })
      }
      return result as unknown as CheckResult
    }
    const kept = await this.ui.roll(preview, roll)
    if (!kept && !result) throw new Cancelled()
    const final = roll()
    this.log({ kind: 'roll', result: final })
    // Learning by doing: every roll teaches the player a little, a success more.
    if (spec.actorId === this.state.playerId && spec.skill !== 'knack') {
      let step: 'trained' | 'expert' | null = null
      const skill = spec.skill
      this.update((draft) => {
        step = addSkillPoints(draft.actors[draft.playerId], skill, final.success ? 4 : 2)
      })
      if (step) this.log({ kind: 'chips', chips: [{ tone: 'good', text: step === 'trained' ? `Practice pays: now trained in ${SKILLS[skill].name}` : `Expert in ${SKILLS[skill].name}!` }] })
    }
    return final
  }
}

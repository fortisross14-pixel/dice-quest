import { payRent } from './activities'
import { decayNeeds, type NeedId } from '../engine/needs'
import { effectsBetween, snapshot } from './effects'
import { OPENING } from '../content/setting'
import type { Intent } from '../engine/intent'
import { presentActors } from '../engine/state'
import type { GameState, LogBlock } from '../engine/types'
import { AiError, type Interpreter } from '../interp/types'
import { afterTurn } from './beats'
import { playerAction, recoverOvernight, runEnemies, type CombatAction } from './combat'
import { afterTime, companionsReact } from './social'
import { dailyTick, heatFromEvents, jot } from './world'
import { gather, resolveStorylines } from './storylines'
import { checkShifts, reviews } from './work'
import { checkPlans } from './plans'
import { jealousy } from './romance'
import { isPartyTurn } from '../engine/combat'
import { suggestChoices } from './choices'
import { Cancelled, Play, type PlayUi } from './play'
import { arrive, describeIntent, resolveIntent, travel } from './resolve'

export type TurnInput =
  | { kind: 'begin' }
  | { kind: 'text'; actorId: string; text: string }
  | { kind: 'intent'; actorId: string; intent: Intent; label?: string }
  | { kind: 'travel'; locationId: string }
  | { kind: 'combat'; action: CombatAction }

export interface TurnContext {
  ui: PlayUi
  /** The AI interpreter, or null when the AI is off. */
  interpreter: Interpreter | null
  /** Word matching: used when the AI is off, unavailable, or as the best guess. */
  fallback: Interpreter
  /** Use the fallback even if the AI is on (the player chose "Use best guess"). */
  forceFallback?: boolean
  signal?: AbortSignal
  /** Told when the AI has to be switched off for a while. */
  onAiUnavailable(error: AiError): void
}

/** The AI failed in a way the player can retry. Nothing has happened in the game yet. */
export class InterpretFailed extends Error {
  constructor(message: string, readonly code: string) {
    super(message)
    this.name = 'InterpretFailed'
  }
}

async function interpret(state: GameState, actorId: string, text: string, context: TurnContext): Promise<{ intent: Intent; guessed: boolean }> {
  const ai = context.forceFallback ? null : context.interpreter
  if (ai) {
    try {
      return { intent: await ai.interpret(state, actorId, text, context.signal), guessed: false }
    } catch (error) {
      if (!(error instanceof AiError)) throw error
      if (error.kind === 'cancelled') throw new Cancelled()
      if (error.kind === 'failed') throw new InterpretFailed(error.message, error.code)
      context.onAiUnavailable(error)
    }
  }
  return { intent: await context.fallback.interpret(state, actorId, text), guessed: !!ai || !!context.forceFallback }
}

/**
 * The game has decided what the person says this turn. With the AI on, they
 * now say it in their own words, as an answer to what the player typed. If the
 * AI fails, the game's own line stays.
 */
async function revoice(play: Play, personId: string, playerLine: string, mark: number, context: TurnContext): Promise<void> {
  const ai = context.interpreter
  if (!ai?.voice) return
  const blocks = play.state.log.filter((block) => block.id >= mark)
  const spoken = blocks.filter((block): block is Extract<LogBlock, { kind: 'speech' }> => block.kind === 'speech' && block.speakerId === personId)
  if (spoken.length === 0) return
  const outcome = blocks.flatMap((block) => {
    if (block.kind === 'roll') return [`The player rolled ${block.result.spec.reason || block.result.skillName}: ${block.result.success ? 'it worked' : 'it did not work'}.`]
    if (block.kind === 'narration' || block.kind === 'system') return [block.text]
    return []
  })
  try {
    const line = await ai.voice(play.state, { personId, playerLine, lines: spoken.map((block) => block.text), outcome }, context.signal)
    const first = spoken[0].id
    const rest = new Set(spoken.slice(1).map((block) => block.id))
    play.update((draft) => {
      const block = draft.log.find((entry) => entry.id === first)
      if (block && block.kind === 'speech') block.text = line
      draft.log = draft.log.filter((entry) => !rest.has(entry.id))
    })
  } catch {
    // Keep the game's own words.
  }
}

/** Plays one turn and returns the new state. Throws Cancelled or InterpretFailed with nothing changed. */
const NEED_WARNINGS: Record<NeedId, string> = {
  food: 'You\'re getting hungry. Eat out, or cook something at home.',
  energy: 'You\'re running on empty. You need sleep.',
  social: 'You\'ve barely spoken to anyone. You feel it.',
  fun: 'Everything is starting to feel like a chore. Do something you enjoy.',
}

export async function runTurn(state: GameState, input: TurnInput, context: TurnContext): Promise<GameState> {
  const play = new Play(state, context.ui)
  play.update((draft) => {
    draft.choices = []
  })
  const before = snapshot(state)

  if (input.kind === 'begin') {
    if (state.town) {
      play.narrate(state.town.arrival)
      arrive(play, false, true)
      jot(play, `You arrived in Saint Corvin. ${state.town.reason}`)
    } else {
      for (const line of OPENING) play.narrate(line)
      if (state.hook) play.system(`Why this is personal: ${state.hook}`)
    }
  } else if (input.kind === 'combat') {
    await playerAction(play, input.action)
  } else if (input.kind === 'travel') {
    travel(play, input.locationId)
  } else {
    let intent: Intent
    let guessed = false
    if (input.kind === 'text') {
      play.log({ kind: 'player', text: input.text.trim() })
      ;({ intent, guessed } = await interpret(play.state, input.actorId, input.text, context))
    } else {
      intent = input.intent
      if (input.label) play.log({ kind: 'player', text: input.label })
    }
    if (input.kind === 'text') play.log({ kind: 'intent', text: `${describeIntent(play.state, intent)}${guessed ? ' (best guess)' : ''}${input.kind === 'text' && !context.interpreter ? ' · read by keywords' : ''}` })
    const mark = play.state.nextLogId
    await resolveIntent(play, input.actorId, intent)
    if (input.kind === 'text' && intent.kind === 'say' && !guessed && !context.forceFallback) await revoice(play, intent.to, input.text, mark, context)
    if (intent.kind === 'unclear') return play.state
  }

  // A fight goes on until it is the party's turn again.
  if (play.state.combat && !isPartyTurn(play.state)) await runEnemies(play)
  heatFromEvents(play)
  companionsReact(play)
  if (!play.state.combat) {
    afterTurn(play)
    afterTime(play)
    gather(play)
    checkShifts(play)
    checkPlans(play)
    resolveStorylines(play)
    const dayBefore = play.state.flags.tick_day ?? 1
    dailyTick(play)
    payRent(play)
    if ((play.state.flags.tick_day ?? 1) > dayBefore) {
      reviews(play)
      jealousy(play)
    }
    play.update((draft) => recoverOvernight(draft))
  }
  let low: NeedId[] = []
  play.update((draft) => {
    low = decayNeeds(draft)
  })
  for (const need of low) play.system(NEED_WARNINGS[need])
  const effects = effectsBetween(before, play.state)
  if (effects.length) play.log({ kind: 'effects', effects })
  play.update((draft) => {
    draft.choices = draft.combat ? [] : suggestChoices(draft)
    for (const person of presentActors(draft)) person.met = true
  })
  return play.state
}

import type { GmBackend, GmRequest, GmResponse, GmToolCall } from './types'

export interface ScriptedReply {
  text?: string
  tools?: { name: string; input: unknown }[]
  refusal?: boolean
}

/** What a script can see of the conversation so far. */
export interface ScriptView {
  /** How many game-master replies the conversation already holds. */
  replies: number
  /** Text of the newest user message, including any tool results. */
  lastUser: string
  request: GmRequest
}

export type Script = (view: ScriptView) => ScriptedReply

function userText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((block) => {
      if (block?.type === 'text') return String(block.text)
      if (block?.type === 'tool_result') return String(block.content)
      return ''
    })
    .join('\n')
}

/**
 * A game master that follows a script instead of calling the AI. It powers the
 * free demo and every automated test. Replies use the same message shapes as
 * the real service, so the rest of the game cannot tell the difference.
 */
export class ScriptedBackend implements GmBackend {
  readonly model = 'scripted'
  private counter = 0

  constructor(
    private readonly script: Script,
    private readonly delayMs = 0,
  ) {}

  async complete(request: GmRequest, onText: (delta: string) => void, signal?: AbortSignal): Promise<GmResponse> {
    const users = request.messages.filter((message) => message.role === 'user')
    const reply = this.script({
      replies: request.messages.filter((message) => message.role === 'assistant').length,
      lastUser: userText(users[users.length - 1]?.content),
      request,
    })

    const content: unknown[] = []
    const text = reply.text ?? ''
    if (text) {
      for (const word of text.split(/(?<=\s)/)) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
        if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs))
        onText(word)
      }
      content.push({ type: 'text', text })
    }
    const toolCalls: GmToolCall[] = (reply.tools ?? []).map((tool) => ({
      id: `toolu_scripted_${++this.counter}_${request.messages.length}`,
      name: tool.name,
      input: tool.input,
    }))
    for (const call of toolCalls) content.push({ type: 'tool_use', id: call.id, name: call.name, input: call.input })

    return {
      content,
      text,
      toolCalls,
      stop: reply.refusal ? 'refusal' : toolCalls.length > 0 ? 'tools' : 'end',
      usage: { inputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 },
      model: this.model,
    }
  }
}

// --- The demo ------------------------------------------------------------------

const DEMO_END = 'That is the end of the demo. Add a Claude API key from the title screen to play the full game, where the game master answers anything you try.'

/**
 * A short fixed scene at the Stopped Clock. It ignores what the player types
 * and walks through the same beats every time: a scene, a check, a consequence.
 */
export const demoScript: Script = ({ replies, lastUser, request }) => {
  if (lastUser.includes('<player_description>')) {
    return {
      tools: [{
        name: 'propose_character',
        input: {
          name: 'Sam Reyes',
          concept: 'night-shift locksmith',
          description: 'You open doors for people who have lost their keys, and sometimes for people who never had them.',
          attributes: { brawn: 0, reflex: 3, grit: 1, wits: 2, insight: 1, charm: -1 },
          trained: ['mechanics', 'stealth', 'sleight_of_hand', 'perception', 'streetwise', 'tech'],
          knack: 'none',
          talents: ['gearhead', 'street_smart', 'steady_hands'],
          gear: ['Lockpicks', 'Phone', 'Multitool', 'Van keys'],
          hook: 'The message that sent you to the Stopped Clock came from a customer you let into a flat nine days ago.',
        },
      }],
    }
  }

  const checkResult = /Result: (Critical success|Success|Failure|Critical failure)/.exec(lastUser)?.[1]
  if (checkResult) {
    const success = checkResult.includes('uccess')
    return success
      ? {
          text: 'Mara holds your eye a second longer, then decides. "You\'re who it\'s for, all right." She slides a brown envelope across the bar, something small and heavy inside. Behind you a stool scrapes: the man in the football scarf is suddenly very interested in his phone.',
          tools: [
            { name: 'give_item', input: { name: 'Brown envelope', description: 'Unmarked, sealed, with something small and heavy inside.', quantity: 1 } },
            { name: 'set_attitude', input: { actor: 'npc_mara_voss', change: 'better', reason: 'You read her right and did not push.' } },
            { name: 'update_quest', input: { quest: 'The Envelope', action: 'start', note: 'Mara gave you the envelope that was left at the Stopped Clock.' } },
            { name: 'offer_choices', input: { choices: ['Open the envelope at the bar', 'Pocket it and watch the man in the scarf', 'Slip out through the back door'] } },
          ],
        }
      : {
          text: 'You misjudge it. Mara\'s face closes. "Maybe come back when you can say who sent you." The envelope stays under the till. The man in the football scarf has seen the whole exchange, and he is smiling into his beer.',
          tools: [
            { name: 'set_attitude', input: { actor: 'npc_mara_voss', change: 'worse', reason: 'You pushed before she was ready.' } },
            { name: 'record_fact', input: { subject: 'Desmond Pike', fact: 'Pike saw Mara refuse to hand over the envelope.' } },
            { name: 'offer_choices', input: { choices: ['Tell Mara the truth about the message', 'Confront the man in the scarf', 'Wait outside until closing'] } },
          ],
        }
  }

  if (lastUser.includes('has just arrived at')) {
    const name = /has just arrived at (.+?)\. Describe/.exec(lastUser)?.[1] ?? 'the place'
    return {
      text: `You take a look around ${name}. In the demo the story stays at the Stopped Clock; with a key, the game master brings every place to life.`,
      tools: [{ name: 'offer_choices', input: { choices: [] } }],
    }
  }
  if (lastUser.includes('<player_action') && !lastUser.includes('Location: [loc_stopped_clock]')) {
    return {
      text: 'Nothing here needs you tonight. Whatever was left for you is still waiting behind the bar at the Stopped Clock.',
      tools: [{ name: 'offer_choices', input: { choices: [] } }],
    }
  }

  // The demo's own beats only count what the player does inside the bar.
  const beat = request.messages.filter((message) => {
    const text = message.role === 'user' ? userText(message.content) : ''
    return text.includes('<player_action') && text.includes('Location: [loc_stopped_clock]')
  }).length

  if (replies === 0 || lastUser.includes('Open the game.')) {
    return {
      text: 'Rain ticks on the windows of the Stopped Clock. Mara Voss is polishing a glass under a brass ship\'s clock frozen at 3:07; she looks up, and something about you makes her glance at the till. Down the bar an old man nurses a rum. Near the door, a man in a football scarf watches you over a beer he hasn\'t touched.',
      tools: [{ name: 'offer_choices', input: { choices: ['Ask Mara what was left for you', 'Sit beside the old man', 'Study the man in the scarf'] } }],
    }
  }
  if (beat === 1) {
    return {
      text: 'Mara sets the glass down. "Depends who\'s asking." She is deciding whether you are the one she was told to expect.',
      tools: [{
        name: 'request_check',
        input: {
          actor: 'pc', skill: 'empathy', difficulty: 'moderate', advantage: 'none',
          target: 'npc_mara_voss', helper: 'none', reason: 'Read what Mara needs to hear',
        },
      }],
    }
  }
  if (beat === 2) {
    return {
      text: 'For a heartbeat the room hangs: the rain stops mid-air against the glass, the jukebox holds one note, nobody breathes. Then everything lurches on. Old Anselm is staring straight at you. "There," he says quietly. "You felt that one too."',
      tools: [
        { name: 'record_fact', input: { subject: 'Saint Corvin', fact: 'A stutter froze the Stopped Clock for a second, and Old Anselm noticed that you felt it.' } },
        { name: 'advance_time', input: { minutes: 5 } },
        { name: 'offer_choices', input: { choices: ['Ask Anselm what he saw that night', 'Leave before anyone else asks questions'] } },
      ],
    }
  }
  return { text: DEMO_END, tools: [{ name: 'offer_choices', input: { choices: [] } }] }
}

export function createDemoBackend(delayMs = 18): ScriptedBackend {
  return new ScriptedBackend(demoScript, delayMs)
}

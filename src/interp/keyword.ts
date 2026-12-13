// Reads a typed line with simple word matching, no AI. Used when the AI is off
// or unavailable, as the "best guess" when it fails, and in tests.

import { SKILLS } from '../engine/rules'
import { activitiesHere } from '../play/activities'
import type { Intent, RequestKind, SimpleIntent, Tone, Verb } from '../engine/intent'
import { distance } from '../engine/map'
import { presentActors } from '../engine/state'
import type { Actor, GameState } from '../engine/types'
import { suggestChoices } from '../play/choices'
import type { Interpreter } from './types'

const VERB_PATTERNS: [Verb, RegExp][] = [
  ['attack', /\b(kick|punch|hit|attack|fight|stab|shoot|beat|smack|slap|headbutt|deck|clobber|ass)\b/],
  ['steal', /\b(steal|pick ?pockets?|lift|swipe|pinch|nick)\b/],
  ['shove', /\b(shove|push)\b/],
  ['grapple', /\b(grab|grapple|tackle|restrain|pin)\b/],
  ['sneak', /\b(sneak|creep|tiptoe|slip past)\b/],
  ['hide', /\b(hide|duck behind)\b/],
  ['search', /\b(search|rummage|look for|go through|frisk)\b/],
  ['comply', /\b(comply|go along|surrender|come quietly|give up|hands up|hand (it|them|the money|my wallet) over|hand over)\b/],
  ['buy', /\b(buy|purchase|order|pay for)\b/],
  ['recruit', /\b(join (me|us|my party|the party)|come with me|team up|tag along|want to come along|recruit)\b/],
  ['dismiss', /\b(dismiss|leave the party|part ways|you can go home|go home now|you'?re free to go)\b/],
  ['accept', /\b(accept|i'?m in|count me in|take the (job|gig|offer|work)|deal|sounds good|i'?ll do it)\b/],
  ['decline', /\b(decline|turn (it|him|her|them)? ?down|no thanks|not interested|pass on|i'?ll pass)\b/],
  ['work', /\b(do the (job|gig|work)|start (the )?(job|work|shift)|get to work|work the shift)\b/],
  ['flee', /\b(run away|flee|escape|get out of here|bolt)\b/],
  ['hunker', /\b(take cover|hunker|duck down|get down)\b/],
  ['give', /\b(give|hand|offer)\b/],
  ['rest', /\b(rest|sleep|nap|lie down)\b/],
  ['wait', /\b(wait|stay put|hang around|kill time)\b/],
  ['go', /\b(go to|go into|walk to|head to|head for|leave|exit|travel to|run to|go outside|go back)\b/],
  ['take', /\b(take|pick up|pocket)\b/],
  ['use', /\b(use|open|turn on|switch on|play|unlock|read)\b/],
  ['examine', /\b(look|examine|inspect|study|watch|observe|check|eye)\b/],
]

const REQUEST_PATTERNS: [RequestKind, RegExp][] = [
  ['kiss', /\bkiss\b/],
  ['mediate', /\b(make peace|calm down|let it go|reconcile|patch (it|things) up|bury the hatchet|not worth it|settle (it|things|this))\b/],
  ['donate', /\b(donate|chip in|help (you )?with the (rent|bills|operation)|take this money|here'?s some money)\b/],
  ['date', /\b(ask (\w+ )?out|go out with me|on a date|a date)\b/],
  ['flirt', /\b(flirt|wink at|you look (good|beautiful|great|nice|lovely))\b/],
  ['invest', /\b(invest|put (money|\$?\d+) (in|into)|buy (a )?share|partner with you)\b/],
  ['campaign', /\b(join (the|your) campaign|help (your|the) campaign|campaign for (you|him|her|them))\b/],
  ['vote', /\b(vote for|your vote|support \w+ in the election)\b/],
  ['invite', /\b(invite me|get me (an )?invit|an invitation|plus.?one)\b/],
  ['info', /\b(what did you see|what happened (that night|to)|who did it|who attacked|tell me about the (attack|crime))\b/],
  ['money', /\b(lend me|borrow|spare (some )?(money|cash|change)|give me (some )?(money|cash|\$?\d+)|ask (for|you for) (money|cash|\$?\d+)|for (\$\d+|money|cash))\b/],
  ['job', /\b(any work|got work|need (a|any) (job|hand)|hiring|give me a job|job for me|can i work|looking for work)\b/],
  ['hangout', /\b(hang out|grab a (drink|coffee|bite)|spend (some )?time|go for a (walk|drink)|want to come (with me|along) to|(work ?out|train|study|go dancing|watch a (film|movie)|have (a )?(coffee|drink|dinner|lunch)) with me|join me for|help me (fix|repair|mend))\b/],
  ['favor', /\b(favou?r|help me|could you help|can you help|do me a)\b/],
  ['join', /\b(join (me|us|my party)|come with me|team up|tag along)\b/],
]

const SAY_PATTERN = /\b(say|tell|ask|talk|chat|speak|greet|chat up|shout|whisper|yell|call out|what do you do|where do you live|anything going on|what'?s new)\b|^["“']|["”]$/
const TONE_PATTERNS: [Tone, RegExp][] = [
  ['threaten', /\b(threaten|intimidate|or else|or i'll|scare)\b/],
  ['lie', /\b(lie|pretend|claim|bluff|fake|pose as|i'm a cop|i am a cop)\b/],
  ['persuade', /\b(convince|persuade|please|beg|bribe|talk .* into|reason with)\b/],
  ['insult', /\b(idiot|stupid|moron|ugly|loser|shut up|piss off|get lost|useless|pathetic|fuck|bastard|bitch|you suck|insult|clown|coward)\b/],
  ['compliment', /\b(compliment|nice (job|work|place|shirt|jacket|coat|hat|to meet you)|love your|great (job|work|place|coffee|food)|thank(s| you)|you'?re (so )?(kind|great|amazing|brilliant|funny|lovely|clever|sweet)|well done|appreciate|good (job|work))\b/],
  ['ask', /\b(ask|who|what|where|why|how|when)\b|\?/],
]
const QUESTION_START = /^(who|what|where|why|how|when|is|are|do|does|did|can|could|was|were|which)\b/

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9']+/).filter((word) => word.length >= 3)
}

function mentions(text: string, name: string): boolean {
  const lower = text.toLowerCase()
  if (lower.includes(name.toLowerCase())) return true
  return words(name).some((word) => !['the', 'and', 'old'].includes(word) && new RegExp(`\\b${word}\\b`).test(lower))
}

function nearest(state: GameState, people: Actor[]): Actor | undefined {
  const me = state.actors[state.playerId].pos
  return [...people].sort((a, b) => (a.pos && me ? distance(a.pos, me) : 99) - (b.pos && me ? distance(b.pos, me) : 99))[0]
}

/** The person a line is about: by name, by role word, or "him/her/that guy" for the nearest. */
export function findPerson(state: GameState, text: string): Actor | undefined {
  const people = presentActors(state)
  const byName = people.find((person) => person.known !== false && mentions(text, person.name))
  if (byName) return byName
  const lower = text.toLowerCase()
  const looks = (person: Actor) => words(person.look ?? '').filter((word) => word.length >= 4 && !['with', 'woman', 'young', 'man'].includes(word))
  const byLook = people
    .map((person) => ({ person, score: looks(person).filter((word) => new RegExp(`\\b${word}\\b`).test(lower)).length }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.person
  if (byLook) return byLook
  const byRole = people.find((person) => words(person.role).some((word) => word.length >= 4 && lower.includes(word)))
  if (byRole) return byRole
  // "the woman", "that guy": narrow by what the player said before picking the nearest.
  const said = /\b(woman|girl|lady|her|she)\b/.test(lower) ? /\b(woman|girl|lady)\b/ : /\b(man|guy|bloke|him|he)\b/.test(lower) ? /\b(man|guy)\b/ : null
  const fitting = said ? people.filter((person) => said.test((person.look ?? '').toLowerCase())) : people
  if (/\b(him|her|them|that guy|this guy|the guy|the man|the woman|he|she|someone|somebody|man|woman|guy)\b/.test(lower)) {
    const pool = fitting.length ? fitting : people
    return nearest(state, pool.filter((person) => person.attitude < 0)) ?? nearest(state, pool)
  }
  return undefined
}

function presentOrMet(state: GameState): Actor[] {
  return Object.values(state.actors).filter((actor) => actor.kind === 'npc' && actor.met)
}

function findThing(state: GameState, text: string) {
  return state.locations[state.currentLocationId].objects.find((object) => mentions(text, object.name))
}

function findPlace(state: GameState, text: string) {
  const here = state.locations[state.currentLocationId]
  const candidates = [...here.exits.map((id) => state.locations[id]), ...Object.values(state.locations).filter((place) => place.hub || place.visited)]
  if (/\b(outside|street|out)\b/.test(text.toLowerCase()) && !candidates.some((place) => mentions(text, place.name))) {
    return state.locations[here.exits[0]]
  }
  return candidates.find((place) => place && place.id !== here.id && mentions(text, place.name))
}

function findItem(state: GameState, text: string) {
  return state.party.inventory.find((item) => mentions(text, item.name))
}

export function interpretByKeywords(state: GameState, text: string): Intent {
  const lower = text.toLowerCase().trim()
  const person = findPerson(state, text)
  const thing = findThing(state, text)
  const item = findItem(state, text)
  const verb = VERB_PATTERNS.find(([, pattern]) => pattern.test(lower))?.[0]

  // Asking someone for something: a roll of skill plus how they feel about you.
  const request = REQUEST_PATTERNS.find(([, pattern]) => pattern.test(lower))?.[0]
  const asked = request ? person ?? (/\b(you|your)\b/.test(lower) ? nearest(state, presentActors(state)) : undefined) : undefined
  if (request && asked) {
    const person = asked
    const amount = Number(/\$?\b(\d{1,4})\b/.exec(lower)?.[1]) || undefined
    const tone = /\b(or else|threaten)\b/.test(lower) ? 'threaten' : /\b(pretend|lie|claim)\b/.test(lower) ? 'lie' : 'ask'
    return { kind: 'say', to: person.id, tone, line: text.trim().slice(0, 200), request, ...(amount ? { amount } : {}) }
  }
  // Things to do here: sleep, cook, a film, a workout, a course. The skill, if named.
  const doable = activitiesHere(state).find(({ activity }) => activity.words.test(lower))
  if (doable && !person) {
    const skill = (doable.activity.skills ?? []).find((id) => lower.includes(SKILLS[id].name.toLowerCase()) || lower.includes(id.replace('_', ' ')))
    return { kind: 'action', verb: 'activity', item: doable.activity.id, ...(skill ? { skill } : {}) }
  }
  if (/\b(accuse|it was you|you did it|arrest (him|her|them))\b/.test(lower) && person) return { kind: 'action', verb: 'accuse', target: person.id }
  if (/\b(attend|go (in|inside) to the wedding|join the (wedding|party|celebration)|watch the vote)\b/.test(lower)) return { kind: 'action', verb: 'attend' }

  // Talking: quotes, a speech verb, or a question aimed at someone here.
  const toned = TONE_PATTERNS.slice(0, 5).some(([, pattern]) => pattern.test(lower))
  const companionNamed = state.party.memberIds.map((id) => state.actors[id]).find((member) => member.id !== state.playerId && mentions(text, member.name))
  if (companionNamed && !verb && (SAY_PATTERN.test(lower) || lower.endsWith('?'))) {
    return { kind: 'say', to: companionNamed.id, tone: 'chat', line: text.trim().slice(0, 200) }
  }
  const speaking = SAY_PATTERN.test(lower) || toned || (person && (lower.endsWith('?') || QUESTION_START.test(lower)))
  if (speaking && person && verb !== 'attack' && verb !== 'steal') {
    const tone = TONE_PATTERNS.find(([, pattern]) => pattern.test(lower))?.[0] ?? 'chat'
    const asksName = /\b(your name|who are you|what'?s your name|what do (they|people) call you|introduce)\b/.test(lower) || undefined
    const about = presentOrMet(state).find((other) => other.id !== person.id && other.known !== false && mentions(text, other.name))
    const topic = asksName ? 'name'
      : /\b(what do you do|your job|for a living|where do you work|what('?s| is) your work)\b/.test(lower) ? 'job'
        : /\b(where do you live|live around|your place|where('?s| is) home)\b/.test(lower) ? 'home'
          : /\b(anything (going on|happening|new)|what'?s (new|happening|going on)|any news|news|gossip|heard anything)\b/.test(lower) ? 'news'
            : undefined
    return {
      kind: 'say', to: person.id, tone: topic ? 'ask' : tone, line: text.trim().slice(0, 200),
      ...(asksName ? { asksName } : {}), ...(topic ? { topic } : {}), ...(about ? { about: about.id } : {}),
    }
  }
  if (!verb && (lower.endsWith('?') || QUESTION_START.test(lower))) {
    const about = thing?.description ?? person?.description
    return { kind: 'question', answer: about ?? '' }
  }

  if (/\b(until|till) (night|dark|evening|tonight)\b|\bwait for (night|dark)\b/.test(lower)) return { kind: 'action', verb: 'wait', item: 'night' }
  if (/\b(until|till) (morning|tomorrow|day)\b|\bsleep\b.*\bnight\b/.test(lower) && verb === 'wait') return { kind: 'action', verb: 'wait', item: 'morning' }

  const action = (v: Verb, extra: Partial<SimpleIntent & { kind: 'action' }> = {}): Intent => ({ kind: 'action', verb: v, ...extra })
  switch (verb) {
    case 'attack': {
      const target = person ?? nearest(state, presentActors(state))
      return target ? action('attack', { target: target.id, skill: /\bshoot\b/.test(lower) ? 'firearms' : undefined }) : unclear(state)
    }
    case 'steal':
    case 'shove':
    case 'grapple': {
      if (verb === 'grapple' && thing && !person) return action('take', { target: thing.id })
      const target = person ?? nearest(state, presentActors(state))
      return target ? action(verb, { target: target.id }) : unclear(state)
    }
    case 'give':
      return action('give', { target: person?.id, item: item?.name })
    case 'recruit':
      return person ? action('recruit', { target: person.id }) : unclear(state)
    case 'comply':
      return action('comply')
    case 'buy': {
      const what = lower.replace(/.*\b(buy|purchase|order|pay for)\b\s*(a|an|some|the|me a)?\s*/, '').replace(/[.!?]+$/, '').trim()
      return action('buy', { item: what || undefined })
    }
    case 'dismiss': {
      const companion = state.party.memberIds.map((id) => state.actors[id]).find((member) => member.id !== state.playerId && mentions(text, member.name))
        ?? state.party.memberIds.map((id) => state.actors[id]).find((member) => member.id !== state.playerId)
      return companion ? action('dismiss', { target: companion.id }) : unclear(state)
    }
    case 'accept':
    case 'decline':
    case 'work':
    case 'flee':
    case 'hunker':
      return action(verb, { target: person?.id })
    case 'go': {
      const place = findPlace(state, text)
      return place ? action('go', { target: place.id }) : unclear(state)
    }
    case 'take':
      return thing || person ? action('take', { target: thing?.id ?? person?.id }) : unclear(state)
    case 'use':
      return item || thing ? action('use', { item: item?.name, target: thing?.id }) : unclear(state)
    case 'examine':
    case 'search': {
      if (item && !thing && !person) return action('use', { item: item.name })
      const place = !thing && !person ? findPlace(state, text) : undefined
      return action(verb, { target: thing?.id ?? person?.id ?? place?.id, item: item?.name })
    }
    case undefined: {
      if (person && lower.split(/\s+/).length > 2) return { kind: 'say', to: person.id, tone: 'chat', line: text.trim().slice(0, 200) }
      if (thing) return action('examine', { target: thing.id })
      const place = findPlace(state, text)
      if (place) return action('go', { target: place.id })
      return unclear(state)
    }
    default:
      return action(verb, { target: person?.id ?? thing?.id })
  }
}

function unclear(state: GameState): Intent {
  const options = suggestChoices(state).slice(0, 3)
  if (options.length === 0) return { kind: 'refuse', reason: 'Not sure what you mean. Try naming a person, a thing or a place that is here.' }
  return { kind: 'unclear', options: options.map((choice) => ({ label: choice.label, intent: choice.intent as SimpleIntent })) }
}

export class KeywordInterpreter implements Interpreter {
  readonly name = 'keyword' as const
  async interpret(state: GameState, _actorId: string, text: string): Promise<Intent> {
    return interpretByKeywords(state, text)
  }
}

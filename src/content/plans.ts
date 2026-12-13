// Things to do with someone: a workout, dinner, drinks, a film. Asking is a
// roll; if they say yes they offer a few times and places, and at the time
// they wait at the door. Doing it together is the best way to get close.

import type { Needs, Pastime } from '../engine/needs'
import type { SkillId } from '../engine/types'

export const PLAN_KINDS = ['workout', 'dinner', 'drinks', 'coffee', 'film', 'walk', 'study', 'fix', 'dance'] as const
export type PlanKind = (typeof PLAN_KINDS)[number]

export interface PlanType {
  id: PlanKind
  /** "a workout", for sentences. */
  noun: string
  /** "Work out", for buttons. */
  verb: string
  /** Kinds of building it happens in; or the parks; or your home. */
  types?: string[]
  parks?: boolean
  home?: boolean
  /** When people like to do it. */
  slots: ('morning' | 'afternoon' | 'evening' | 'night')[]
  minutes: number
  /** What it costs the player, for both of you. */
  cost: number
  /** The player's needs: from the activity of that name, or these. */
  activityId?: string
  needs?: Partial<Needs>
  pastimes: Pastime[]
  /** The roll that decides whether it goes well. */
  skill: SkillId
  /** Somewhere a date could be. */
  dateable: boolean
  /** Business, on top of friendship, when it goes well. */
  business?: number
  /** Jobs and traits that make someone keen on it, or not. */
  likes: RegExp
  dislikes: RegExp
  /** What happens, when it goes well and when it does not. */
  good: string
  bad: string
  /** Words that ask for it, for the keyword reader and the AI's detail. */
  words: RegExp
}

export const PLAN_TYPES: Record<PlanKind, PlanType> = {
  workout: {
    id: 'workout', noun: 'a workout', verb: 'Work out', types: ['gym'], slots: ['morning', 'afternoon', 'evening'], minutes: 90, cost: 12, activityId: 'workout',
    pastimes: ['exercise'], skill: 'athletics', dateable: false, likes: /trainer|boxer|coach|fighter|police|docker|nurse|violent/, dislikes: /lazy|clerk|accountant|librar|retired/,
    good: 'You push each other through the last set, red-faced and laughing.', bad: 'You flag halfway and spend the rest of it pretending you meant to.',
    words: /\b(work ?out|gym|train(ing)?|lift|exercise|go for a run|spar)\b/,
  },
  dinner: {
    id: 'dinner', noun: 'dinner', verb: 'Have dinner', types: ['diner'], slots: ['evening'], minutes: 120, cost: 40, needs: { food: 50, fun: 15, social: 20 },
    pastimes: ['food'], skill: 'empathy', dateable: true, likes: /chef|cook|waiter|romantic|generous/, dislikes: /greedy/,
    good: 'Good food, the right questions, and the place is closing before either of you notices.', bad: 'The food is fine. The silences are long.',
    words: /\b(dinner|eat out|a meal|grab (a bite|food)|lunch|supper)\b/,
  },
  drinks: {
    id: 'drinks', noun: 'drinks', verb: 'Have a drink', types: ['bar', 'pub'], slots: ['evening', 'night'], minutes: 90, cost: 18, activityId: 'drink',
    pastimes: ['nightlife'], skill: 'persuasion', dateable: true, likes: /bartender|barman|barmaid|docker|gossip|performer|dancer/, dislikes: /priest|preacher|honest|nurse/,
    good: 'One drink becomes three, and the stories get better with each.', bad: 'You nurse one drink each and run out of things to say.',
    words: /\b(a drink|drinks|a pint|a beer|the pub|the bar)\b/,
  },
  coffee: {
    id: 'coffee', noun: 'a coffee', verb: 'Have a coffee', types: ['cafe'], slots: ['morning', 'afternoon'], minutes: 60, cost: 8, needs: { energy: 10, social: 15, fun: 5 },
    pastimes: [], skill: 'empathy', dateable: true, likes: /barista|clerk|student|lecturer|librar|gossip/, dislikes: /docker|night/,
    good: 'Two coffees go cold while you talk.', bad: 'A polite half-hour. They check their phone twice.',
    words: /\b(coffee|a tea|a cuppa|the caf[eé])\b/,
  },
  film: {
    id: 'film', noun: 'a film', verb: 'Watch a film', types: ['cinema'], slots: ['afternoon', 'evening', 'night'], minutes: 150, cost: 24, activityId: 'film',
    pastimes: ['culture'], skill: 'empathy', dateable: true, likes: /actor|actress|usher|projectionist|student|romantic/, dislikes: /docker|mechanic/,
    good: 'You argue about the ending all the way out and agree on everything else.', bad: 'They hated it. You loved it. It\'s a long walk out.',
    words: /\b(film|movie|cinema|the pictures)\b/,
  },
  walk: {
    id: 'walk', noun: 'a walk in the park', verb: 'Go for a walk', parks: true, slots: ['morning', 'afternoon', 'evening'], minutes: 60, cost: 0, activityId: 'park_walk',
    pastimes: ['outdoors'], skill: 'empathy', dateable: true, likes: /gardener|nanny|retired|student|romantic/, dislikes: /lazy|night/,
    good: 'Twice round the park and you know each other better than after a dozen chats.', bad: 'It starts to rain. Neither of you brought an umbrella or much to say.',
    words: /\b(walk|stroll|the park)\b/,
  },
  study: {
    id: 'study', noun: 'a study session', verb: 'Study together', types: ['library', 'college'], slots: ['morning', 'afternoon'], minutes: 120, cost: 0, activityId: 'study',
    pastimes: [], skill: 'investigation', dateable: false, business: 4, likes: /student|lecturer|librar|teacher|tutor|clerk|lawyer|professor/, dislikes: /docker|bouncer|violent|lazy/,
    good: 'You test each other until it sticks. They\'re a good teacher.', bad: 'More gossip than studying, and not much of either.',
    words: /\b(study|revise|homework|the library|read together)\b/,
  },
  fix: {
    id: 'fix', noun: 'a repair job', verb: 'Fix it together', home: true, types: ['workshop'], slots: ['morning', 'afternoon', 'evening'], minutes: 120, cost: 0, needs: { energy: -10, fun: 5 },
    pastimes: [], skill: 'mechanics', dateable: false, business: 8, likes: /mechanic|welder|carpenter|joiner|plumber|electrician|caretaker|handyman/, dislikes: /lawyer|accountant|performer/,
    good: 'Two pairs of hands, one stubborn bolt, and in the end it works.', bad: 'It works for a minute. Then it doesn\'t. You both pretend it does.',
    words: /\b(fix|repair|mend|help me with (the|my)|put up (a|the) shelf)\b/,
  },
  dance: {
    id: 'dance', noun: 'a night out dancing', verb: 'Go dancing', types: ['club'], slots: ['night'], minutes: 150, cost: 30, activityId: 'dance',
    pastimes: ['nightlife', 'exercise'], skill: 'athletics', dateable: true, likes: /dancer|dj|performer|promoter|romantic/, dislikes: /retired|priest|lazy|librar/,
    good: 'The floor, the lights, and the walk home in the small hours.', bad: 'You step on each other\'s feet and leave before the good song.',
    words: /\b(danc(e|ing)|club(bing)?|night out)\b/,
  },
}

/** Which plan someone is asking for, from their words. Falls back to coffee, or dinner for a date. */
export function planFromWords(text: string | undefined, romantic: boolean): PlanKind {
  const words = (text ?? '').toLowerCase()
  for (const type of Object.values(PLAN_TYPES)) if (type.words.test(words)) return type.id
  return romantic ? 'dinner' : 'coffee'
}

// Things to do around the city: look after your needs, have fun, and learn.
// Every skill has at least a cheap, slow way to improve and a dearer, faster
// one; and every skill also improves by using it (engine/needs.ts).
//
// Where: a kind of building (content/city.ts), a named place, or home. Some
// need someone at work there to teach you (a trainer, a lecturer).

import type { Pastime } from '../engine/needs'
import type { Needs } from '../engine/needs'
import type { SkillId } from '../engine/types'

export interface Activity {
  id: string
  label: string
  /** What it is, in a line. */
  hint: string
  at: { types?: string[]; places?: string[]; home?: boolean }
  /** Needs someone working there now. */
  staff?: boolean
  cost: number
  minutes: number
  needs?: Partial<Needs>
  /** Fun from reading: a pleasure or a chore by temperament (this much either way). */
  reading?: number
  /** What kind of pastime it is, for the player's tastes (see engine/needs.ts). */
  kinds?: Pastime[]
  /** Skills it teaches; with several, you choose one. */
  skills?: SkillId[]
  points?: number
  /** An item it needs: used up, or just needed. */
  uses?: { item: string; consumed: boolean }
  sleep?: boolean
  /** Words that ask for it, for the keyword reader. */
  words: RegExp
  /** What happens, told after. */
  done: string
}

export const PARKS = ['loc_corvin_park', 'loc_halden_plaza', 'loc_clocktower_square']
const MENTAL: SkillId[] = ['tech', 'investigation', 'medicine', 'mechanics', 'perception']

export const ACTIVITIES: Activity[] = [
  // --- Home ---------------------------------------------------------------------
  { id: 'sleep', label: 'Sleep until morning', hint: 'A full night in your own bed: energy back, wounds mended.', at: { home: true }, cost: 0, minutes: 0, sleep: true, words: /\b(sleep|go to bed|turn in|get some rest)\b/, done: 'You sleep like the dead and wake to the trams.' },
  { id: 'nap', label: 'Take a nap', hint: 'Two hours on top of the covers.', at: { home: true }, cost: 0, minutes: 120, needs: { energy: 30 }, words: /\b(nap|lie down|doze)\b/, done: 'You doze off to the rain and wake up a little less wrecked.' },
  { id: 'cook', label: 'Cook a meal', hint: 'Cheaper than eating out. Uses a bag of groceries.', at: { home: true }, cost: 0, minutes: 45, needs: { food: 45, fun: 3 }, uses: { item: 'Groceries', consumed: true }, words: /\b(cook|make (dinner|lunch|breakfast|food|a meal))\b/, done: 'Pasta, something from a jar, and it\'s honestly not bad.' },
  { id: 'tv', label: 'Watch TV', hint: 'An hour of something you won\'t remember.', at: { home: true }, cost: 0, minutes: 60, needs: { fun: 12 }, words: /\b(watch (tv|television|telly))\b/, done: 'A quiz show, a cooking show, a documentary about eels.' },
  { id: 'read_home', label: 'Read a book', hint: 'Two hours with a paperback. Fun if you like reading; a chore if not.', at: { home: true }, cost: 0, minutes: 120, reading: 25, skills: ['investigation', 'empathy'], points: 6, uses: { item: 'Paperback', consumed: true }, words: /\b(read (a|the|my) (book|paperback|novel))\b/, done: 'You read until the words swim.' },
  { id: 'dry_fire', label: 'Dry-fire practice', hint: 'An hour handling your pistol, unloaded. Slow, free.', at: { home: true }, cost: 0, minutes: 60, skills: ['firearms'], points: 8, uses: { item: 'Pistol', consumed: false }, words: /\b(dry.?fire|practi[cs]e (with the|my) (gun|pistol))\b/, done: 'Draw, aim, click. Again. Again.' },

  // --- Fun and company ----------------------------------------------------------------
  { id: 'film', label: 'Watch a film', hint: 'Two hours in the dark with popcorn.', at: { types: ['cinema'] }, cost: 12, minutes: 120, needs: { fun: 50, social: 5 }, words: /\b(watch a (film|movie)|see a (film|movie)|go to the (cinema|movies|pictures))\b/, done: 'A heist film. The lights come up and you feel lighter.' },
  { id: 'drink', label: 'Have a drink', hint: 'An hour at the bar, among people.', at: { types: ['bar', 'pub'] }, cost: 6, minutes: 60, needs: { fun: 20, social: 12, food: 5, energy: -5 }, words: /\b(have a drink|get a drink|grab a pint|buy a (drink|pint|beer))\b/, done: 'A pint, the football on mute, someone\'s birthday at the next table.' },
  { id: 'dance', label: 'Dance', hint: 'Two hours on the floor. Exhausting and wonderful.', at: { types: ['club'] }, cost: 15, minutes: 120, needs: { fun: 45, social: 20, energy: -20 }, words: /\b(dance|hit the dance ?floor)\b/, done: 'The bass in your chest and strangers\' arms in the air.' },
  { id: 'park_walk', label: 'Walk in the park', hint: 'An hour under the trees. Free.', at: { places: PARKS }, cost: 0, minutes: 60, needs: { fun: 15, energy: -5 }, words: /\b(walk|stroll|take a walk)\b/, done: 'Pigeons, joggers, a dog that wants your sandwich.' },
  { id: 'meditate', label: 'Sit quietly and breathe', hint: 'An hour on a bench. Steadies the nerves. Free.', at: { places: PARKS }, cost: 0, minutes: 60, needs: { fun: 5 }, skills: ['composure'], points: 8, words: /\b(meditate|breathe|sit quietly|clear my head)\b/, done: 'You sit until your shoulders come down from your ears.' },
  { id: 'people_watch', label: 'People-watch over a coffee', hint: 'An hour at a window seat, noticing.', at: { types: ['cafe'] }, cost: 4, minutes: 60, needs: { energy: 10, food: 5, fun: 5 }, skills: ['perception'], points: 8, words: /\b(people.?watch|sit and watch|watch people)\b/, done: 'A couple arguing in whispers. A man who checks his watch every minute.' },
  { id: 'volunteer', label: 'Volunteer at the hall', hint: 'Two hours helping out. Free, and you meet people.', at: { types: ['hall'] }, cost: 0, minutes: 120, needs: { social: 20, fun: 5 }, skills: ['empathy', 'persuasion'], points: 10, words: /\b(volunteer|help out at the hall)\b/, done: 'Tea, chairs, a long talk with someone who needed one.' },

  // --- The gym ------------------------------------------------------------------------
  { id: 'workout', label: 'Work out on your own', hint: 'An hour of weights and running. Cheap, slow.', at: { types: ['gym'] }, cost: 6, minutes: 60, needs: { energy: -15, fun: 5 }, skills: ['athletics', 'endurance', 'brawl'], points: 10, words: /\b(work out|workout|exercise|lift weights|go for a run|train)\b/, done: 'You sweat through your shirt and feel it in your legs already.' },
  { id: 'trainer', label: 'Session with a personal trainer', hint: 'An hour of being shouted at, properly. Dear, fast.', at: { types: ['gym'] }, staff: true, cost: 45, minutes: 60, needs: { energy: -20 }, skills: ['athletics', 'endurance', 'brawl'], points: 30, words: /\b(personal train(er|ing)|trainer session|hire a trainer)\b/, done: '"Again!" You do it again. And again.' },
  { id: 'spar', label: 'Spar in the ring', hint: 'An hour trading punches with whoever is around. Free, painful.', at: { types: ['gym'] }, cost: 0, minutes: 60, needs: { energy: -20, fun: 10 }, skills: ['brawl', 'intimidation'], points: 10, words: /\b(spar|box|sparring)\b/, done: 'You take more than you give, and learn from every one.' },
  { id: 'boxing_class', label: 'Boxing club night', hint: 'Two hours with a coach: footwork, combinations, staring people down.', at: { types: ['gym'] }, staff: true, cost: 20, minutes: 120, needs: { energy: -25, social: 10 }, skills: ['brawl', 'intimidation'], points: 25, words: /\b(boxing (class|club|lesson))\b/, done: 'Your arms are jelly and your guard is better.' },
  { id: 'parkour', label: 'Free-running class', hint: 'An hour of vaulting walls without a sound. Dear, fast.', at: { types: ['gym'] }, staff: true, cost: 30, minutes: 60, needs: { energy: -20, fun: 15 }, skills: ['athletics', 'stealth'], points: 25, words: /\b(parkour|free.?run)\b/, done: 'You land quieter every time.' },
  { id: 'yoga', label: 'Yoga class', hint: 'An hour of slow breathing in a hot room.', at: { types: ['gym'] }, staff: true, cost: 25, minutes: 60, needs: { energy: -5, fun: 5 }, skills: ['composure', 'athletics'], points: 25, words: /\b(yoga|stretch(ing)? class)\b/, done: 'Calm, bendy, slightly smug.' },
  { id: 'rooftops', label: 'Practise moving unseen', hint: 'An hour slipping between the trees and the dark. Free, slow.', at: { places: PARKS }, cost: 0, minutes: 60, needs: { energy: -10, fun: 5 }, skills: ['stealth'], points: 8, words: /\b(practi[cs]e (sneaking|stealth|moving unseen))\b/, done: 'Twice a dog notices you. The third time, nobody does.' },

  // --- Books and school -----------------------------------------------------------------------
  { id: 'study', label: 'Study at the library', hint: 'Two hours reading up on a subject. Free, slow, broad.', at: { types: ['library'] }, cost: 0, minutes: 120, reading: 15, skills: [...MENTAL, 'empathy'], points: 10, words: /\b(study|read up|research|go to the library)\b/, done: 'A pile of books, a radiator that knocks, notes in the margins.' },
  { id: 'course', label: 'Take a college course', hint: 'Three hours of proper teaching. Dear, fast.', at: { types: ['college'] }, staff: true, cost: 90, minutes: 180, reading: 5, needs: { social: 10, energy: -10 }, skills: [...MENTAL, 'composure', 'empathy', 'persuasion'], points: 40, words: /\b(take a (course|class|lecture)|enrol|attend a lecture)\b/, done: 'Slides, a lecturer who loves the subject, and a head full of it.' },
  { id: 'first_aid', label: 'First-aid course', hint: 'Three hours with a nurse and a dummy. Dear, fast.', at: { types: ['clinic'] }, staff: true, cost: 60, minutes: 180, skills: ['medicine'], points: 35, words: /\b(first.?aid (course|class))\b/, done: 'Compressions, bandages, the recovery position, twice.' },

  // --- Trades -----------------------------------------------------------------------
  { id: 'garage_help', label: 'Lend a hand in the garage', hint: 'Two hours fetching spanners and watching. Free, slow.', at: { types: ['workshop'] }, staff: true, cost: 0, minutes: 120, needs: { energy: -10, social: 8 }, skills: ['mechanics', 'driving'], points: 10, words: /\b(help (out )?(in|at) the garage|lend a hand)\b/, done: 'Oil to the elbows. You know what a gasket is now.' },
  { id: 'driving_lesson', label: 'Driving lesson', hint: 'An hour with an instructor and dual controls. Dear, fast.', at: { types: ['workshop'] }, staff: true, cost: 50, minutes: 60, skills: ['driving'], points: 30, words: /\b(driving lesson|learn to drive)\b/, done: 'Three-point turns until you can do them in your sleep.' },
  { id: 'range', label: 'Shooting range', hint: 'An hour at the police range, with an instructor. Dear, fast.', at: { types: ['police'] }, staff: true, cost: 35, minutes: 60, skills: ['firearms'], points: 30, words: /\b(shooting range|gun range|shoot targets)\b/, done: 'Ear defenders, paper targets, and a tighter group by the end.' },

  // --- The street's arts ------------------------------------------------------------------
  { id: 'regulars', label: 'Listen to the regulars', hint: 'Two hours at the bar, ears open. Cheap, slow.', at: { types: ['bar', 'pub'] }, cost: 6, minutes: 120, needs: { social: 15, fun: 15, food: 5 }, skills: ['streetwise'], points: 10, words: /\b(listen to the regulars|hang (out )?at the bar|pick up gossip)\b/, done: 'Who owes who, who is seeing who, and who to avoid.' },
  { id: 'rounds', label: 'Buy rounds for the old hands', hint: 'Two hours and a lot of drinks for people who know everything. Dear, fast.', at: { types: ['bar', 'pub'] }, cost: 40, minutes: 120, needs: { social: 20, fun: 15, energy: -10 }, skills: ['streetwise'], points: 30, words: /\b(buy (a )?rounds?|buy drinks for)\b/, done: 'By the fourth round they\'re telling you everything.' },
  { id: 'card_tricks', label: 'Card tricks with the regulars', hint: 'An hour of sleight of hand for beers. Cheap, slow.', at: { types: ['pub'] }, cost: 5, minutes: 60, needs: { fun: 15, social: 10 }, skills: ['sleight_of_hand'], points: 10, words: /\b(card tricks?|practi[cs]e sleight)\b/, done: 'You drop the ace twice, and then you don\'t.' },
  { id: 'acting', label: 'Acting class', hint: 'Two hours of lying beautifully on purpose. Dear, fast.', at: { types: ['theatre'] }, staff: true, cost: 40, minutes: 120, needs: { fun: 15, social: 10 }, skills: ['deception', 'persuasion'], points: 30, words: /\b(acting (class|lesson))\b/, done: 'You cry on cue by the end. The teacher claps once.' },
  { id: 'magic', label: 'Magic workshop', hint: 'Two hours with an old conjuror. Dear, fast.', at: { types: ['theatre'] }, staff: true, cost: 40, minutes: 120, needs: { fun: 20 }, skills: ['sleight_of_hand', 'deception'], points: 30, words: /\b(magic (class|workshop|lesson)|conjur)\b/, done: 'The coin vanishes. Where did it go? You know now.' },
  { id: 'vip', label: 'Talk your way into the VIP room', hint: 'An hour of nerve at the club door. Free, slow.', at: { types: ['club'] }, cost: 0, minutes: 60, needs: { fun: 10, social: 10 }, skills: ['deception', 'persuasion'], points: 8, words: /\b(vip|talk (my|your) way in)\b/, done: 'You don\'t get in. You get closer.' },
  { id: 'debate', label: 'Debate night at the hall', hint: 'Two hours of arguing with strangers. Free, slow.', at: { types: ['hall'] }, cost: 0, minutes: 120, needs: { social: 15, fun: 10 }, skills: ['persuasion', 'intimidation'], points: 10, words: /\b(debate|argue at the hall)\b/, done: 'You win one argument and lose two, which is how you learn.' },
]

/** Food, energy and fun from things you buy and eat or drink on the spot. */
export function foodOf(item: { name: string; heal?: number }): Partial<Needs> {
  const name = item.name.toLowerCase()
  if (/coffee|tea/.test(name)) return { energy: 15, food: 5 }
  if (/beer|whisky|cocktail|pint/.test(name)) return { fun: 10, social: 5 }
  if (/cake|bun|snack|painkiller/.test(name)) return { food: 12, fun: 3 }
  if (item.heal) return { food: 15 + item.heal * 10 }
  return {}
}

/** Which activities are which kind of pastime. */
const KINDS: Record<string, Pastime[]> = {
  nap: ['lounge'], tv: ['lounge'], cook: ['food'],
  film: ['culture'], acting: ['culture'], magic: ['culture'],
  drink: ['nightlife'], dance: ['nightlife', 'exercise'], vip: ['nightlife'], regulars: ['nightlife'], rounds: ['nightlife'], card_tricks: ['nightlife'],
  park_walk: ['outdoors'], meditate: ['outdoors'], rooftops: ['outdoors', 'exercise'],
  workout: ['exercise'], trainer: ['exercise'], spar: ['exercise'], boxing_class: ['exercise'], parkour: ['exercise'], yoga: ['exercise'],
}
for (const activity of ACTIVITIES) if (KINDS[activity.id]) activity.kinds = KINDS[activity.id]

// The built-in town generator. Used when the AI is off or its town could not be
// used, and in tests. It always deals the same kinds of cards: someone friendly
// who turns out to be a criminal with a night job, honest work, someone rich,
// someone with a secret, and people who talk about each other.

import type { CastSpec, PersonSpec } from '../engine/cast'
import { nextFloat } from '../engine/rng'
import type { RngState } from '../engine/types'

/** Where the town's people can be found. The party's own room is left out. */
export const CAST_PLACES = [
  'loc_stopped_clock', 'loc_tallow_street', 'loc_ropewalk_alley', 'loc_clocktower_square',
  'loc_halden_plaza', 'loc_stair_market', 'loc_gate_nine', 'loc_neon_mile',
]

export const ARRIVAL_PLACE = 'loc_tallow_street'

const FIRST = ['Marlon', 'Tess', 'Dario', 'Ivy', 'Cyrus', 'Nadia', 'Otto', 'Rosa', 'Felix', 'Lena', 'Abel', 'Mira', 'Jonah', 'Sasha', 'Vic', 'Imogen', 'Rafa', 'Edie', 'Kofi', 'Greta']
const LAST = ['Quill', 'Okafor', 'Brandt', 'Lisle', 'Moreno', 'Hale', 'Varga', 'Pryor', 'Achebe', 'Sorel', 'Dunne', 'Castell', 'Wexley', 'Ibarra', 'Novak', 'Fenn']

export const REASONS = [
  'A cousin promised you a job here. The cousin is not answering the phone.',
  'You inherited a room above a laundromat on Tallow Street from an aunt you barely knew.',
  'You missed the last ferry out and decided to stay a while.',
  'You are starting over after a bad year somewhere else, and this was the cheapest ticket.',
  'An old friend wrote that there was work at the port. The letter was three months old.',
]

interface Archetype {
  standing: PersonSpec['standing']
  roles: string[]
  looks: string[]
  personality: string[]
  wants: string[]
  secret: string[]
  homes: string[]
  schedule: PersonSpec['schedule']
  tier: PersonSpec['tier']
  strengths: PersonSpec['strengths']
  trained: PersonSpec['trained']
  weapon: PersonSpec['weapon']
  faction?: PersonSpec['faction']
  intro: string[]
}

const pickFrom = <T,>(rng: RngState, list: readonly T[]): T => list[Math.floor(nextFloat(rng) * list.length)]

const CRIMINAL: Archetype = {
  standing: 'criminal',
  roles: ['easy-going regular', 'man who knows everyone', 'friendly guy at the bar'],
  looks: ['a wiry man in a leather jacket', 'a smiling man with a gold tooth', 'a lanky man in a tracksuit top'],
  personality: ['Warm, funny and generous with drinks. Never answers a question directly.'],
  wants: ['A new face nobody in town knows, for a job tonight.'],
  secret: ['In and out of jail for most of his life. Out on parole now, and running errands for the Tallymen again.'],
  homes: ['loc_stopped_clock', 'loc_ropewalk_alley'],
  schedule: 'any',
  tier: 'capable',
  strengths: ['charm', 'reflex'],
  trained: ['streetwise', 'deception', 'brawl', 'stealth'],
  weapon: 'knife',
  faction: 'tallymen',
  intro: ['"{first}. Everyone round here knows me. Now you do too."'],
}

const WORKER: Archetype = {
  standing: 'worker',
  roles: ['coffee cart owner', 'night-shift cook', 'market stall keeper'],
  looks: ['a woman in fingerless gloves', 'a tired cook in a stained apron', 'a broad woman stacking fruit crates'],
  personality: ['Talks while she works, remembers every face, has no time for nonsense.'],
  wants: ['An extra pair of hands for a day, and for the regulars to pay on time.'],
  secret: ['Owes the bank more than the business makes. One bad month and it is gone.'],
  homes: ['loc_clocktower_square', 'loc_stair_market', 'loc_tallow_street'],
  schedule: 'day',
  tier: 'minor',
  strengths: ['grit'],
  trained: ['perception', 'empathy'],
  weapon: 'fists',
  intro: ['"{first}. And you\'re new. I\'d remember you otherwise."'],
}

const OFFICIAL: Archetype = {
  standing: 'official',
  roles: ['off-duty police sergeant', 'parole officer', 'night gate officer'],
  looks: ['a heavy-set man with a neat moustache', 'a sharp-eyed woman in a raincoat', 'a grey-haired woman with a thermos'],
  personality: ['Polite, patient, and always watching the room.'],
  wants: ['One quiet week. And to see certain people back where they belong.'],
  secret: ['Takes an envelope from the Tallymen every month to look the other way on the docks.'],
  homes: ['loc_clocktower_square', 'loc_gate_nine', 'loc_tallow_street'],
  schedule: 'any',
  tier: 'capable',
  strengths: ['insight', 'grit'],
  trained: ['perception', 'intimidation', 'investigation', 'firearms'],
  weapon: 'pistol',
  intro: ['"{first} {last}. I keep an eye on things around here."'],
}

const POPULAR: Archetype = {
  standing: 'popular',
  roles: ['bar owner', 'singer at the Neon Mile', 'street preacher'],
  looks: ['a woman with reading glasses on a cord', 'a man in a velvet jacket', 'a young woman with a painted clock on her coat'],
  personality: ['Knows everyone\'s business and likes to share it, kindly.'],
  wants: ['A full house and no trouble inside it.'],
  secret: ['Lets the Tallymen use the back room. Hates it, and does it anyway.'],
  homes: ['loc_stopped_clock', 'loc_neon_mile'],
  schedule: 'any',
  tier: 'minor',
  strengths: ['charm', 'insight'],
  trained: ['empathy', 'persuasion', 'streetwise'],
  weapon: 'fists',
  intro: ['"Call me {first}. Everyone does."'],
}

const RICH: Archetype = {
  standing: 'rich',
  roles: ['property developer', 'shipping company director'],
  looks: ['a silver-haired man in a camel coat', 'a woman in a tailored suit with two phones'],
  personality: ['Charming to anyone who might be useful, cold to anyone who is not.'],
  wants: ['To buy the rest of Ropewalk cheap, and for nobody to ask why.'],
  secret: ['The fires in Ropewalk last winter were set on their orders.'],
  homes: ['loc_halden_plaza', 'loc_clocktower_square'],
  schedule: 'day',
  tier: 'capable',
  strengths: ['charm', 'wits'],
  trained: ['persuasion', 'deception', 'composure'],
  weapon: 'fists',
  faction: 'halden',
  intro: ['"{first} {last}. You\'ll have seen the name on the hoardings."'],
}

const HEIR: Archetype = {
  standing: 'heir',
  roles: ['bored young heir', 'student with a trust fund'],
  looks: ['a young man in an expensive coat that is too big for him', 'a young woman in sunglasses at night'],
  personality: ['Restless, reckless and lonely. Pays for everyone and trusts no one.'],
  wants: ['Anything that is not the family business.'],
  secret: ['Has been selling the family\'s things to cover gambling debts with the Tallymen.'],
  homes: ['loc_neon_mile', 'loc_halden_plaza', 'loc_stopped_clock'],
  schedule: 'night',
  tier: 'minor',
  strengths: ['charm'],
  trained: ['persuasion', 'driving'],
  weapon: 'fists',
  intro: ['"I\'m {first}. Don\'t ask about the surname, everyone does."'],
}

const POOR: Archetype = {
  standing: 'poor',
  roles: ['retired dock worker', 'man who sleeps by the tram stop', 'old harbour pilot'],
  looks: ['an old man in a pea coat', 'a thin man with a shopping trolley', 'an old woman feeding pigeons'],
  personality: ['Sees everything because nobody looks back at them.'],
  wants: ['A hot meal, and someone who listens.'],
  secret: ['Saw who started the Ropewalk fires, and has told no one.'],
  homes: ['loc_tallow_street', 'loc_gate_nine', 'loc_stair_market', 'loc_stopped_clock'],
  schedule: 'any',
  tier: 'minor',
  strengths: ['insight'],
  trained: ['perception', 'streetwise'],
  weapon: 'fists',
  intro: ['"{first}. Not that anyone asks."'],
}

const MUSCLE: Archetype = {
  standing: 'criminal',
  roles: ['doorman', 'tow-truck driver'],
  looks: ['a huge man with a shaved head', 'a woman with boxer\'s shoulders and a cold stare'],
  personality: ['Says little and remembers every slight.'],
  wants: ['To be taken seriously by the Tallymen.'],
  secret: ['Collects debts for the Tallymen, with his hands.'],
  homes: ['loc_neon_mile', 'loc_gate_nine', 'loc_ropewalk_alley'],
  schedule: 'night',
  tier: 'dangerous',
  strengths: ['brawn', 'grit'],
  trained: ['brawl', 'intimidation', 'athletics', 'endurance'],
  weapon: 'bat',
  faction: 'tallymen',
  intro: ['"{first}. That\'s all you need."'],
}

function person(rng: RngState, key: string, type: Archetype, usedNames: Set<string>, usedHomes: Set<string>): PersonSpec {
  let first = pickFrom(rng, FIRST)
  for (let tries = 0; usedNames.has(first) && tries < 40; tries++) first = pickFrom(rng, FIRST)
  usedNames.add(first)
  const last = pickFrom(rng, LAST)
  const free = type.homes.filter((home) => !usedHomes.has(home))
  const home = pickFrom(rng, free.length ? free : type.homes)
  usedHomes.add(home)
  const fill = (line: string) => line.replace(/\{first\}/g, first).replace(/\{last\}/g, last)
  return {
    key,
    name: `${first} ${last}`,
    look: pickFrom(rng, type.looks),
    role: pickFrom(rng, type.roles),
    standing: type.standing,
    personality: pickFrom(rng, type.personality),
    wants: pickFrom(rng, type.wants),
    secret: pickFrom(rng, type.secret),
    home,
    schedule: type.schedule,
    attitude: type.standing === 'criminal' && type.tier !== 'dangerous' ? 1 : 0,
    intro: fill(pickFrom(rng, type.intro)),
    tier: type.tier,
    strengths: type.strengths,
    trained: type.trained,
    weapon: type.weapon,
    faction: type.faction ?? 'none',
    offer: null,
    gossip: [],
  }
}

/** A complete town from a seed. Same seed, same town. */
export function randomCast(seed: number, reason?: string): CastSpec {
  const rng: RngState = { seed: seed | 0 }
  const names = new Set<string>()
  const homes = new Set<string>()
  const crook = person(rng, 'crook', CRIMINAL, names, homes)
  const worker = person(rng, 'worker', WORKER, names, homes)
  const official = person(rng, 'official', OFFICIAL, names, homes)
  const popular = person(rng, 'popular', POPULAR, names, homes)
  const rich = person(rng, 'rich', RICH, names, homes)
  const heir = person(rng, 'heir', HEIR, names, homes)
  const poor = person(rng, 'poor', POOR, names, homes)
  const muscle = person(rng, 'muscle', MUSCLE, names, homes)
  const first = (spec: PersonSpec) => spec.name.split(' ')[0]

  crook.offer = {
    kind: 'criminal',
    summary: 'Collect a parcel at Gate Nine at night',
    pitch: `"Tell you what, you seem all right. A friend of mine has a little welcome gift for you. Meet me at Gate Nine after dark, pick up one parcel, carry it two streets. Two hundred dollars, cash. Easy money."`,
    place: 'loc_gate_nine',
    when: 'night',
    skill: 'stealth',
    difficulty: 'moderate',
    reward: 200,
    successText: `The parcel changes hands in the shadow of the containers. ${first(crook)} counts out the money with a grin. "Knew you were all right."`,
    failureText: 'A torch beam swings across the containers and lands on you. Somebody shouts. Somebody else is already running at you.',
    dangerous: true,
  }
  worker.offer = {
    kind: 'legal',
    summary: `Help ${first(worker)} through a busy day`,
    pitch: `"You looking for work? I could use a hand tomorrow, or today if you're quick. Sixty dollars a shift, and you eat for free."`,
    place: worker.home,
    when: 'day',
    skill: 'endurance',
    difficulty: 'easy',
    reward: 60,
    successText: `Hours of lifting, serving and smiling. ${first(worker)} pays you in cash and tells you to come back.`,
    failureText: `You drop more than you carry. ${first(worker)} pays you half, and doesn't say anything, which is worse.`,
    dangerous: false,
  }
  rich.offer = {
    kind: 'shady',
    summary: 'Find out who is asking questions about the fires',
    pitch: `"You're new, so nobody will notice you. Someone has been asking questions about last winter's fires. Find out who, and there's five hundred in it for you."`,
    place: 'loc_stair_market',
    when: 'day',
    skill: 'streetwise',
    difficulty: 'hard',
    reward: 500,
    successText: 'A few careful questions and a name comes back to you. Whether you hand it over is another matter, but the money is real.',
    failureText: 'You ask one question too many. Doors close, and people remember your face.',
    dangerous: false,
  }

  crook.gossip = []
  official.gossip = [{ about: 'crook', line: `"I saw you talking to ${first(crook)}. Be careful. In and out of jail since he was sixteen. Out right now. That might change soon."` }]
  popular.gossip = [
    { about: 'crook', line: `"${first(crook)}'s charming, I'll give him that. So was the last new face he took under his wing. They're doing four years."` },
    { about: 'heir', line: `"Sweet kid, ${first(heir)}. Losing a fortune at cards, and it isn't theirs to lose."` },
  ]
  poor.gossip = [
    { about: 'rich', line: `"That one in the fancy coat? Owns half the streets that burned last winter. Funny, that."` },
    { about: 'crook', line: `"${first(crook)} runs errands for the Tallymen. Everybody knows. Nobody says."` },
  ]
  worker.gossip = [{ about: 'popular', line: `"${first(popular)} is good people. Mostly. Don't go in the back room, is all."` }]
  heir.gossip = [{ about: 'muscle', line: `"Stay away from ${first(muscle)}. I owe the people ${first(muscle)} works for. You don't want to."` }]
  muscle.gossip = []
  rich.gossip = [{ about: 'official', line: `"${first(official)}? Reasonable. Everyone in this town has a price, and that one's is low."` }]

  // Someone is always around when the tram drops you off.
  for (const local of [poor, worker, popular]) {
    const there = [crook, worker, official, popular, rich, heir, poor, muscle].filter((entry) => entry.home === ARRIVAL_PLACE && entry.schedule !== 'night')
    if (there.length >= 2) break
    if (local.home !== ARRIVAL_PLACE) local.home = ARRIVAL_PLACE
  }
  const reasonText = reason?.trim() || pickFrom(rng, REASONS)
  return {
    background: 'Saint Corvin\'s old dock district, Ropewalk, is changing: warehouses burned last winter and glass towers are going up where they stood. The Tallymen run the streets at night, the police mostly let them, and everybody is waiting to see who ends up owning what.',
    arrival: `The tram drops you on Tallow Street in the late afternoon rain. ${reasonText} You don't know a soul here, and nobody looks twice at you. Yet.`,
    reason: reasonText,
    start: ARRIVAL_PLACE,
    people: [crook, worker, official, popular, rich, heir, poor, muscle],
  }
}

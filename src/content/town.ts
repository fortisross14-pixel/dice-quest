// The built-in town generator. Used when the AI is off or its town could not be
// used, and in tests. A town is fourteen people: a few with something to offer
// (a gig, a steady job, a deal), most of them just living their lives, and
// every one of them with a profile the player finds out bit by bit.

import type { CastSpec, PersonSpec } from '../engine/cast'
import { nextFloat } from '../engine/rng'
import type { Gender, Orientation, RngState, SocialStyle, Trait } from '../engine/types'

/** Where the town's people can be found. The party's own room is left out. */
export const CAST_PLACES = [
  'loc_stopped_clock', 'loc_tallow_street', 'loc_ropewalk_alley', 'loc_clocktower_square',
  'loc_halden_plaza', 'loc_stair_market', 'loc_gate_nine', 'loc_neon_mile',
]

export const ARRIVAL_PLACE = 'loc_tallow_street'

const FIRST: Record<Gender, string[]> = {
  man: ['Marlon', 'Dario', 'Cyrus', 'Otto', 'Felix', 'Abel', 'Jonah', 'Vic', 'Rafa', 'Kofi', 'Teo', 'Hugo', 'Emil', 'Silas', 'Bram'],
  woman: ['Tess', 'Ivy', 'Nadia', 'Rosa', 'Lena', 'Mira', 'Imogen', 'Edie', 'Greta', 'Ada', 'Yara', 'Noor', 'Clio', 'June', 'Petra'],
  nonbinary: ['Sasha', 'Robin', 'Ash', 'Quinn', 'Ren'],
}
const LAST = ['Quill', 'Okafor', 'Brandt', 'Lisle', 'Moreno', 'Hale', 'Varga', 'Pryor', 'Achebe', 'Sorel', 'Dunne', 'Castell', 'Wexley', 'Ibarra', 'Novak', 'Fenn', 'Marsh', 'Kowal', 'Adeyemi', 'Lund']

const RESIDENCES = [
  'a flat above the noodle counter on Tallow Street', 'a narrow house on the Stair Market steps', 'a room at the Breakwater Motel',
  'a converted rope shed in Ropewalk', 'a glass apartment in Glasshouse', 'a houseboat off Saltmarsh Flats',
  'a bedsit behind the Neon Mile theatres', 'their mother\'s place in the Narrows', 'a loft over a closed chandlery',
  'a terrace house on Meridian Hill', 'a camp bed in the back of their work', 'nowhere fixed',
]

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
  looks: Record<Gender, string[]>
  ages: [number, number]
  social: SocialStyle[]
  traits: Trait[]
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
const between = (rng: RngState, [low, high]: [number, number]) => low + Math.floor(nextFloat(rng) * (high - low + 1))

const look = (man: string[], woman: string[], nonbinary: string[] = []): Record<Gender, string[]> => ({ man, woman, nonbinary: nonbinary.length ? nonbinary : [...man, ...woman].map((entry) => entry.replace(/\b(man|woman)\b/, 'person')) })

const ARCHETYPES: Record<string, Archetype> = {
  crook: {
    standing: 'criminal', roles: ['easy-going regular', 'someone who knows everyone'],
    looks: look(['a wiry man in a leather jacket', 'a smiling man with a gold tooth'], ['a sharp woman in a leather jacket', 'a laughing woman with a gold tooth']),
    ages: [28, 45], social: ['charming', 'open'], traits: ['greedy', 'gossip'],
    personality: ['Warm, funny and generous with drinks. Never answers a question directly.'],
    wants: ['A new face nobody in town knows, for a job tonight.'],
    secret: ['In and out of jail most of their life. Out on parole now, and running errands for the Tallymen again.'],
    homes: ['loc_stopped_clock', 'loc_ropewalk_alley'], schedule: 'any', tier: 'capable', strengths: ['charm', 'reflex'],
    trained: ['streetwise', 'deception', 'brawl', 'stealth'], weapon: 'knife', faction: 'tallymen',
    intro: ['"{first}. Everyone round here knows me. Now you do too."'],
  },
  muscle: {
    standing: 'criminal', roles: ['doorman', 'tow-truck driver'],
    looks: look(['a huge man with a shaved head'], ['a woman with boxer\'s shoulders and a cold stare']),
    ages: [25, 40], social: ['guarded', 'blunt'], traits: ['violent', 'loyal'],
    personality: ['Says little and remembers every slight.'], wants: ['To be taken seriously by the Tallymen.'],
    secret: ['Collects debts for the Tallymen, with their hands.'],
    homes: ['loc_neon_mile', 'loc_gate_nine', 'loc_ropewalk_alley'], schedule: 'night', tier: 'dangerous', strengths: ['brawn', 'grit'],
    trained: ['brawl', 'intimidation', 'athletics', 'endurance'], weapon: 'bat', faction: 'tallymen',
    intro: ['"{first}. That\'s all you need."'],
  },
  cafe: {
    standing: 'worker', roles: ['coffee cart owner', 'market stall keeper'],
    looks: look(['a broad man stacking fruit crates', 'a man in a flat cap and fingerless gloves'], ['a woman in fingerless gloves', 'a broad woman stacking fruit crates']),
    ages: [35, 58], social: ['warm', 'blunt'], traits: ['honest', 'gossip'],
    personality: ['Talks while they work, remembers every face, has no time for nonsense.'],
    wants: ['Reliable help, and for the regulars to pay on time.'],
    secret: ['Owes the bank more than the business makes. One bad month and it is gone.'],
    homes: ['loc_clocktower_square', 'loc_stair_market'], schedule: 'day', tier: 'minor', strengths: ['grit'],
    trained: ['perception', 'empathy'], weapon: 'fists',
    intro: ['"{first}. And you\'re new. I\'d remember you otherwise."'],
  },
  barkeep: {
    standing: 'popular', roles: ['bar owner', 'bartender'],
    looks: look(['a man in a velvet waistcoat polishing glasses'], ['a woman with reading glasses on a cord']),
    ages: [40, 62], social: ['warm', 'charming'], traits: ['gossip', 'generous'],
    personality: ['Knows everyone\'s business and likes to share it, kindly.'], wants: ['A full house and no trouble inside it.'],
    secret: ['Lets the Tallymen use the back room. Hates it, and does it anyway.'],
    homes: ['loc_stopped_clock'], schedule: 'any', tier: 'minor', strengths: ['charm', 'insight'],
    trained: ['empathy', 'persuasion', 'streetwise'], weapon: 'fists',
    intro: ['"Call me {first}. Everyone does."'],
  },
  sergeant: {
    standing: 'official', roles: ['police sergeant', 'detective'],
    looks: look(['a heavy-set man with a neat moustache'], ['a sharp-eyed woman in a raincoat']),
    ages: [38, 55], social: ['reserved', 'blunt'], traits: ['honest', 'jealous'],
    personality: ['Polite, patient, and always watching the room.'], wants: ['One case they can actually close.'],
    secret: ['Their own partner was paid off by the Tallymen. They know, and have told nobody.'],
    homes: ['loc_clocktower_square', 'loc_gate_nine'], schedule: 'day', tier: 'capable', strengths: ['insight', 'grit'],
    trained: ['perception', 'intimidation', 'investigation', 'firearms'], weapon: 'pistol',
    intro: ['"Sergeant {first} {last}. I keep an eye on things around here."'],
  },
  councillor: {
    standing: 'official', roles: ['city councillor', 'deputy mayor'],
    looks: look(['a silver-haired man with a campaign badge'], ['a woman in a navy suit with a campaign badge']),
    ages: [45, 66], social: ['charming'], traits: ['greedy', 'treacherous'],
    personality: ['Shakes every hand and remembers none of the names.'], wants: ['Four more years.'],
    secret: ['Took money from a developer to rezone the burned lots.'],
    homes: ['loc_clocktower_square'], schedule: 'day', tier: 'minor', strengths: ['charm', 'wits'],
    trained: ['persuasion', 'deception', 'composure'], weapon: 'fists',
    intro: ['"{first} {last}, your councillor. For now. Vote early!"'],
  },
  organizer: {
    standing: 'popular', roles: ['community organiser', 'youth worker'],
    looks: look(['a young man with a clipboard and paint on his hands'], ['a young woman with a clipboard and a megaphone']),
    ages: [24, 38], social: ['open', 'warm'], traits: ['honest', 'romantic'],
    personality: ['Idealistic, tireless, a little naive.'], wants: ['To win, and to keep Ropewalk for the people who live in it.'],
    secret: ['Their campaign is three weeks from running out of money.'],
    homes: ['loc_stair_market', 'loc_tallow_street'], schedule: 'day', tier: 'minor', strengths: ['charm'],
    trained: ['persuasion', 'empathy'], weapon: 'fists',
    intro: ['"{first} {last}. I\'m running for council. Want a leaflet?"'],
  },
  developer: {
    standing: 'rich', roles: ['property developer', 'shipping director'],
    looks: look(['a silver-haired man in a camel coat'], ['a woman in a tailored suit with two phones']),
    ages: [45, 65], social: ['charming', 'reserved'], traits: ['greedy', 'treacherous'],
    personality: ['Charming to anyone useful, cold to anyone who is not.'], wants: ['The rest of Ropewalk, cheap.'],
    secret: ['The fires in Ropewalk last winter were set on their orders.'],
    homes: ['loc_halden_plaza'], schedule: 'day', tier: 'capable', strengths: ['charm', 'wits'],
    trained: ['persuasion', 'deception', 'composure'], weapon: 'fists', faction: 'halden',
    intro: ['"{first} {last}. You\'ll have seen the name on the hoardings."'],
  },
  heir: {
    standing: 'heir', roles: ['bored young heir', 'student with a trust fund'],
    looks: look(['a young man in an expensive coat too big for him'], ['a young woman in sunglasses at night']),
    ages: [20, 28], social: ['open', 'charming'], traits: ['romantic', 'jealous'],
    personality: ['Restless, reckless and lonely. Pays for everyone and trusts no one.'], wants: ['Anything that is not the family business.'],
    secret: ['Has been selling the family\'s things to cover gambling debts with the Tallymen.'],
    homes: ['loc_neon_mile', 'loc_stopped_clock'], schedule: 'night', tier: 'minor', strengths: ['charm'],
    trained: ['persuasion', 'driving'], weapon: 'fists',
    intro: ['"I\'m {first}. Don\'t ask about the surname, everyone does."'],
  },
  drifter: {
    standing: 'poor', roles: ['retired dock worker', 'old harbour pilot'],
    looks: look(['an old man in a pea coat', 'a thin man with a shopping trolley'], ['an old woman feeding pigeons']),
    ages: [60, 80], social: ['reserved', 'blunt'], traits: ['honest', 'gossip'],
    personality: ['Sees everything because nobody looks back.'], wants: ['A hot meal, and someone who listens.'],
    secret: ['Saw who started the Ropewalk fires, and has told no one.'],
    homes: ['loc_tallow_street', 'loc_gate_nine'], schedule: 'any', tier: 'minor', strengths: ['insight'],
    trained: ['perception', 'streetwise'], weapon: 'fists',
    intro: ['"{first}. Not that anyone asks."'],
  },
  nurse: {
    standing: 'worker', roles: ['night nurse', 'paramedic'],
    looks: look(['a tired man in hospital scrubs'], ['a tired woman in hospital scrubs']),
    ages: [26, 50], social: ['warm', 'reserved'], traits: ['honest', 'loyal'],
    personality: ['Kind, worn out, and funnier than they look.'], wants: ['Sleep. Eventually.'],
    secret: ['Steals painkillers from the ward for a sick relative.'],
    homes: ['loc_tallow_street', 'loc_stopped_clock', 'loc_neon_mile'], schedule: 'any', tier: 'minor', strengths: ['wits'],
    trained: ['medicine', 'empathy'], weapon: 'fists', intro: ['"{first}. I\'m off shift, so don\'t show me anything gross."'],
  },
  student: {
    standing: 'drifter', roles: ['art student', 'music student'],
    looks: look(['a lanky young man with paint on his jeans'], ['a young woman with headphones and paint on her jeans']),
    ages: [19, 25], social: ['open'], traits: ['romantic', 'lazy'],
    personality: ['Enthusiastic about everything for about a week.'], wants: ['Someone to go out with tonight.'],
    secret: ['Was expelled a month ago and hasn\'t told their parents.'],
    homes: ['loc_neon_mile', 'loc_stair_market'], schedule: 'any', tier: 'minor', strengths: ['reflex'],
    trained: ['stealth', 'tech'], weapon: 'fists', intro: ['"I\'m {first}! You\'re new, right? Finally, a new face."'],
  },
  driver: {
    standing: 'worker', roles: ['taxi driver', 'delivery rider'],
    looks: look(['a chatty man with a taxi badge on a lanyard'], ['a chatty woman with a taxi badge on a lanyard']),
    ages: [30, 55], social: ['open', 'warm'], traits: ['treacherous', 'gossip'],
    personality: ['Instantly friendly, full of stories, offers to show you around.'], wants: ['A new friend, they say.'],
    secret: ['Sells information about newcomers to whoever pays: the Tallymen, the Bureau, anyone.'],
    homes: ['loc_tallow_street', 'loc_gate_nine'], schedule: 'any', tier: 'minor', strengths: ['charm', 'reflex'],
    trained: ['driving', 'streetwise', 'deception'], weapon: 'fists', intro: ['"{first}! Anything you need in this town, you ask me first."'],
  },
  teacher: {
    standing: 'worker', roles: ['retired teacher', 'librarian'],
    looks: look(['an elderly man with a newspaper and a cane'], ['an elderly woman with a library tote bag']),
    ages: [62, 78], social: ['reserved'], traits: ['honest', 'generous'],
    personality: ['Precise, dry, impossible to lie to.'], wants: ['For somebody in this town to read a book.'],
    secret: ['Writes anonymous letters to the paper about the councillor.'],
    homes: ['loc_clocktower_square', 'loc_stair_market'], schedule: 'day', tier: 'minor', strengths: ['wits', 'insight'],
    trained: ['investigation', 'empathy'], weapon: 'fists', intro: ['"{first} {last}. Thirty years of teaching. I can tell when you\'re lying."'],
  },
}

function orientation(rng: RngState): Orientation {
  const roll = nextFloat(rng)
  return roll < 0.68 ? 'straight' : roll < 0.8 ? 'gay' : roll < 0.95 ? 'bi' : 'ace'
}

function person(rng: RngState, key: string, type: Archetype, used: { names: Set<string>; homes: Set<string> }, gender?: Gender): PersonSpec {
  const sex: Gender = gender ?? (nextFloat(rng) < 0.06 ? 'nonbinary' : nextFloat(rng) < 0.5 ? 'man' : 'woman')
  let first = pickFrom(rng, FIRST[sex])
  for (let tries = 0; used.names.has(first) && tries < 40; tries++) first = pickFrom(rng, FIRST[sex])
  used.names.add(first)
  const last = pickFrom(rng, LAST)
  const free = type.homes.filter((home) => !used.homes.has(home))
  const home = pickFrom(rng, free.length ? free : type.homes)
  used.homes.add(home)
  const fill = (line: string) => line.replace(/\{first\}/g, first).replace(/\{last\}/g, last)
  const traits = [...new Set([pickFrom(rng, type.traits), ...(nextFloat(rng) < 0.4 ? [pickFrom(rng, type.traits)] : [])])]
  return {
    key,
    name: `${first} ${last}`,
    look: pickFrom(rng, type.looks[sex]),
    role: pickFrom(rng, type.roles),
    standing: type.standing,
    personality: pickFrom(rng, type.personality),
    wants: pickFrom(rng, type.wants),
    secret: pickFrom(rng, type.secret),
    home,
    schedule: type.schedule,
    attitude: 0,
    intro: fill(pickFrom(rng, type.intro)),
    tier: type.tier,
    strengths: type.strengths,
    trained: type.trained,
    weapon: type.weapon,
    faction: type.faction ?? 'none',
    offer: null,
    gossip: [],
    gender: sex,
    age: between(rng, type.ages),
    orientation: orientation(rng),
    residence: pickFrom(rng, RESIDENCES),
    social: pickFrom(rng, type.social),
    traits,
    hiring: null,
  }
}

/** A complete town from a seed. Same seed, same town. */
export function randomCast(seed: number, reason?: string): CastSpec {
  const rng: RngState = { seed: seed | 0 }
  const used = { names: new Set<string>(), homes: new Set<string>() }
  const make = (key: keyof typeof ARCHETYPES, gender?: Gender) => person(rng, key, ARCHETYPES[key], used, gender)
  const crook = make('crook')
  const muscle = make('muscle')
  const cafe = make('cafe')
  const barkeep = make('barkeep')
  const sergeant = make('sergeant')
  const councillor = make('councillor')
  const organizer = make('organizer')
  const developer = make('developer')
  const heir = make('heir')
  const drifter = make('drifter')
  const nurse = make('nurse')
  const student = make('student')
  const driver = make('driver')
  const teacher = make('teacher')
  const first = (spec: PersonSpec) => spec.name.split(' ')[0]
  const they = (spec: PersonSpec) => (spec.gender === 'man' ? 'he' : spec.gender === 'woman' ? 'she' : 'they')
  const theyre = (spec: PersonSpec) => (spec.gender === 'nonbinary' ? 'they\'re' : `${they(spec)}'s`)

  // The one best friend you make on day one sells you out.
  driver.traits = ['treacherous', 'gossip']
  driver.social = 'open'
  driver.attitude = 1

  crook.offer = {
    kind: 'criminal',
    summary: 'Collect a parcel at Gate Nine',
    pitch: '"Tell you what, you seem all right. A friend of mine has a little welcome gift for you. Meet me at Gate Nine after dark, pick up one parcel, carry it two streets. Two hundred dollars, cash. Easy money."',
    place: 'loc_gate_nine', when: 'night', skill: 'stealth', difficulty: 'moderate', reward: 200,
    successText: `The parcel changes hands in the shadow of the containers. ${first(crook)} counts out the money with a grin. "Knew you were all right."`,
    failureText: 'A torch beam swings across the containers and lands on you. Somebody shouts. Somebody else is already running at you.',
    dangerous: true,
  }
  developer.offer = {
    kind: 'shady',
    summary: 'Find who is asking about the fires',
    pitch: '"You\'re new, so nobody notices you. Someone has been asking questions about last winter\'s fires. Find out who, and there\'s five hundred in it for you."',
    place: 'loc_stair_market', when: 'day', skill: 'streetwise', difficulty: 'hard', reward: 500,
    successText: 'A few careful questions and a name comes back to you. Whether you hand it over is another matter, but the money is real.',
    failureText: 'You ask one question too many. Doors close, and people remember your face.',
    dangerous: false,
  }
  cafe.hiring = { title: `Help at ${first(cafe)}'s stall`, place: cafe.home, days: [0, 1, 2, 3, 4], slot: 'morning', pay: 45, skill: 'endurance' }
  barkeep.hiring = { title: 'Bar shifts at the Stopped Clock', place: 'loc_stopped_clock', days: [3, 4, 5], slot: 'evening', pay: 60, skill: 'empathy' }
  barkeep.home = 'loc_stopped_clock'

  crook.gossip = [{ about: 'driver', reveals: 'gossip', line: `"${first(driver)}? Talks to everyone. And I mean everyone. Watch what you tell ${they(driver) === 'they' ? 'them' : they(driver) === 'he' ? 'him' : 'her'}."` }]
  sergeant.gossip = [{ about: 'crook', line: `"I saw you talking to ${first(crook)}. Be careful. In and out of jail since sixteen. Out right now. That might change soon."` }]
  barkeep.gossip = [
    { about: 'crook', line: `"${first(crook)}'s charming, I'll give you that. So was the last new face that got taken under that wing. Doing four years now."` },
    { about: 'heir', line: `"Sweet kid, ${first(heir)}. Losing a fortune at cards, and it isn't theirs to lose."` },
  ]
  drifter.gossip = [
    { about: 'developer', line: `"That one in the fancy coat? Owns half the streets that burned last winter. Funny, that."` },
    { about: 'crook', line: `"${first(crook)} runs errands for the Tallymen. Everybody knows. Nobody says."` },
  ]
  cafe.gossip = [{ about: 'barkeep', line: `"${first(barkeep)} is good people. Mostly. Don't go in the back room, is all."` }]
  heir.gossip = [{ about: 'muscle', reveals: 'violent', line: `"Stay away from ${first(muscle)}. I owe the people ${they(muscle)} works for. You don't want to."` }]
  teacher.gossip = [
    { about: 'councillor', line: `"${first(councillor)} would sell this street twice if ${they(councillor)} could. Ask where the rezoning money went."` },
    { about: 'driver', reveals: 'treacherous', line: `"${first(driver)} was very friendly to the last newcomer too. They left town owing everyone money, and ${first(driver)} bought a new car."` },
  ]
  nurse.gossip = [{ about: 'student', reveals: 'lazy', line: `"${first(student)}? Lovely, all heart, never finishes anything. Don't lend ${first(student)} money."` }]
  councillor.gossip = [{ about: 'organizer', line: `"${first(organizer)} means well. Meaning well doesn't fix drains."` }]
  organizer.gossip = [{ about: 'councillor', line: `"${first(councillor)} has been councillor for twelve years. Look around. ${theyre(councillor)[0].toUpperCase()}${theyre(councillor).slice(1)} the reason Ropewalk looks like this."` }]
  student.gossip = [{ about: 'nurse', line: `"${first(nurse)} stitched me up once for free. Saint ${first(nurse)}, I call them."` }]

  // Someone is always around when the tram drops you off.
  const everyone = [crook, muscle, cafe, barkeep, sergeant, councillor, organizer, developer, heir, drifter, nurse, student, driver, teacher]
  for (const local of [driver, drifter, nurse]) {
    if (everyone.filter((entry) => entry.home === ARRIVAL_PLACE && entry.schedule !== 'night').length >= 2) break
    local.home = ARRIVAL_PLACE
  }

  const reasonText = reason?.trim() || pickFrom(rng, REASONS)
  return {
    background: 'Saint Corvin\'s old dock district, Ropewalk, is changing: warehouses burned last winter and glass towers are going up where they stood. The Tallymen run the streets at night, the police mostly let them, and everybody is waiting to see who ends up owning what.',
    arrival: `The tram drops you on Tallow Street in the late afternoon rain. ${reasonText} You don't know a soul here, and nobody looks twice at you. Yet.`,
    reason: reasonText,
    start: ARRIVAL_PLACE,
    people: everyone,
  }
}

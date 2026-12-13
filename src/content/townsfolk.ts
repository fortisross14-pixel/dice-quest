// The rest of the city: everyday people who live and work in each district, so
// streets, shops and offices are not empty. The town's story is carried by the
// cast (content/town.ts or Claude's); these people have jobs, homes, habits and
// opinions, and the storylines can draw on them. About 130 people in all, in
// the range of the owner's other game, The Pale Lamps.

import type { PersonSpec } from '../engine/cast'
import { nextFloat } from '../engine/rng'
import type { Gender, Orientation, RngState, SocialStyle, Trait } from '../engine/types'

export type HomeClass = 'rich' | 'middle' | 'working' | 'poor'

interface Job {
  /** What they do: words matched against the buildings' jobs (content/city.ts). */
  role: string
  cls: HomeClass
  standing: PersonSpec['standing']
  /** Words for how they dress (stage3d/people.ts reads them). */
  wear: string[]
  ages: [number, number]
  trained: PersonSpec['trained']
  schedule?: PersonSpec['schedule']
}

const JOBS: Record<string, Job> = {
  shopkeeper: { role: 'shopkeeper', cls: 'working', standing: 'worker', wear: ['in a shop coat', 'with a pencil behind the ear'], ages: [25, 66], trained: ['perception', 'streetwise'] },
  doorman: { role: 'doorman', cls: 'working', standing: 'worker', wear: ['in a black bomber jacket', 'with huge shoulders in a black jacket'], ages: [24, 50], trained: ['intimidation', 'brawl', 'perception'], schedule: 'night' },
  stagehand: { role: 'stagehand at the theatre', cls: 'working', standing: 'worker', wear: ['in black clothes with gaffer tape on the belt'], ages: [20, 50], trained: ['mechanics'] },
  organiser: { role: 'community organiser', cls: 'working', standing: 'popular', wear: ['with a clipboard and a lanyard'], ages: [24, 60], trained: ['persuasion', 'empathy'] },
  student: { role: 'student', cls: 'working', standing: 'worker', wear: ['in a hoodie with a backpack', 'with headphones round their neck', 'in a hoodie and paint-flecked jeans'], ages: [18, 24], trained: ['investigation'], schedule: 'any' },
  lecturer: { role: 'lecturer', cls: 'middle', standing: 'worker', wear: ['in a corduroy jacket and glasses', 'with reading glasses on a cord'], ages: [35, 64], trained: ['investigation', 'composure'] },
  librarian: { role: 'librarian', cls: 'middle', standing: 'worker', wear: ['in a cardigan and glasses'], ages: [30, 62], trained: ['investigation', 'perception'] },
  bookseller: { role: 'bookseller', cls: 'working', standing: 'worker', wear: ['in a knitted jumper', 'with ink on their fingers'], ages: [25, 60], trained: ['empathy'] },
  barman: { role: 'barman at the pub', cls: 'working', standing: 'worker', wear: ['with a bar towel over the shoulder'], ages: [21, 45], trained: ['streetwise', 'empathy'], schedule: 'night' },
  clerk: { role: 'office clerk', cls: 'middle', standing: 'worker', wear: ['in a grey suit', 'with a lanyard and a coffee'], ages: [23, 55], trained: ['tech'] },
  accountant: { role: 'accountant', cls: 'middle', standing: 'worker', wear: ['in a navy suit', 'with reading glasses'], ages: [28, 60], trained: ['tech', 'investigation'] },
  officer: { role: 'police officer', cls: 'middle', standing: 'official', wear: ['in a police uniform'], ages: [24, 50], trained: ['athletics', 'perception', 'intimidation'] },
  usher: { role: 'cinema usher', cls: 'working', standing: 'worker', wear: ['in a red waistcoat', 'with a torch on their belt'], ages: [18, 30], trained: ['perception'], schedule: 'night' },
  sales: { role: 'sales assistant at the department store', cls: 'working', standing: 'worker', wear: ['with a name badge', 'in a smart black shirt'], ages: [19, 50], trained: ['persuasion'] },
  banker: { role: 'banker', cls: 'rich', standing: 'rich', wear: ['in a tailored suit', 'in a camel coat'], ages: [35, 65], trained: ['persuasion', 'composure'] },
  surgeon: { role: 'surgeon', cls: 'rich', standing: 'rich', wear: ['in an expensive coat'], ages: [38, 66], trained: ['medicine', 'composure'] },
  lawyer: { role: 'lawyer', cls: 'rich', standing: 'rich', wear: ['in a navy suit with a briefcase', 'in a tailored suit'], ages: [32, 66], trained: ['persuasion', 'deception', 'investigation'] },
  retiredRich: { role: 'retired judge', cls: 'rich', standing: 'rich', wear: ['in a long coat with a silver-topped cane'], ages: [66, 85], trained: ['composure', 'perception'] },
  housekeeper: { role: 'housekeeper', cls: 'working', standing: 'worker', wear: ['in an apron'], ages: [35, 62], trained: ['perception'] },
  cook: { role: 'cook', cls: 'working', standing: 'worker', wear: ['in a cook\'s apron', 'with flour on their apron'], ages: [20, 58], trained: ['endurance'] },
  barista: { role: 'barista', cls: 'working', standing: 'worker', wear: ['in an apron with a coffee stain', 'with a nose ring and an apron'], ages: [19, 35], trained: ['empathy'] },
  furniture: { role: 'furniture salesman', cls: 'working', standing: 'worker', wear: ['in a cheap suit'], ages: [25, 58], trained: ['persuasion'] },
  cashier: { role: 'cashier at the supermarket', cls: 'working', standing: 'worker', wear: ['in a supermarket fleece'], ages: [18, 62], trained: ['perception'] },
  waitress: { role: 'waitress', cls: 'working', standing: 'worker', wear: ['in an apron with a notepad'], ages: [19, 45], trained: ['empathy'] },
  dancer: { role: 'dancer at the club', cls: 'working', standing: 'popular', wear: ['in a sequinned jacket', 'in sunglasses at night'], ages: [20, 34], trained: ['athletics', 'persuasion'], schedule: 'night' },
  mechanic: { role: 'mechanic', cls: 'working', standing: 'worker', wear: ['in oily overalls'], ages: [22, 60], trained: ['mechanics', 'driving'] },
  docker: { role: 'dock worker', cls: 'working', standing: 'worker', wear: ['in a hi-vis vest', 'in a beanie and a hi-vis vest'], ages: [22, 60], trained: ['athletics', 'endurance'] },
  trainer: { role: 'personal trainer at the gym', cls: 'working', standing: 'worker', wear: ['in a tracksuit', 'with huge shoulders in a tracksuit'], ages: [22, 45], trained: ['athletics', 'brawl', 'endurance'] },
  laundry: { role: 'laundrette attendant', cls: 'poor', standing: 'poor', wear: ['in a faded cardigan'], ages: [40, 70], trained: ['perception'] },
  jobless: { role: 'out of work', cls: 'poor', standing: 'poor', wear: ['in a worn tracksuit', 'in a thin jacket'], ages: [20, 55], trained: ['streetwise'], schedule: 'any' },
  retired: { role: 'retired', cls: 'middle', standing: 'worker', wear: ['in a flat cap', 'with a walking stick'], ages: [66, 88], trained: ['perception'], schedule: 'any' },
  nurse: { role: 'nurse', cls: 'middle', standing: 'worker', wear: ['in hospital scrubs'], ages: [23, 60], trained: ['medicine', 'empathy'] },
  pharmacist: { role: 'pharmacist', cls: 'middle', standing: 'worker', wear: ['in a white coat'], ages: [27, 62], trained: ['medicine'] },
  teacher: { role: 'schoolteacher', cls: 'middle', standing: 'worker', wear: ['with a satchel and reading glasses'], ages: [26, 60], trained: ['empathy', 'composure'] },
  receptionist: { role: 'motel receptionist', cls: 'poor', standing: 'poor', wear: ['in a crumpled shirt'], ages: [20, 60], trained: ['perception'], schedule: 'night' },
}

const FIRST: Record<Gender, string[]> = {
  man: ['Arlo', 'Bastian', 'Cal', 'Dev', 'Eamon', 'Femi', 'Gus', 'Hamid', 'Idris', 'Joss', 'Kasim', 'Leon', 'Milo', 'Nate', 'Omar', 'Pavel', 'Reuben', 'Sol', 'Tobias', 'Wes', 'Yusuf', 'Zeke'],
  woman: ['Alba', 'Bea', 'Cass', 'Dina', 'Elif', 'Fern', 'Gwen', 'Hana', 'Isla', 'Jade', 'Kira', 'Lola', 'Maya', 'Nell', 'Orla', 'Priya', 'Rhea', 'Sian', 'Tara', 'Uma', 'Vera', 'Zoe'],
  nonbinary: ['Alex', 'Billie', 'Charlie', 'Frankie', 'Jules', 'Max', 'Rowan', 'Sam'],
}
const LAST = ['Abbott', 'Bello', 'Carrick', 'Diaz', 'Esposito', 'Finch', 'Grady', 'Hughes', 'Iqbal', 'Jensen', 'Kerr', 'Lowe', 'Mbeki', 'Nash', 'Ortiz', 'Pike', 'Quinlan', 'Reyes', 'Sato', 'Thorne', 'Usman', 'Vance', 'Webb', 'Yates', 'Zielinski']
const PERSONALITY = [
  'Friendly once you get past the first minute.', 'Keeps to themselves and notices everything.', 'Talks too much when nervous, which is often.',
  'Dry sense of humour, hard to read.', 'Generous with time, stingy with secrets.', 'Always in a hurry, always five minutes late.',
  'Warm, nosy and impossible to embarrass.', 'Quiet, careful, kind to strangers.', 'Opinionated about everything, wrong about half of it.',
]
const WANTS = [
  'A pay rise, a holiday, a quiet life.', 'To get out of this city one day.', 'For the neighbours to turn the music down.',
  'Someone to share the rent with.', 'To finish what they started years ago.', 'To be left alone.', 'A bit more respect at work.',
]
const SECRETS = [
  'Owes money to someone they should not.', 'Is looking for a new job and has told nobody.', 'Writes poetry under another name.',
  'Has a crush on someone they see every day.', 'Lied about their age to get their job.', 'Nothing much. Really.', 'Took the blame for a friend once.',
]
const INTROS = [
  '"{first}. Nice to meet you."', '"{first} {last}." A polite nod, nothing more.', '"It\'s {first}. You\'re new around here, aren\'t you?"',
  '"{first}. Don\'t wear it out."', '"Call me {first}."', '"{first}. Can I help you with something?"',
]
const SOCIAL: SocialStyle[] = ['open', 'warm', 'charming', 'reserved', 'guarded', 'blunt']
const TRAIT_POOL: Trait[] = ['loyal', 'jealous', 'gossip', 'honest', 'greedy', 'romantic', 'generous', 'lazy']
const RESIDENCE: Record<HomeClass, string> = { rich: 'a big house by the park', middle: 'a house', working: 'a flat', poor: 'a cheap room' }

const pick = <T,>(rng: RngState, list: readonly T[]): T => list[Math.floor(nextFloat(rng) * list.length)]

function ageWord(age: number): string {
  return age < 25 ? 'young' : age < 45 ? '' : age < 65 ? 'middle-aged' : 'old'
}

/** How many people live in the city, cast included (more if the staff need it). */
export const TOWN_SIZE = 135

/** Who works in each kind of business: a job from the table above. */
const STAFF: Record<string, string[]> = {
  cafe: ['barista'], diner: ['cook', 'waitress'], grocer: ['shopkeeper'], supermarket: ['cashier'], store: ['sales'],
  pharmacy: ['pharmacist'], clinic: ['nurse'], office: ['clerk', 'accountant', 'lawyer'], police: ['officer'],
  gym: ['trainer'], bar: ['barman'], pub: ['barman'], club: ['doorman', 'dancer'], theatre: ['stagehand'], cinema: ['usher'],
  library: ['librarian'], college: ['lecturer'], bookshop: ['bookseller'], hall: ['organiser'], laundromat: ['laundry'],
  workshop: ['mechanic'], warehouse: ['docker'], furniture: ['furniture'], motel: ['receptionist'], tower: ['doorman'],
}

/** People with no workplace: who they are, by district. */
const RESIDENTS: Record<string, string[]> = {
  'The Narrows': ['student', 'student', 'student', 'retired'],
  'Meridian Hill': ['retired', 'jobless'],
  'Glasshouse': ['retiredRich', 'banker'],
  'Lantern Row': ['jobless', 'student'],
  'Ropewalk': ['jobless', 'retired', 'retired'],
  'Saltmarsh Flats': ['retired', 'teacher'],
}

export interface Workplace {
  id: string
  type: string
  district: string
  street: string
  /** The shifts to cover, each with its open days. */
  shifts: { from: number; to: number; days: number[] }[]
}

/**
 * The townsfolk of a built city: the staff every business needs for its hours,
 * shift by shift, then residents without a workplace (students, the retired,
 * the out of work) up to the town's size. Uses its own random stream.
 */
export function townsfolk(seed: number, cast: PersonSpec[], workplaces: Workplace[], streetsByDistrict: Record<string, string[]>, total = TOWN_SIZE): PersonSpec[] {
  const rng: RngState = { seed: (seed ^ 0x5eed) | 0 }
  const names = new Set(cast.map((person) => person.name.toLowerCase()))
  const keys = new Set(cast.map((person) => person.key))
  const out: PersonSpec[] = []
  const make = (jobId: string, district: string, hangout: string, work?: { id: string; shift: { from: number; to: number; days: number[] } }) => {
    const job = JOBS[jobId] ?? JOBS.jobless
    const gender: Gender = nextFloat(rng) < 0.06 ? 'nonbinary' : nextFloat(rng) < 0.5 ? 'man' : 'woman'
    let name = ''
    for (let attempt = 0; attempt < 30 && (!name || names.has(name.toLowerCase())); attempt++) name = `${pick(rng, FIRST[gender])} ${pick(rng, LAST)}`
    names.add(name.toLowerCase())
    const [first, last] = name.split(' ')
    const age = job.ages[0] + Math.floor(nextFloat(rng) * (job.ages[1] - job.ages[0] + 1))
    const noun = gender === 'woman' ? 'woman' : gender === 'man' ? 'man' : 'person'
    const look = `a ${[ageWord(age), noun].filter(Boolean).join(' ')} ${pick(rng, job.wear)}`.replace(/^a ([aeiou])/, 'an $1')
    const orientationRoll = nextFloat(rng)
    const orientation: Orientation = orientationRoll < 0.84 ? 'straight' : orientationRoll < 0.92 ? 'gay' : orientationRoll < 0.98 ? 'bi' : 'ace'
    let key = `folk_${first.toLowerCase()}`
    for (let n = 2; keys.has(key); n++) key = `folk_${first.toLowerCase()}_${n}`
    keys.add(key)
    out.push({
      key, name, look, role: job.role, standing: job.standing,
      personality: pick(rng, PERSONALITY), wants: pick(rng, WANTS), secret: pick(rng, SECRETS),
      home: hangout, schedule: job.schedule ?? 'day', attitude: 0,
      intro: pick(rng, INTROS).replace('{first}', first).replace('{last}', last),
      tier: 'minor', strengths: [], trained: job.trained, weapon: 'fists', faction: 'none', offer: null, gossip: [],
      gender, age, orientation, residence: `${RESIDENCE[job.cls]} in ${district}`, social: pick(rng, SOCIAL), traits: [pick(rng, TRAIT_POOL)], hiring: null,
      cls: job.cls, folk: true,
      ...(work ? { work: work.id, shift: work.shift } : {}),
    } as PersonSpec)
  }
  // Staff first: every business is covered whenever it is open.
  const staffed = new Map<string, number>()
  for (const place of workplaces) {
    const jobs = STAFF[place.type] ?? ['clerk']
    for (const shift of place.shifts) {
      // Mixed staff where a place has several jobs: a cook, then a waitress.
      const count = staffed.get(place.id) ?? 0
      staffed.set(place.id, count + 1)
      make(jobs[count % jobs.length], place.district, place.street, { id: place.id, shift })
    }
  }
  // Then the people with time on their hands.
  const districts = Object.keys(RESIDENTS)
  for (let index = 0; cast.length + out.length < total && index < total * 2; index++) {
    const district = districts[index % districts.length]
    const jobs = RESIDENTS[district]
    const streets = streetsByDistrict[district] ?? []
    make(jobs[Math.floor(index / districts.length) % jobs.length], district, streets[index % Math.max(1, streets.length)] ?? 'loc_tallow_street')
  }
  return out
}

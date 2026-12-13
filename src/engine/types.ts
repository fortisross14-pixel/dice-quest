import type { AttributeId, ConditionId, DifficultyId, KnackId, SkillId, TalentId } from './rules'
export type { SkillId } from './rules'

export type ActorId = string
export type LocationId = string

export interface Point {
  x: number
  y: number
}

export interface RngState {
  seed: number
}

export interface Item {
  id: string
  name: string
  description: string
  quantity: number
}

export interface Actor {
  id: ActorId
  name: string
  kind: 'player' | 'companion' | 'npc'
  role: string
  description: string
  wants: string
  level: number
  attributes: Record<AttributeId, number>
  trained: SkillId[]
  knack: KnackId | null
  talents: TalentId[]
  hp: number
  maxHp: number
  strain: number
  maxStrain: number
  conditions: ConditionId[]
  /** How this person feels about the party, from -2 (hostile) to +2 (loyal). */
  attitude: number
  /** null means "not on stage": left, elsewhere, unknown. */
  locationId: LocationId | null
  /** Their tile on the map of that location. */
  pos: Point | null
  met: boolean
  /** How the party sees them before learning their name, e.g. "a wiry man in a leather jacket". */
  look?: string
  /** False until the party learns this person's name. Missing means known (older saves, party members). */
  known?: boolean
  /** Hidden background, set when the town is generated. */
  persona?: Persona
  /** Their weapon in a fight. Missing means fists. */
  weapon?: WeaponId
  /** Walked out of the party once; will not join again. */
  flagsLeft?: boolean
  /** The faction they belong to, if any. */
  faction?: FactionId
  /** The player's gender (residents keep theirs in persona.profile). */
  gender?: Gender
  /** The player's experience, and choices owed from levelling up. */
  xp?: number
  /** The player's needs, 0 to 100 (engine/needs.ts). */
  needs?: import('./needs').Needs
  /** The player's temperament: how much company they need, and how they feel about books. */
  temperament?: import('./needs').Temperament
  /** Points towards each skill: 100 trained, 250 expert. */
  skillPoints?: Partial<Record<SkillId, number>>
  /** Skills past expert: +2 more on top of trained. */
  expert?: SkillId[]
  pendingTalents?: number
  pendingSkills?: number
}

export const FACTION_IDS = ['tallymen', 'bureau', 'halden', 'seventh'] as const
export type FactionId = (typeof FACTION_IDS)[number]

export interface FactionState {
  /** How the faction sees the party, -3 to +3. */
  standing: number
  /** How far its plan has got, 0 to 6. */
  clock: number
}

/** Police stopping the party in a district where heat is high. */
export interface Encounter {
  /** Police stopping you, or muggers on a night street. */
  kind: 'police' | 'mugging'
  /** The people holding you up (officers or muggers). */
  officers: ActorId[]
}

/** A fight with stakes: a bout for a purse, or trouble on a night job. */
export interface Bout {
  kind: 'pit' | 'bout' | 'job'
  /** Paid on a win. */
  prize: number
  /** People made for the fight, taken away after it. */
  opponents: ActorId[]
  label: string
}

export const GENDERS = ['man', 'woman', 'nonbinary'] as const
export type Gender = (typeof GENDERS)[number]
export const ORIENTATIONS = ['straight', 'gay', 'bi', 'ace'] as const
export type Orientation = (typeof ORIENTATIONS)[number]
export const SOCIAL_STYLES = ['open', 'warm', 'charming', 'reserved', 'guarded', 'blunt'] as const
export type SocialStyle = (typeof SOCIAL_STYLES)[number]
/** Hidden character traits: found out over time, by what people do and what others say. */
export const TRAITS = ['treacherous', 'loyal', 'jealous', 'gossip', 'honest', 'greedy', 'romantic', 'violent', 'generous', 'lazy'] as const
export type Trait = (typeof TRAITS)[number]

/** Who someone is. The party learns it piece by piece (see KnownProfile). */
export interface Profile {
  gender: Gender
  age: number
  orientation: Orientation
  /** What they do for a living. */
  job: string
  /** Where they live, in words: "a flat above the noodle counter". */
  residence: string
  social: SocialStyle
  traits: Trait[]
}

/** What the party has found out about someone's profile. */
export interface KnownProfile {
  job: boolean
  residence: boolean
  orientation: boolean
  social: boolean
  traits: Trait[]
}

/** How someone feels about the player, 0 to 100 each. */
export interface Relations {
  personal: number
  business: number
  romantic: number
}

/** A line in the record of dealings with someone. */
export interface HistoryNote {
  day: number
  text: string
}

/** Something another person said about someone. */
export interface Hearsay {
  day: number
  from: ActorId
  text: string
}

/** A steady job someone can give. */
export interface JobOpening {
  title: string
  placeId: LocationId
  /** Weekday numbers, 0 = Monday. */
  days: number[]
  slot: 'morning' | 'afternoon' | 'evening' | 'night'
  pay: number
  skill: SkillId
  /** The employer has mentioned it to the party. */
  offered?: boolean
}

export const STANDINGS = ['rich', 'heir', 'poor', 'worker', 'popular', 'official', 'criminal', 'drifter'] as const
export type Standing = (typeof STANDINGS)[number]

export const WEAPON_IDS = ['fists', 'knife', 'bat', 'pistol', 'shotgun'] as const
export type WeaponId = (typeof WEAPON_IDS)[number]

/** What the town's generator decided about a person. The party learns it bit by bit. */
export interface Persona {
  standing: Standing
  personality: string
  /** What they hide. Revealed by gossip or by finding out. */
  secret: string
  secretKnown: boolean
  /** Where they usually are, and when: their hangout in free time. */
  home: LocationId
  schedule: 'day' | 'night' | 'any'
  /** One of the townsfolk (content/townsfolk.ts), not the story's cast: free time follows the city's rhythm. */
  folk?: boolean
  /** Money and class, for where they live. */
  cls?: 'rich' | 'middle' | 'working' | 'poor'
  /** The building they live in. */
  homeId?: LocationId
  /** The building they work in; null for no job (retired, a student, out of work). */
  workId?: LocationId | null
  /** Their shift there: weekdays (0 = Monday) and hours, which can run past midnight. */
  shift?: { days: number[]; from: number; to: number }
  /** What they say when asked their name. */
  intro: string
  /** What they would tell the party about other people the party has talked to. */
  gossip: { about: ActorId; line: string; told: boolean; reveals?: Trait }[]
  /** How many times the party has talked to them. */
  talks: number
  /** As a companion: 0 to 100, how they feel about the way the party behaves. */
  approval?: number
  profile?: Profile
  known?: KnownProfile
  rel?: Relations
  history?: HistoryNote[]
  hearsay?: Hearsay[]
  /** Dating the player. */
  partner?: boolean
  /** A steady job they can give the player. */
  hiring?: JobOpening
}

/** A job someone offers: a gig, a favour or honest work. */
export interface Offer {
  id: string
  giverId: ActorId
  kind: 'legal' | 'shady' | 'criminal'
  /** A few words: "Move a package across town". */
  summary: string
  /** What the giver says to offer it. */
  pitch: string
  placeId: LocationId
  when: 'day' | 'night'
  skill: SkillId
  difficulty: DifficultyId
  reward: number
  successText: string
  failureText: string
  /** If it goes wrong, it turns into a fight. */
  dangerous: boolean
  status: 'hidden' | 'offered' | 'accepted' | 'declined' | 'done' | 'failed' | 'missed'
  /** The slot it is set for, decided when it is offered. */
  day?: number
  slot?: 'morning' | 'afternoon' | 'evening' | 'night'
  /** The day it was accepted: it must be done by the end of the next night. */
  acceptedDay?: number
}

/** The background written for this game. */
export interface Town {
  /** What has been going on lately, a few sentences. */
  background: string
  /** The opening narration. */
  arrival: string
  /** Why the character came. */
  reason: string
}

/** Something in the agenda: a job, a shift, an event, a date, or the player's own note. */
export interface Commitment {
  id: string
  day: number
  slot: 'morning' | 'afternoon' | 'evening' | 'night'
  title: string
  placeId?: LocationId
  kind: 'gig' | 'shift' | 'event' | 'date' | 'plan' | 'note'
  refId?: string
  status: 'planned' | 'done' | 'missed' | 'cancelled'
}

/** A steady job the player holds. */
export interface Employment {
  id: string
  employerId: ActorId
  title: string
  placeId: LocationId
  days: number[]
  slot: 'morning' | 'afternoon' | 'evening' | 'night'
  pay: number
  skill: SkillId
  rank: number
  /** Days worked and days missed, for the weekly review. */
  worked: number[]
  missed: number[]
  hiredDay: number
  /** Minutes since day 1 when hired: shifts that began before this do not count. */
  hiredAt: number
}

export interface CombatState {
  round: number
  /** Everyone in the fight, in initiative order. */
  order: ActorId[]
  /** Index into order of whoever is acting. */
  turn: number
  /** Tiles moved and whether the action is used, for whoever is acting. */
  moved: number
  acted: boolean
  /** People on the other side. */
  enemies: ActorId[]
  /** Hunkered down until their next turn: +2 Defense. */
  hunkered: ActorId[]
  /** Enemies that have already tested their nerve. */
  shaken: ActorId[]
}

export interface SceneObject {
  id: string
  name: string
  description: string
  /** Its tile on the map. */
  pos: Point | null
}

export interface LocationMap {
  /** The tile layout, one string per row. See engine/prefabs.ts for the legend. */
  rows: string[]
  /** The door tile of each way out. */
  exits: Record<LocationId, Point>
}

export interface Location {
  id: LocationId
  name: string
  district: string
  kind: string
  description: string
  exits: LocationId[]
  objects: SceneObject[]
  visited: boolean
  generated: boolean
  /** A district's main public place: reachable from anywhere on the city map. */
  hub: boolean
  map: LocationMap
  /** A building: what it is (content/city.ts) and the street its door opens onto. */
  building?: { type: string; street: LocationId }
  /** A street of the grid: where it is, and which building is behind each lettered door. */
  grid?: { col: number; row: number }
  /** Found out about without going there (someone's home or work): on the city map. */
  known?: boolean
  /** A home to let: its weekly rent. */
  rental?: { weekly: number }
  /** An upper floor: the place it is above. */
  floorOf?: LocationId
}

export interface Quest {
  id: string
  title: string
  status: 'active' | 'done' | 'failed'
  notes: string[]
}

export interface Fact {
  id: string
  subject: string
  text: string
  day: number
}

export interface JournalEntry {
  day: number
  text: string
}

export type ChipTone = 'good' | 'bad' | 'neutral'
export interface Chip {
  tone: ChipTone
  text: string
}

export interface CheckSpec {
  actorId: ActorId
  skill: SkillId | 'knack'
  difficulty: DifficultyId
  /** A target number that is not on the ladder, such as a Defense. Overrides difficulty. */
  target?: { number: number; label: string }
  advantage: 'none' | 'advantage' | 'disadvantage'
  targetId: ActorId | null
  helperId: ActorId | null
  reason: string
}

export interface CheckPart {
  label: string
  value: number
}

export interface CheckPreview {
  spec: CheckSpec
  actorName: string
  skillName: string
  difficultyName: string
  target: number
  parts: CheckPart[]
  bonus: number
}

export type CheckGrade = 'critical_success' | 'success' | 'failure' | 'critical_failure'

export interface CheckResult extends CheckPreview {
  dice: number[]
  die: number
  total: number
  grade: CheckGrade
  success: boolean
}

export type LogBlock =
  | { id: number; kind: 'player'; text: string }
  | { id: number; kind: 'narration'; text: string }
  | { id: number; kind: 'roll'; result: CheckResult }
  | { id: number; kind: 'chips'; chips: Chip[] }
  | { id: number; kind: 'system'; text: string }
  /** How the game understood a typed line, shown before anything happens. */
  | { id: number; kind: 'intent'; text: string }
  /** A person's spoken reply. */
  | { id: number; kind: 'speech'; speaker: string; text: string; speakerId?: string }
  /** What the turn changed, worked out at its end (play/effects.ts). */
  | { id: number; kind: 'effects'; effects: EffectItem[] }

/** One change shown after a turn: an icon name (ui/icons.tsx), a tone and a short text. */
export interface EffectItem {
  icon: 'coin' | 'bag' | 'heart' | 'person' | 'flame' | 'star' | 'food' | 'bolt' | 'chat' | 'spark'
  tone: ChipTone
  text: string
  /** The person it is about: their name opens their page. */
  actorId?: string
}

/** A suggested action the player can click: already interpreted, so it costs no AI request. */
export interface Choice {
  label: string
  intent: import('./intent').Intent
}

/** Something arranged with one person, at a set place and time (play/plans.ts). */
export interface Plan {
  id: string
  personId: ActorId
  kind: import('../content/plans').PlanKind
  /** A date, not just time together. */
  romantic: boolean
  day: number
  slot: 'morning' | 'afternoon' | 'evening' | 'night'
  /** The time to meet, in minutes after midnight. They turn up an hour before. */
  minute?: number
  placeId: LocationId
  /** planned, then met (they are with you), then done; or missed. */
  status: 'planned' | 'met' | 'done' | 'missed' | 'cancelled'
}

export interface Proposal {
  personId: ActorId
  kind: import('../content/plans').PlanKind
  romantic: boolean
  options: { day: number; slot: 'morning' | 'afternoon' | 'evening' | 'night'; placeId: LocationId }[]
}

export interface GameState {
  version: number
  campaignId: string
  rng: RngState
  clock: { day: number; minute: number }
  playerId: ActorId
  party: { memberIds: ActorId[]; money: number; inventory: Item[]; lastLongRestDay: number }
  actors: Record<ActorId, Actor>
  locations: Record<LocationId, Location>
  districts: string[]
  currentLocationId: LocationId
  quests: Record<string, Quest>
  facts: Fact[]
  journal: JournalEntry[]
  hook: string
  log: LogBlock[]
  nextLogId: number
  choices: Choice[]
  /** Story progress markers set by authored beats. */
  flags: Record<string, number>
  /** This game's background. Null in games from before towns were generated. */
  town: Town | null
  offers: Record<string, Offer>
  combat: CombatState | null
  /** Police and gang attention per district, 0 to 10. */
  heat: Record<string, number>
  factions: Record<FactionId, FactionState>
  encounter: Encounter | null
  agenda: Commitment[]
  jobs: Record<string, Employment>
  storylines: Record<string, Storyline>
  /** Homes the player rents: weekly rent, paid up to this day. */
  rentals?: Record<LocationId, { weekly: number; paidUntil: number }>
  /** Homes the player owns: lived in, or let out for weekly income. */
  owned?: Record<LocationId, { price: number; letOut: boolean; nextIncome: number }>
  /** A fight with stakes in progress. */
  bout?: Bout | null
  /** Things arranged with people: a workout, a dinner, a film. */
  plans?: Record<string, Plan>
  /** Times and places someone has just offered for a plan, waiting for the player to pick one. */
  proposal?: Proposal | null
}

/** Something happening in town: a wedding, an election, a crime, a deal. */
export interface Storyline {
  id: string
  kind: 'wedding' | 'election' | 'crime' | 'business' | 'feud' | 'missing' | 'eviction' | 'festival'
  title: string
  /** What the party knows, once it has heard. */
  summary: string
  /** Who plays which part: bride, candidate, culprit… */
  roles: Record<string, ActorId>
  /** When it comes to a head. */
  day: number
  slot: 'morning' | 'afternoon' | 'evening' | 'night'
  placeId: LocationId
  /** The party has heard about it. */
  known: boolean
  /** People who can tell the party about it. */
  knownBy: ActorId[]
  /** Free-form progress: votes, clues, invitations, money in. */
  progress: Record<string, number>
  status: 'active' | 'over'
  outcome?: string
  /** The party's own notes on it, shown in the journal. */
  notes: HistoryNote[]
  /** Which of the town's possible storylines this is. */
  template?: string
  /** Its words, filled in with names when it began. */
  text?: { inside: string; outside: string; good: string; bad: string; attend?: string }
  /** For a vote on an issue: what each side stands for. */
  sides?: [string, string]
  /** For a search: what is lost, when it is not a person. */
  thing?: string
  /** For a bet or a venture: the chance it pays off. */
  odds?: number
}

export const SAVE_VERSION = 6

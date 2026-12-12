import type { AttributeId, ConditionId, DifficultyId, KnackId, SkillId, TalentId } from './rules'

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
  /** The player's experience, and choices owed from levelling up. */
  xp?: number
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
  kind: 'police'
  officers: ActorId[]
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
  /** Where they usually are, and when. */
  home: LocationId
  schedule: 'day' | 'night' | 'any'
  /** What they say when asked their name. */
  intro: string
  /** What they would tell the party about other people the party has talked to. */
  gossip: { about: ActorId; line: string; told: boolean }[]
  /** How many times the party has talked to them. */
  talks: number
  /** As a companion: 0 to 100, how they feel about the way the party behaves. */
  approval?: number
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
  | { id: number; kind: 'speech'; speaker: string; text: string }

/** A suggested action the player can click: already interpreted, so it costs no AI request. */
export interface Choice {
  label: string
  intent: import('./intent').Intent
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
}

export const SAVE_VERSION = 5

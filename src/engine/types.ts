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

/** One message of the live game-master conversation, in the Claude Messages API shape. */
export interface ChapterMessage {
  role: 'user' | 'assistant'
  content: unknown
}

export interface PendingToolResult {
  tool_use_id: string
  content: string
  is_error: boolean
}

export interface ChapterState {
  number: number
  /** Frozen at chapter start so the cached prompt prefix stays byte-identical. */
  campaignBlock: string
  messages: ChapterMessage[]
  /** Results owed to the game master for tool calls in its last reply. */
  pendingToolResults: PendingToolResult[]
  /** Size of the last request, used to decide when to close the chapter. */
  lastInputTokens: number
}

export interface SpendLedger {
  inputTokens: number
  cacheWriteTokens: number
  cacheReadTokens: number
  outputTokens: number
  usd: number
  turns: number
}

export interface GameState {
  version: number
  campaignId: string
  demo: boolean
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
  choices: string[]
  chapter: ChapterState
  spend: SpendLedger
}

export const SAVE_VERSION = 2

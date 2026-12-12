// The rulebook: fixed numbers and tables. Nothing here depends on game state.

export const ATTRIBUTES = ['brawn', 'reflex', 'grit', 'wits', 'insight', 'charm'] as const
export type AttributeId = (typeof ATTRIBUTES)[number]

export const ATTRIBUTE_NAMES: Record<AttributeId, string> = {
  brawn: 'Brawn',
  reflex: 'Reflex',
  grit: 'Grit',
  wits: 'Wits',
  insight: 'Insight',
  charm: 'Charm',
}

export const SKILL_IDS = [
  'athletics', 'brawl',
  'firearms', 'stealth', 'sleight_of_hand', 'driving',
  'endurance', 'composure',
  'tech', 'investigation', 'medicine', 'mechanics',
  'perception', 'empathy', 'streetwise',
  'persuasion', 'deception', 'intimidation',
] as const
export type SkillId = (typeof SKILL_IDS)[number]

export const SKILLS: Record<SkillId, { name: string; attribute: AttributeId }> = {
  athletics: { name: 'Athletics', attribute: 'brawn' },
  brawl: { name: 'Brawl', attribute: 'brawn' },
  firearms: { name: 'Firearms', attribute: 'reflex' },
  stealth: { name: 'Stealth', attribute: 'reflex' },
  sleight_of_hand: { name: 'Sleight of Hand', attribute: 'reflex' },
  driving: { name: 'Driving', attribute: 'reflex' },
  endurance: { name: 'Endurance', attribute: 'grit' },
  composure: { name: 'Composure', attribute: 'grit' },
  tech: { name: 'Tech', attribute: 'wits' },
  investigation: { name: 'Investigation', attribute: 'wits' },
  medicine: { name: 'Medicine', attribute: 'wits' },
  mechanics: { name: 'Mechanics', attribute: 'wits' },
  perception: { name: 'Perception', attribute: 'insight' },
  empathy: { name: 'Empathy', attribute: 'insight' },
  streetwise: { name: 'Streetwise', attribute: 'insight' },
  persuasion: { name: 'Persuasion', attribute: 'charm' },
  deception: { name: 'Deception', attribute: 'charm' },
  intimidation: { name: 'Intimidation', attribute: 'charm' },
}

/** Skills where the other person's attitude towards the party shifts the roll. */
export const ATTITUDE_SKILLS: SkillId[] = ['persuasion', 'deception']

export const DIFFICULTY_IDS = ['trivial', 'easy', 'moderate', 'hard', 'very_hard', 'extreme'] as const
export type DifficultyId = (typeof DIFFICULTY_IDS)[number]

export const DIFFICULTY: Record<DifficultyId, { name: string; target: number }> = {
  trivial: { name: 'Trivial', target: 5 },
  easy: { name: 'Easy', target: 8 },
  moderate: { name: 'Moderate', target: 12 },
  hard: { name: 'Hard', target: 15 },
  very_hard: { name: 'Very hard', target: 18 },
  extreme: { name: 'Extreme', target: 22 },
}

export const KNACK_IDS = ['static', 'hush', 'push', 'read', 'mend', 'lure', 'shade', 'kindle'] as const
export type KnackId = (typeof KNACK_IDS)[number]

export const KNACKS: Record<KnackId, { name: string; theme: string; attribute: AttributeId }> = {
  static: { name: 'Static', theme: 'Electricity and devices: jam, overload, shock.', attribute: 'wits' },
  hush: { name: 'Hush', theme: 'Silence, sleep, going unnoticed.', attribute: 'reflex' },
  push: { name: 'Push', theme: 'Kinetic force: shove, shield, throw.', attribute: 'brawn' },
  read: { name: 'Read', theme: 'Sense emotion, pull a surface memory.', attribute: 'insight' },
  mend: { name: 'Mend', theme: 'Knit flesh and objects, at a price.', attribute: 'grit' },
  lure: { name: 'Lure', theme: 'Compel attention, plant a suggestion.', attribute: 'charm' },
  shade: { name: 'Shade', theme: 'Darkness and illusion.', attribute: 'wits' },
  kindle: { name: 'Kindle', theme: 'Heat and fire.', attribute: 'grit' },
}

export interface Talent {
  name: string
  summary: string
  skillBonus?: Partial<Record<SkillId, number>>
  maxHp?: number
  maxStrain?: number
}

export const TALENT_IDS = [
  'tough', 'deep_reserves', 'silver_tongue', 'sharp_eyes', 'steady_hands',
  'street_smart', 'iron_nerve', 'field_medic', 'gearhead', 'athlete',
] as const
export type TalentId = (typeof TALENT_IDS)[number]

export const TALENTS: Record<TalentId, Talent> = {
  tough: { name: 'Tough', summary: '+4 health.', maxHp: 4 },
  deep_reserves: { name: 'Deep Reserves', summary: '+2 strain.', maxStrain: 2 },
  silver_tongue: { name: 'Silver Tongue', summary: '+1 Persuasion and Deception.', skillBonus: { persuasion: 1, deception: 1 } },
  sharp_eyes: { name: 'Sharp Eyes', summary: '+1 Perception and Investigation.', skillBonus: { perception: 1, investigation: 1 } },
  steady_hands: { name: 'Steady Hands', summary: '+1 Firearms and Sleight of Hand.', skillBonus: { firearms: 1, sleight_of_hand: 1 } },
  street_smart: { name: 'Street Smart', summary: '+1 Streetwise and Stealth.', skillBonus: { streetwise: 1, stealth: 1 } },
  iron_nerve: { name: 'Iron Nerve', summary: '+1 Composure and Intimidation.', skillBonus: { composure: 1, intimidation: 1 } },
  field_medic: { name: 'Field Medic', summary: '+1 Medicine and Endurance.', skillBonus: { medicine: 1, endurance: 1 } },
  gearhead: { name: 'Gearhead', summary: '+1 Tech and Mechanics.', skillBonus: { tech: 1, mechanics: 1 } },
  athlete: { name: 'Athlete', summary: '+1 Athletics and Brawl.', skillBonus: { athletics: 1, brawl: 1 } },
}

export const CONDITION_IDS = ['prone', 'stunned', 'bleeding', 'frightened', 'blinded', 'grappled', 'burning', 'frayed', 'downed'] as const
export type ConditionId = (typeof CONDITION_IDS)[number]

/** Creation: these six values are assigned to the six attributes in any order. */
export const STANDARD_ARRAY = [3, 2, 1, 1, 0, -1] as const

export const CREATION = {
  trainedWithKnack: 5,
  trainedWithoutKnack: 6,
  talentsWithKnack: 1,
  talentsWithoutKnack: 3,
  maxGear: 5,
  startingMoney: 120,
}

export const MAX_LEVEL = 6

export function proficiencyBonus(level: number): number {
  if (level >= 5) return 4
  if (level >= 3) return 3
  return 2
}

export function baseMaxHp(grit: number, level: number): number {
  return 10 + 2 * grit + (level - 1) * (5 + grit)
}

export function baseMaxStrain(level: number): number {
  return 3 + level
}

export const ATTITUDE_LABELS: Record<number, string> = {
  [-2]: 'hostile',
  [-1]: 'wary',
  0: 'neutral',
  1: 'friendly',
  2: 'loyal',
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

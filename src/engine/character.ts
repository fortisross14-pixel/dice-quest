import {
  ATTRIBUTES, CREATION, KNACK_IDS, SKILLS, SKILL_IDS, STANDARD_ARRAY, TALENTS, TALENT_IDS,
  baseMaxHp, baseMaxStrain,
  type AttributeId, type KnackId, type SkillId, type TalentId,
} from './rules'
import { GENDERS, type Actor, type Gender } from './types'

/** What the player edits during creation. Turned into an Actor when the game starts. */
export interface CharacterSheet {
  name: string
  gender?: Gender
  concept: string
  description: string
  attributes: Record<AttributeId, number>
  trained: SkillId[]
  knack: KnackId | null
  talents: TalentId[]
  gear: string[]
  hook: string
  /** How much company they need, and how they feel about books. Chosen at creation. */
  temperament?: import('./needs').Temperament
}

export function sheetLimits(knack: KnackId | null): { trained: number; talents: number } {
  return knack
    ? { trained: CREATION.trainedWithKnack, talents: CREATION.talentsWithKnack }
    : { trained: CREATION.trainedWithoutKnack, talents: CREATION.talentsWithoutKnack }
}

export function blankSheet(): CharacterSheet {
  return {
    name: '',
    concept: '',
    description: '',
    attributes: { brawn: 1, reflex: 1, grit: 0, wits: 2, insight: 3, charm: -1 },
    trained: [],
    knack: null,
    talents: [],
    gear: [],
    hook: '',
  }
}

/** Problems that stop a sheet from being used. Empty means it is legal. */
export function validateSheet(sheet: CharacterSheet): string[] {
  const problems: string[] = []
  if (!sheet.name.trim()) problems.push('Give your character a name.')
  const values = ATTRIBUTES.map((id) => sheet.attributes[id]).sort((a, b) => b - a)
  if (values.join() !== [...STANDARD_ARRAY].join()) {
    problems.push('Attributes must use each of +3, +2, +1, +1, 0 and −1 once.')
  }
  const limits = sheetLimits(sheet.knack)
  if (new Set(sheet.trained).size !== limits.trained) {
    problems.push(`Pick exactly ${limits.trained} trained skills (${sheet.trained.length} picked).`)
  }
  if (new Set(sheet.talents).size !== limits.talents) {
    problems.push(`Pick exactly ${limits.talents} talent${limits.talents === 1 ? '' : 's'} (${sheet.talents.length} picked).`)
  }
  if (!sheet.knack && sheet.talents.includes('deep_reserves')) {
    problems.push('Deep Reserves needs a knack.')
  }
  if (sheet.gear.length > CREATION.maxGear) problems.push(`Carry at most ${CREATION.maxGear} things.`)
  return problems
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/**
 * Turns a loosely shaped proposal (from the game master) into a legal sheet.
 * The proposal decides the ordering and the picks; the rules decide the totals.
 */
export function repairSheet(raw: Record<string, unknown>): CharacterSheet {
  // Attributes: keep the proposed ranking, hand out the standard values in that order.
  const rawAttributes = (raw.attributes ?? {}) as Record<string, unknown>
  const ranked = [...ATTRIBUTES].sort((a, b) => {
    const diff = (Number(rawAttributes[b]) || 0) - (Number(rawAttributes[a]) || 0)
    return diff !== 0 ? diff : ATTRIBUTES.indexOf(a) - ATTRIBUTES.indexOf(b)
  })
  const attributes = {} as Record<AttributeId, number>
  ranked.forEach((id, index) => (attributes[id] = STANDARD_ARRAY[index]))

  const knack = KNACK_IDS.includes(raw.knack as KnackId) ? (raw.knack as KnackId) : null
  const limits = sheetLimits(knack)

  const trained: SkillId[] = []
  for (const id of Array.isArray(raw.trained) ? raw.trained : []) {
    if (SKILL_IDS.includes(id) && !trained.includes(id) && trained.length < limits.trained) trained.push(id)
  }
  // Too few: fill from the skills of the strongest attributes.
  for (const attribute of ranked) {
    for (const id of SKILL_IDS) {
      if (trained.length >= limits.trained) break
      if (SKILLS[id].attribute === attribute && !trained.includes(id)) trained.push(id)
    }
  }

  const talents: TalentId[] = []
  const allowed = (id: TalentId) => !talents.includes(id) && (knack !== null || id !== 'deep_reserves')
  for (const id of Array.isArray(raw.talents) ? raw.talents : []) {
    if (TALENT_IDS.includes(id) && allowed(id) && talents.length < limits.talents) talents.push(id)
  }
  for (const id of TALENT_IDS) {
    if (talents.length >= limits.talents) break
    const helpsTrained = Object.keys(TALENTS[id].skillBonus ?? {}).some((skill) => trained.includes(skill as SkillId))
    if (helpsTrained && allowed(id)) talents.push(id)
  }
  for (const id of TALENT_IDS) {
    if (talents.length >= limits.talents) break
    if (allowed(id)) talents.push(id)
  }

  const gear = (Array.isArray(raw.gear) ? raw.gear : [])
    .map((entry) => text(entry, 40))
    .filter(Boolean)
    .slice(0, CREATION.maxGear)

  return {
    name: text(raw.name, 40),
    concept: text(raw.concept, 80),
    description: text(raw.description, 600),
    attributes,
    trained,
    knack,
    talents,
    gear,
    hook: text(raw.hook, 300),
    gender: GENDERS.includes(raw.gender as Gender) ? (raw.gender as Gender) : undefined,
  }
}

export function derivedMaxHp(actor: Pick<Actor, 'attributes' | 'level' | 'talents'>): number {
  const bonus = actor.talents.reduce((sum, id) => sum + (TALENTS[id].maxHp ?? 0), 0)
  return Math.max(1, baseMaxHp(actor.attributes.grit, actor.level) + bonus)
}

export function derivedMaxStrain(actor: Pick<Actor, 'knack' | 'level' | 'talents'>): number {
  if (!actor.knack) return 0
  const bonus = actor.talents.reduce((sum, id) => sum + (TALENTS[id].maxStrain ?? 0), 0)
  return baseMaxStrain(actor.level) + bonus
}

export function actorFromSheet(sheet: CharacterSheet, id: string): Actor {
  const base = {
    attributes: { ...sheet.attributes },
    level: 1,
    talents: [...sheet.talents],
    knack: sheet.knack,
  }
  const maxHp = derivedMaxHp(base)
  const maxStrain = derivedMaxStrain(base)
  return {
    ...base,
    id,
    name: sheet.name.trim(),
    gender: sheet.gender,
    kind: 'player',
    role: sheet.concept.trim(),
    description: sheet.description.trim(),
    wants: '',
    trained: [...sheet.trained],
    hp: maxHp,
    maxHp,
    strain: maxStrain,
    maxStrain,
    conditions: [],
    attitude: 0,
    locationId: null,
    pos: null,
    met: true,
  }
}

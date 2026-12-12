import { needPenalties } from './needs'
import {
  ATTITUDE_SKILLS, ATTRIBUTE_NAMES, DIFFICULTY, KNACKS, SKILLS, TALENTS,
  clamp, proficiencyBonus,
} from './rules'
import { rollDie } from './rng'
import type { CheckGrade, CheckPart, CheckPreview, CheckResult, CheckSpec, GameState } from './types'

/** Everything about a check except the die: who, what, the target and each bonus. */
export function previewCheck(state: GameState, spec: CheckSpec): CheckPreview {
  const actor = state.actors[spec.actorId]
  if (!actor) throw new Error(`Unknown actor ${spec.actorId}`)
  const parts: CheckPart[] = []
  let skillName: string

  if (spec.skill === 'knack') {
    if (!actor.knack) throw new Error(`${actor.name} has no knack`)
    const knack = KNACKS[actor.knack]
    skillName = `${knack.name} (knack)`
    parts.push({ label: ATTRIBUTE_NAMES[knack.attribute], value: actor.attributes[knack.attribute] })
    parts.push({ label: 'Knack', value: proficiencyBonus(actor.level) })
  } else {
    const skill = SKILLS[spec.skill]
    skillName = skill.name
    parts.push({ label: ATTRIBUTE_NAMES[skill.attribute], value: actor.attributes[skill.attribute] })
    if (actor.trained.includes(spec.skill)) {
      parts.push({ label: 'Trained', value: proficiencyBonus(actor.level) })
    }
    if (actor.expert?.includes(spec.skill)) parts.push({ label: 'Expert', value: 2 })
    for (const talentId of actor.talents) {
      const bonus = TALENTS[talentId].skillBonus?.[spec.skill]
      if (bonus) parts.push({ label: TALENTS[talentId].name, value: bonus })
    }
    const target = spec.targetId ? state.actors[spec.targetId] : undefined
    if (target && ATTITUDE_SKILLS.includes(spec.skill)) {
      const attitude = clamp(target.attitude, -2, 2)
      if (attitude !== 0) parts.push({ label: `${target.name}'s attitude`, value: attitude })
    }
    const helper = spec.helperId ? state.actors[spec.helperId] : undefined
    if (helper && helper.id !== actor.id && helper.trained.includes(spec.skill)) {
      parts.push({ label: `Help from ${helper.name}`, value: 2 })
    }
  }

  parts.push(...needPenalties(actor, spec.skill))
  const difficulty = spec.target ? { name: spec.target.label, target: spec.target.number } : DIFFICULTY[spec.difficulty]
  return {
    spec,
    actorName: actor.known === false ? actor.look ?? actor.name : actor.name,
    skillName,
    difficultyName: difficulty.name,
    target: difficulty.target,
    parts,
    bonus: parts.reduce((sum, part) => sum + part.value, 0),
  }
}

export function gradeCheck(die: number, total: number, target: number): CheckGrade {
  const success = die === 20 || (die !== 1 && total >= target)
  if (success) return die === 20 || total >= target + 10 ? 'critical_success' : 'success'
  return die === 1 || total <= target - 10 ? 'critical_failure' : 'failure'
}

/** Rolls the check. Mutates `state.rng`, so pass a draft. */
export function resolveCheck(state: GameState, spec: CheckSpec): CheckResult {
  const preview = previewCheck(state, spec)
  const dice = [rollDie(state.rng, 20)]
  if (spec.advantage !== 'none') dice.push(rollDie(state.rng, 20))
  const die = spec.advantage === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)
  const total = die + preview.bonus
  const grade = gradeCheck(die, total, preview.target)
  return { ...preview, dice, die, total, grade, success: grade === 'success' || grade === 'critical_success' }
}

export const GRADE_LABELS: Record<CheckGrade, string> = {
  critical_success: 'Critical success',
  success: 'Success',
  failure: 'Failure',
  critical_failure: 'Critical failure',
}

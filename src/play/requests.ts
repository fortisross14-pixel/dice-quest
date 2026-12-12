// Asking people for things: money, a job, a favour, to join you, to spend
// time together, to come to something, their vote. Every ask is a roll of
// the player's skill, made harder or easier by how the person feels about
// them (the relationship meter that fits the ask) and by how big the ask is.

import { DisplayName, relOf } from '../engine/people'
import type { DifficultyId, SkillId } from '../engine/rules'
import type { Actor, Relations } from '../engine/types'
import type { Play } from './play'
import { recruit, spec } from './resolve'
import { askOut, flirt, kiss } from './romance'
import { history, offerOf, relShift } from './social'
import { askInvite, canvass, donate, invest, investigate, joinCampaign, mediate, tellNews } from './storylines'
import { takeJob } from './work'

import type { RequestKind } from '../engine/intent'
export type { RequestKind }

/** The difficulty of an ask, from how the person feels (0 to 100) and how much is asked (0 small, 30 large). */
export function askDifficulty(score: number, size = 0): DifficultyId {
  const room = score - size
  if (room >= 70) return 'easy'
  if (room >= 50) return 'moderate'
  if (room >= 35) return 'hard'
  if (room >= 20) return 'very_hard'
  return 'extreme'
}

/** How the person feels about this kind of ask, as one score. */
export function askScore(person: Actor, weights: Partial<Relations>): number {
  const rel = relOf(person)
  const total = (weights.personal ?? 0) + (weights.business ?? 0) + (weights.romantic ?? 0)
  return ((weights.personal ?? 0) * rel.personal + (weights.business ?? 0) * rel.business + (weights.romantic ?? 0) * rel.romantic) / (total || 1)
}

export function toneSkill(tone: string): SkillId {
  return tone === 'lie' ? 'deception' : tone === 'threaten' ? 'intimidation' : 'persuasion'
}

export interface Request {
  kind: RequestKind
  amount?: number
  detail?: string
  tone: string
  reply?: string
  replyFail?: string
}

/** Plays out an ask. */
export async function handleRequest(play: Play, actorId: string, person: Actor, request: Request): Promise<void> {
  const name = DisplayName(person)
  const skill = toneSkill(request.tone)
  const threatened = request.tone === 'threaten'
  const roll = async (score: number, size: number, reason: string) => {
    const result = await play.check({ ...spec(actorId, skill, askDifficulty(threatened ? 45 : score, size), reason, person.id) })
    if (threatened) relShift(play, person.id, 'personal', -12)
    return result
  }

  switch (request.kind) {
    case 'money': {
      const amount = Math.max(5, Math.min(1000, Math.round(request.amount ?? 20)))
      const result = await roll(askScore(person, { personal: 3, business: 2 }), Math.min(40, amount / 5), `Ask ${name} for $${amount}`)
      if (!result.success) {
        play.speech(name, request.replyFail || '"I\'m not a bank."')
        relShift(play, person.id, 'personal', -3, true)
        return
      }
      play.speech(name, request.reply || (threatened ? '"Take it. Just go."' : '"Fine. But I want it back."'))
      play.tool('change_money', { direction: 'gain', amount, reason: `From ${person.name}` })
      history(play, person.id, threatened ? `You took $${amount} off them with threats.` : `Lent you $${amount}. You owe them.`)
      if (!threatened) relShift(play, person.id, 'personal', -2, true)
      return
    }
    case 'job': {
      if (person.persona?.hiring) return takeJob(play, actorId, person)
      const offer = offerOf(play.state, person.id)
      if (offer && offer.status === 'hidden') {
        const result = await roll(askScore(person, { personal: 1, business: 2 }), 15, `Ask ${name} for work`)
        if (!result.success) return play.speech(name, request.replyFail || '"Nothing for you right now."')
        play.update((draft) => {
          const draftPersona = draft.actors[person.id].persona
          if (draftPersona) draftPersona.talks = Math.max(draftPersona.talks, 2)
          const draftPerson = draft.actors[person.id]
          if (draftPerson.persona?.rel) draftPerson.persona.rel.business = Math.max(draftPerson.persona.rel.business, 15)
        })
        return
      }
      return play.speech(name, request.replyFail || '"I don\'t have anything for you."')
    }
    case 'favor':
    case 'info': {
      if (request.kind === 'info') {
        const crime = Object.values(play.state.storylines).find((story) => (story.kind === 'crime' || story.kind === 'missing') && story.known && story.status === 'active' && Object.values(story.roles).includes(person.id))
        if (crime) return investigate(play, actorId, person.id)
        tellNews(play, person.id, true)
        return
      }
      const result = await roll(askScore(person, { personal: 1 }), request.detail && request.detail.length > 60 ? 20 : 10, `Ask ${name} a favour`)
      if (!result.success) return play.speech(name, request.replyFail || '"Sorry. Can\'t help you with that."')
      play.speech(name, request.reply || '"All right. Just this once."')
      history(play, person.id, `Did you a favour${request.detail ? `: ${request.detail}` : ''}.`)
      relShift(play, person.id, 'personal', -2, true)
      return
    }
    case 'join':
      return recruit(play, actorId, person.id)
    case 'hangout': {
      const result = await roll(askScore(person, { personal: 1 }), 5, `Ask ${name} to spend some time with you`)
      if (!result.success) return play.speech(name, request.replyFail || '"Not today."')
      play.speech(name, request.reply || '"Go on, then."')
      play.tool('advance_time', { minutes: 120 })
      play.narrate(`You spend a couple of hours with ${name}${request.detail ? `: ${request.detail}` : ''}. Time goes quickly.`)
      relShift(play, person.id, 'personal', 8)
      history(play, person.id, `Spent time together${request.detail ? `: ${request.detail}` : ''}.`)
      return
    }
    case 'date':
      return askOut(play, actorId, person)
    case 'flirt':
      return flirt(play, actorId, person, request.reply, request.replyFail)
    case 'kiss':
      return kiss(play, actorId, person)
    case 'invite':
      return askInvite(play, actorId, person.id)
    case 'vote':
      return canvass(play, actorId, person.id)
    case 'campaign':
      return joinCampaign(play, person.id)
    case 'invest':
      return invest(play, person.id, String(request.amount ?? ''))
    case 'mediate':
      return mediate(play, actorId, person.id)
    case 'donate':
      return donate(play, person.id, String(request.amount ?? ''))
  }
}

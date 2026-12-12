// The game master's moves. Each is a strict input shape plus a handler that
// checks the request against the rules before changing anything.
//
// Schemas use only plain types and enums, with every field required, so they
// stay valid under strict tool use. "none" stands in for an absent reference.

import { z } from 'zod'
import {
  ATTITUDE_LABELS, ATTRIBUTES, CONDITION_IDS, DIFFICULTY_IDS, KNACK_IDS, SKILL_IDS, TALENT_IDS,
  clamp,
} from './rules'
import { arriveParty, ensureExit, placeActor, placeObject } from './map'
import { rollDice } from './rng'
import {
  addItem, advanceClock, buildLocation, buildNpc, formatDuration, markPresentMet, partyMembers,
  resolveActor, resolveLocation, slug, uniqueId,
} from './state'
import type { CheckSpec, Chip, GameState } from './types'

export const LOCATION_KINDS = [
  'bar', 'apartment', 'alley', 'street', 'square', 'office', 'warehouse', 'shop',
  'subway', 'car_park', 'clinic', 'rooftop', 'park', 'other',
] as const

export interface ToolOutcome {
  ok: boolean
  /** Returned to the game master as the tool result. */
  message: string
  chips?: Chip[]
}

const ok = (message: string, chips: Chip[] = []): ToolOutcome => ({ ok: true, message, chips })
const fail = (message: string): ToolOutcome => ({ ok: false, message })

interface ToolSpec<Schema extends z.ZodType> {
  description: string
  schema: Schema
  /** Missing for tools the turn controller handles itself. */
  handler?: (state: GameState, input: z.infer<Schema>) => ToolOutcome
}

function tool<Schema extends z.ZodType>(spec: ToolSpec<Schema>): ToolSpec<Schema> {
  return spec
}

const skillOrKnack = z.enum([...SKILL_IDS, 'knack'])

export const CheckInput = z.object({
  actor: z.string().describe('Id of the party member attempting it.'),
  skill: skillOrKnack.describe('The skill tested, or "knack" for an uncanny ability.'),
  difficulty: z.enum(DIFFICULTY_IDS).describe('trivial 5, easy 8, moderate 12, hard 15, very_hard 18, extreme 22.'),
  advantage: z.enum(['none', 'advantage', 'disadvantage']).describe('Roll twice and keep the better or worse die when circumstances clearly help or hinder.'),
  target: z.string().describe('Id of the person being persuaded or deceived, or "none".'),
  helper: z.string().describe('Id of a party member actively helping, or "none".'),
  reason: z.string().describe('What is being attempted, in a few words. Shown to the player.'),
})

/** Validates a check request against the current state. */
export function checkSpecFromInput(state: GameState, input: z.infer<typeof CheckInput>): CheckSpec | string {
  const actor = resolveActor(state, input.actor)
  if (!actor) return `No such actor: ${input.actor}.`
  if (!state.party.memberIds.includes(actor.id)) return `${actor.name} is not in the party. Only party members roll checks.`
  if (actor.conditions.includes('downed')) return `${actor.name} is down and cannot act.`
  if (input.skill === 'knack' && !actor.knack) return `${actor.name} has no knack.`
  const target = resolveActor(state, input.target)
  const helper = resolveActor(state, input.helper)
  return {
    actorId: actor.id,
    skill: input.skill,
    difficulty: input.difficulty,
    advantage: input.advantage,
    targetId: target?.id ?? null,
    helperId: helper && state.party.memberIds.includes(helper.id) ? helper.id : null,
    reason: input.reason.trim().slice(0, 120),
  }
}

const IMPACT_DICE = { minor: [1, 4], solid: [1, 8], major: [2, 8] } as const
const ATTITUDE_STEPS = { much_worse: -2, worse: -1, better: 1, much_better: 2 } as const
const ATTITUDE_START = { hostile: -2, wary: -1, neutral: 0, friendly: 1 } as const

function moneyCap(level: number): number {
  if (level >= 5) return 50_000
  if (level >= 3) return 10_000
  return 2_000
}

export const TOOLS = {
  request_check: tool({
    description:
      'Ask the engine for a skill check when an attempt is uncertain and failure would be interesting. The engine rolls in front of the player and returns the result. Call it on its own and wait for the result before narrating the outcome. The engine adds attitude and help bonuses itself.',
    schema: CheckInput,
  }),

  offer_choices: tool({
    description: 'Suggest 2 to 4 short, distinct actions the player could take next. Call this at the end of every turn.',
    schema: z.object({ choices: z.array(z.string()).describe('Each under 60 characters, written as an action.') }),
    handler(state, input) {
      state.choices = input.choices.map((choice) => choice.trim().slice(0, 80)).filter(Boolean).slice(0, 4)
      return ok('Shown to the player.')
    },
  }),

  create_npc: tool({
    description:
      'Add a new person to the current location. Use it as soon as someone matters enough to be spoken to, remembered or rolled against. Returns their id.',
    schema: z.object({
      name: z.string(),
      role: z.string().describe('A few words, e.g. "night-shift pharmacist".'),
      description: z.string().describe('One sentence on appearance and manner.'),
      wants: z.string().describe('What they want right now, one sentence.'),
      tier: z.enum(['minor', 'capable', 'dangerous']).describe('How formidable they are.'),
      strengths: z.array(z.enum(ATTRIBUTES)).describe('One or two attributes they are strong in.'),
      trained: z.array(z.enum(SKILL_IDS)).describe('Up to four skills they are trained in.'),
      knack: z.enum([...KNACK_IDS, 'none']),
      attitude: z.enum(['hostile', 'wary', 'neutral', 'friendly']).describe('How they feel about the party at first.'),
    }),
    handler(state, input) {
      const name = input.name.trim().slice(0, 40)
      if (!name) return fail('A name is required.')
      const existing = Object.values(state.actors).find((actor) => actor.name.toLowerCase() === name.toLowerCase())
      if (existing) {
        if (existing.locationId !== state.currentLocationId || !existing.pos) placeActor(state, existing, state.currentLocationId)
        existing.met = true
        return ok(`${existing.name} already exists as [${existing.id}] and is now here.`)
      }
      const id = uniqueId('npc', name, (candidate) => candidate in state.actors)
      state.actors[id] = buildNpc(
        {
          name,
          role: input.role.trim().slice(0, 60),
          description: input.description.trim().slice(0, 240),
          wants: input.wants.trim().slice(0, 200),
          tier: input.tier,
          strengths: input.strengths.slice(0, 2),
          trained: input.trained.slice(0, 4),
          knack: input.knack === 'none' ? null : input.knack,
          attitude: ATTITUDE_START[input.attitude],
          locationId: state.currentLocationId,
        },
        id,
      )
      state.actors[id].met = true
      placeActor(state, state.actors[id], state.currentLocationId)
      return ok(`Created [${id}] ${name}.`)
    },
  }),

  create_location: tool({
    description:
      'Add a new place connected to the current location, when the party heads somewhere that does not exist yet. Returns its id; call travel to go there.',
    schema: z.object({
      name: z.string(),
      kind: z.enum(LOCATION_KINDS).describe('The closest type of place.'),
      district: z.string().describe('One of the city districts, by name.'),
      description: z.string().describe('Two sentences at most.'),
      objects: z.array(z.object({ name: z.string(), description: z.string() })).describe('Up to four notable things the party could interact with.'),
    }),
    handler(state, input) {
      const name = input.name.trim().slice(0, 50)
      if (!name) return fail('A name is required.')
      const existing = resolveLocation(state, name)
      const here = state.locations[state.currentLocationId]
      if (existing) {
        if (existing.id !== here.id && !here.exits.includes(existing.id)) {
          here.exits.push(existing.id)
          existing.exits.push(here.id)
          ensureExit(here, existing.id)
          ensureExit(existing, here.id)
        }
        return ok(`${existing.name} already exists as [${existing.id}].`)
      }
      const district = state.districts.find((entry) => entry.toLowerCase() === input.district.trim().toLowerCase())
      if (!district) return fail(`Unknown district. Use one of: ${state.districts.join(', ')}.`)
      const id = uniqueId('loc', name, (candidate) => candidate in state.locations)
      state.locations[id] = buildLocation(
        {
          id,
          name,
          kind: input.kind,
          district,
          description: input.description.trim().slice(0, 320),
          exits: [here.id],
          objects: input.objects.slice(0, 4).map((object) => ({
            name: object.name.trim().slice(0, 40),
            description: object.description.trim().slice(0, 160),
          })),
        },
        true,
      )
      here.exits.push(id)
      ensureExit(here, id)
      return ok(`Created [${id}] ${name}, connected to ${here.name}.`, [{ tone: 'neutral', text: `New place: ${name}` }])
    },
  }),

  add_object: tool({
    description: 'Add a notable, interactable thing to the current location.',
    schema: z.object({ name: z.string(), description: z.string().describe('One sentence.') }),
    handler(state, input) {
      const here = state.locations[state.currentLocationId]
      const name = input.name.trim().slice(0, 40)
      if (!name) return fail('A name is required.')
      if (here.objects.some((object) => object.name.toLowerCase() === name.toLowerCase())) return ok('Already here.')
      if (here.objects.length >= 12) return fail('This location already has enough objects.')
      const id = uniqueId('obj', `${slug(here.name)}_${name}`, (candidate) => here.objects.some((object) => object.id === candidate))
      const object = { id, name, description: input.description.trim().slice(0, 160), pos: null }
      here.objects.push(object)
      placeObject(here, here.objects[here.objects.length - 1])
      return ok(`Added [${id}] ${name}.`)
    },
  }),

  travel: tool({
    description: 'Move the whole party to a known location: an exit of the current one, a district hub, or anywhere already visited. Costs game time.',
    schema: z.object({ location: z.string().describe('Location id.') }),
    handler(state, input) {
      const destination = resolveLocation(state, input.location)
      if (!destination) return fail(`No such location: ${input.location}. Create it first with create_location.`)
      const here = state.locations[state.currentLocationId]
      if (destination.id === here.id) return ok('The party is already there.')
      if (!here.exits.includes(destination.id) && !destination.visited && !destination.hub) {
        return fail(`${destination.name} is not reachable from here yet.`)
      }
      const minutes = destination.district === here.district ? 10 : 30
      advanceClock(state, minutes)
      state.currentLocationId = destination.id
      destination.visited = true
      arriveParty(state, here.id)
      markPresentMet(state)
      return ok(`The party is now at [${destination.id}] ${destination.name}.`, [
        { tone: 'neutral', text: `${destination.name} · ${formatDuration(minutes)}` },
      ])
    },
  }),

  set_actor_location: tool({
    description: 'Move a person who is not in the party: to a location, "here", or "away" when they leave the scene.',
    schema: z.object({ actor: z.string(), location: z.string().describe('Location id, "here" or "away".') }),
    handler(state, input) {
      const actor = resolveActor(state, input.actor)
      if (!actor) return fail(`No such actor: ${input.actor}.`)
      if (state.party.memberIds.includes(actor.id)) return fail('Party members move with travel.')
      if (input.location.trim().toLowerCase() === 'away') {
        actor.locationId = null
        actor.pos = null
        return ok(`${actor.name} has left.`)
      }
      const location = resolveLocation(state, input.location)
      if (!location) return fail(`No such location: ${input.location}.`)
      if (actor.locationId !== location.id || !actor.pos) placeActor(state, actor, location.id)
      if (location.id === state.currentLocationId) actor.met = true
      return ok(`${actor.name} is now at ${location.name}.`)
    },
  }),

  give_item: tool({
    description: 'Put an item into the party inventory. Narrative items only: a key, a phone, a photograph, a crowbar.',
    schema: z.object({ name: z.string(), description: z.string().describe('One sentence.'), quantity: z.number() }),
    handler(state, input) {
      const name = input.name.trim().slice(0, 40)
      if (!name) return fail('A name is required.')
      const quantity = clamp(Math.round(input.quantity) || 1, 1, 20)
      if (state.party.inventory.length >= 40) return fail('The party cannot carry any more kinds of item.')
      const item = addItem(state.party.inventory, name, input.description.slice(0, 160), quantity)
      return ok(`Added ${quantity} × ${item.name} [${item.id}].`, [
        { tone: 'good', text: quantity > 1 ? `+${quantity} ${item.name}` : `+ ${item.name}` },
      ])
    },
  }),

  take_item: tool({
    description: 'Remove an item from the party inventory: used up, given away, lost, stolen.',
    schema: z.object({ item: z.string().describe('Item id or name.'), quantity: z.number() }),
    handler(state, input) {
      const key = input.item.trim().replace(/^\[|\]$/g, '').toLowerCase()
      const item = state.party.inventory.find((entry) => entry.id === key || entry.name.toLowerCase() === key)
      if (!item) return fail(`The party has no "${input.item}".`)
      const quantity = clamp(Math.round(input.quantity) || 1, 1, item.quantity)
      item.quantity -= quantity
      if (item.quantity <= 0) state.party.inventory = state.party.inventory.filter((entry) => entry.id !== item.id)
      return ok(`Removed ${quantity} × ${item.name}.`, [
        { tone: 'bad', text: quantity > 1 ? `−${quantity} ${item.name}` : `− ${item.name}` },
      ])
    },
  }),

  change_money: tool({
    description: 'The party gains or loses money.',
    schema: z.object({
      direction: z.enum(['gain', 'lose']),
      amount: z.number().describe('Whole dollars, positive.'),
      reason: z.string(),
    }),
    handler(state, input) {
      const amount = Math.round(input.amount)
      if (!(amount > 0)) return fail('Amount must be a positive number.')
      const cap = moneyCap(state.actors[state.playerId].level)
      if (amount > cap) return fail(`Too much for one transaction at this stage of the story. The limit is $${cap}.`)
      if (input.direction === 'lose') {
        if (amount > state.party.money) return fail(`The party has only $${state.party.money}.`)
        state.party.money -= amount
        return ok(`Party money is now $${state.party.money}.`, [{ tone: 'bad', text: `−$${amount}` }])
      }
      state.party.money += amount
      return ok(`Party money is now $${state.party.money}.`, [{ tone: 'good', text: `+$${amount}` }])
    },
  }),

  apply_effect: tool({
    description: 'Harm or heal someone outside tactical combat. The engine rolls the amount from the impact.',
    schema: z.object({
      actor: z.string(),
      effect: z.enum(['damage', 'heal']),
      impact: z.enum(['minor', 'solid', 'major']).describe('minor: a punch or a scrape. solid: a knife, a bad fall. major: a gunshot, a car.'),
      reason: z.string(),
    }),
    handler(state, input) {
      const actor = resolveActor(state, input.actor)
      if (!actor) return fail(`No such actor: ${input.actor}.`)
      const [count, sides] = IMPACT_DICE[input.impact]
      const amount = rollDice(state.rng, count, sides)
      if (input.effect === 'damage') {
        actor.hp = Math.max(0, actor.hp - amount)
        const downed = actor.hp === 0 && !actor.conditions.includes('downed')
        if (downed) actor.conditions.push('downed')
        return ok(
          `${actor.name} takes ${amount} damage (${actor.hp}/${actor.maxHp} health)${downed ? ' and is down' : ''}.`,
          [{ tone: 'bad', text: `${actor.name} −${amount} health${downed ? ' · down' : ''}` }],
        )
      }
      const before = actor.hp
      actor.hp = Math.min(actor.maxHp, actor.hp + amount)
      if (actor.hp > 0) actor.conditions = actor.conditions.filter((condition) => condition !== 'downed')
      return ok(`${actor.name} recovers ${actor.hp - before} health (${actor.hp}/${actor.maxHp}).`, [
        { tone: 'good', text: `${actor.name} +${actor.hp - before} health` },
      ])
    },
  }),

  set_condition: tool({
    description: 'Add or remove a condition on someone.',
    schema: z.object({ actor: z.string(), condition: z.enum(CONDITION_IDS), change: z.enum(['add', 'remove']) }),
    handler(state, input) {
      const actor = resolveActor(state, input.actor)
      if (!actor) return fail(`No such actor: ${input.actor}.`)
      const has = actor.conditions.includes(input.condition)
      if (input.change === 'add' && !has) {
        actor.conditions.push(input.condition)
        return ok(`${actor.name} is now ${input.condition}.`, [{ tone: 'bad', text: `${actor.name}: ${input.condition}` }])
      }
      if (input.change === 'remove' && has) {
        actor.conditions = actor.conditions.filter((condition) => condition !== input.condition)
        return ok(`${actor.name} is no longer ${input.condition}.`, [{ tone: 'good', text: `${actor.name}: no longer ${input.condition}` }])
      }
      return ok('No change.')
    },
  }),

  spend_strain: tool({
    description: 'Charge strain when someone uses their knack: 1 for a small effect, 2 for a strong one, 3 for the most they can do.',
    schema: z.object({ actor: z.string(), amount: z.number().describe('1, 2 or 3.'), reason: z.string() }),
    handler(state, input) {
      const actor = resolveActor(state, input.actor)
      if (!actor) return fail(`No such actor: ${input.actor}.`)
      if (!actor.knack) return fail(`${actor.name} has no knack.`)
      const amount = clamp(Math.round(input.amount) || 1, 1, 3)
      if (actor.strain < amount) {
        return fail(`${actor.name} has only ${actor.strain} strain left, not ${amount}. The knack will not answer until they rest.`)
      }
      actor.strain -= amount
      return ok(`${actor.name} has ${actor.strain}/${actor.maxStrain} strain left.`, [
        { tone: 'neutral', text: `${actor.name} −${amount} strain` },
      ])
    },
  }),

  rest: tool({
    description: 'The party rests. short: about an hour, recovers half of what is missing. long: a night, recovers everything, once per day.',
    schema: z.object({ kind: z.enum(['short', 'long']) }),
    handler(state, input) {
      if (input.kind === 'long') {
        if (state.party.lastLongRestDay === state.clock.day) return fail('The party has already had a long rest today.')
        advanceClock(state, 480)
        state.party.lastLongRestDay = state.clock.day
        for (const member of partyMembers(state)) {
          member.hp = member.maxHp
          member.strain = member.maxStrain
          member.conditions = []
        }
        return ok('The party is fully rested.', [{ tone: 'good', text: 'Long rest · 8 h' }])
      }
      advanceClock(state, 60)
      for (const member of partyMembers(state)) {
        if (member.hp > 0) member.hp += Math.ceil((member.maxHp - member.hp) / 2)
        member.strain += Math.ceil((member.maxStrain - member.strain) / 2)
        member.conditions = member.conditions.filter((condition) => condition !== 'frayed' && condition !== 'frightened')
      }
      return ok('The party catches its breath.', [{ tone: 'good', text: 'Short rest · 1 h' }])
    },
  }),

  set_attitude: tool({
    description: "Shift how a person feels about the party, after something that would really change their mind.",
    schema: z.object({
      actor: z.string(),
      change: z.enum(['much_worse', 'worse', 'better', 'much_better']),
      reason: z.string(),
    }),
    handler(state, input) {
      const actor = resolveActor(state, input.actor)
      if (!actor) return fail(`No such actor: ${input.actor}.`)
      if (state.party.memberIds.includes(actor.id)) return fail('Party members do not have an attitude score.')
      const before = actor.attitude
      actor.attitude = clamp(before + ATTITUDE_STEPS[input.change], -2, 2)
      if (actor.attitude === before) return ok(`${actor.name} is already ${ATTITUDE_LABELS[before]}.`)
      return ok(`${actor.name} is now ${ATTITUDE_LABELS[actor.attitude]}.`, [
        { tone: actor.attitude > before ? 'good' : 'bad', text: `${actor.name}: ${ATTITUDE_LABELS[before]} → ${ATTITUDE_LABELS[actor.attitude]}` },
      ])
    },
  }),

  update_quest: tool({
    description: 'Track a goal the player has taken on: start it, add a development, complete it or fail it.',
    schema: z.object({
      quest: z.string().describe('Quest id for an existing quest, or a short title when starting one.'),
      action: z.enum(['start', 'advance', 'complete', 'fail']),
      note: z.string().describe('One sentence on what just changed.'),
    }),
    handler(state, input) {
      const key = input.quest.trim().replace(/^\[|\]$/g, '')
      const note = input.note.trim().slice(0, 200)
      const existing =
        state.quests[key.toLowerCase()] ??
        Object.values(state.quests).find((quest) => quest.title.toLowerCase() === key.toLowerCase())
      if (input.action === 'start') {
        if (existing) return ok(`Quest already exists as [${existing.id}].`)
        if (!key) return fail('A title is required.')
        const id = uniqueId('quest', key, (candidate) => candidate in state.quests)
        state.quests[id] = { id, title: key.slice(0, 60), status: 'active', notes: note ? [note] : [] }
        return ok(`Started [${id}].`, [{ tone: 'neutral', text: `New quest: ${state.quests[id].title}` }])
      }
      if (!existing) return fail(`No such quest: ${input.quest}.`)
      if (note) existing.notes.push(note)
      if (input.action === 'complete') {
        existing.status = 'done'
        return ok('Quest completed.', [{ tone: 'good', text: `Quest done: ${existing.title}` }])
      }
      if (input.action === 'fail') {
        existing.status = 'failed'
        return ok('Quest failed.', [{ tone: 'bad', text: `Quest failed: ${existing.title}` }])
      }
      return ok('Quest updated.', [{ tone: 'neutral', text: `Quest updated: ${existing.title}` }])
    },
  }),

  record_fact: tool({
    description: 'Save something that must stay true later: a promise, a debt, a secret learned, a death, a deal. One sentence.',
    schema: z.object({ subject: z.string().describe('Who or what it is about.'), fact: z.string() }),
    handler(state, input) {
      const text = input.fact.trim().slice(0, 240)
      if (!text) return fail('The fact is empty.')
      if (state.facts.some((fact) => fact.text === text)) return ok('Already recorded.')
      state.facts.push({ id: `fact_${state.facts.length + 1}`, subject: input.subject.trim().slice(0, 60), text, day: state.clock.day })
      return ok('Recorded.')
    },
  }),

  advance_time: tool({
    description: 'Let game time pass when an activity takes a while. Travel and rests already cost time.',
    schema: z.object({ minutes: z.number() }),
    handler(state, input) {
      const minutes = clamp(Math.round(input.minutes) || 0, 1, 720)
      advanceClock(state, minutes)
      return ok(`It is now day ${state.clock.day}, minute ${state.clock.minute}.`, [
        { tone: 'neutral', text: `${formatDuration(minutes)} pass${minutes === 1 ? 'es' : ''}` },
      ])
    },
  }),

  propose_character: tool({
    description: 'Character creation only: propose a character sheet from the player\'s description. The engine fixes any totals that break the rules.',
    schema: z.object({
      name: z.string(),
      concept: z.string().describe('A few words, e.g. "burned-out paramedic".'),
      description: z.string().describe('Two or three sentences in second person.'),
      attributes: z.object({
        brawn: z.number(), reflex: z.number(), grit: z.number(),
        wits: z.number(), insight: z.number(), charm: z.number(),
      }).describe('Assign each of 3, 2, 1, 1, 0 and -1 exactly once.'),
      trained: z.array(z.enum(SKILL_IDS)).describe('5 skills with a knack, 6 without.'),
      knack: z.enum([...KNACK_IDS, 'none']).describe('"none" unless the description suggests an uncanny ability.'),
      talents: z.array(z.enum(TALENT_IDS)).describe('1 talent with a knack, 3 without.'),
      gear: z.array(z.string()).describe('Up to 5 everyday things they carry.'),
      hook: z.string().describe('One or two sentences: a personal reason to care about what is happening in Saint Corvin.'),
    }),
  }),
}

export type ToolName = keyof typeof TOOLS
export const TOOL_NAMES = Object.keys(TOOLS) as ToolName[]

/** Validates and applies one tool call to a draft state. */
export function applyTool(state: GameState, name: string, rawInput: unknown): ToolOutcome {
  const spec = (TOOLS as Record<string, ToolSpec<z.ZodType> | undefined>)[name]
  if (!spec) return fail(`Unknown tool: ${name}.`)
  if (!spec.handler) return fail(`${name} cannot be used here.`)
  const parsed = spec.schema.safeParse(rawInput)
  if (!parsed.success) return fail(`Invalid input: ${z.prettifyError(parsed.error)}`)
  return spec.handler(state, parsed.data)
}

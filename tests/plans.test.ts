import { describe, expect, it } from 'vitest'
import { SLOT_START } from '../src/engine/calendar'
import { relOf } from '../src/engine/people'
import { parseMap } from '../src/engine/map'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter } from '../src/interp/keyword'
import { keenOn } from '../src/play/plans'
import { runTurn, type TurnInput } from '../src/play/turn'
import { recordingUi, townGame } from './helpers'

const ctx = () => ({ ui: recordingUi(), interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = async (state: GameState, input: TurnInput) => structuredClone(await runTurn(state, input, ctx()))
const act = (verb: string, target?: string, item?: string): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: { kind: 'action', verb: verb as 'arrange', target, item } })

/** A friendly resident next to the player, and a player good at everything, so rolls pass. */
function setUp(): { state: GameState; id: string } {
  const state = townGame(5)
  const person = Object.values(state.actors).find((actor) => actor.persona?.profile && actor.persona.folk && actor.id !== 'pc')!
  person.locationId = state.currentLocationId
  person.pos = { x: 11, y: 9 }
  person.known = true
  person.role = 'barista'
  person.persona!.talks = 3
  person.persona!.rel = { personal: 60, business: 10, romantic: 0 }
  for (const key of Object.keys(state.actors.pc.attributes) as (keyof typeof state.actors.pc.attributes)[]) state.actors.pc.attributes[key] = 12
  return { state, id: person.id }
}

async function arranged(): Promise<{ state: GameState; id: string }> {
  let { state, id } = setUp()
  state = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'say', to: id, tone: 'ask', line: 'Fancy a coffee some time?', request: 'hangout', detail: 'a coffee' } })
  expect(state.proposal?.personId).toBe(id)
  expect(state.proposal!.options.length).toBeGreaterThan(0)
  expect(state.choices.some((choice) => choice.intent.kind === 'action' && choice.intent.verb === 'arrange' && choice.intent.item === '0')).toBe(true)
  state = await turn(state, act('arrange', id, '0'))
  return { state, id }
}

describe('plans together', () => {
  it('a yes comes with times and places; picking one puts it in the agenda', async () => {
    const { state, id } = await arranged()
    const plan = Object.values(state.plans ?? {})[0]
    expect(plan).toMatchObject({ personId: id, kind: 'coffee', status: 'planned' })
    expect(state.agenda.some((entry) => entry.kind === 'plan' && entry.refId === plan.id)).toBe(true)
    expect(state.proposal).toBeNull()
  })

  it('at the time they wait at the entrance; doing it together brings you much closer, then they go', async () => {
    let { state, id } = await arranged()
    const plan = Object.values(state.plans!)[0]
    const before = relOf(state.actors[id]).personal
    state.clock = { day: plan.day, minute: (plan.minute ?? SLOT_START[plan.slot]) - 30 }
    state = await turn(state, { kind: 'travel', locationId: plan.placeId })
    expect(state.currentLocationId).toBe(plan.placeId)
    expect(state.actors[id].locationId).toBe(plan.placeId)
    const entry = parseMap(state.locations[plan.placeId].map.rows).entry
    const pos = state.actors[id].pos!
    expect(Math.max(Math.abs(pos.x - entry.x), Math.abs(pos.y - entry.y))).toBeLessThanOrEqual(3)
    expect(state.choices.some((choice) => choice.label.startsWith('Meet'))).toBe(true)
    state = await turn(state, act('arrange', id, 'meet'))
    expect(state.party.memberIds).toContain(id)
    state = await turn(state, act('arrange', id, 'start'))
    expect(state.plans![plan.id].status).toBe('done')
    expect(state.party.memberIds).not.toContain(id)
    const roll = state.log.findLast((block) => block.kind === 'roll')
    const went = roll?.kind === 'roll' && roll.result.success
    expect(relOf(state.actors[id]).personal).toBeGreaterThanOrEqual(before + (went ? 10 : 3))
  })

  it('standing someone up costs you', async () => {
    let { state, id } = await arranged()
    const plan = Object.values(state.plans!)[0]
    const before = relOf(state.actors[id]).personal
    state.clock = { day: plan.day + 1, minute: 23 * 60 }
    state = await turn(state, act('wait'))
    expect(state.plans![plan.id].status).toBe('missed')
    expect(relOf(state.actors[id]).personal).toBeLessThan(before - 5)
    expect(state.agenda.find((entry) => entry.refId === plan.id)?.status).toBe('missed')
  })

  it('someone in a storyline at that time says so, and the time is not offered', async () => {
    let { state, id } = setUp()
    const story = Object.values(state.storylines)[0]
    story.roles.guest = id
    story.day = state.clock.day + 1
    story.slot = 'afternoon'
    state = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'say', to: id, tone: 'ask', line: 'Coffee?', request: 'hangout', detail: 'a coffee' } })
    if (state.proposal) expect(state.proposal.options.some((option) => option.day === story.day && option.slot === 'afternoon')).toBe(false)
    const said = state.log.filter((block) => block.kind === 'speech' && block.speakerId === id).map((block) => (block as { text: string }).text).join(' ')
    expect(said.toLowerCase()).toContain(story.title.toLowerCase().slice(0, 12))
  })

  it('what people are keen on follows who they are', () => {
    const state = townGame(5)
    const person = Object.values(state.actors).find((actor) => actor.persona?.profile)!
    person.role = 'boxing trainer'
    expect(keenOn(person, 'workout')).toBe(1)
    person.role = 'retired clerk'
    person.persona!.profile!.job = 'retired clerk'
    expect(keenOn(person, 'workout')).toBe(-1)
  })
})

describe('who brings up news', () => {
  it('asked how they are, the bride shares her wedding; a guest does not', async () => {
    let base = townGame(5)
    for (let seed = 1; seed < 80 && !Object.values(base.storylines).some((story) => story.kind === 'wedding' && story.roles.partnerA); seed++) base = townGame(seed)
    const wedding = Object.values(base.storylines).find((story) => story.kind === 'wedding' && story.roles.partnerA)!
    expect(wedding).toBeTruthy()
    const ask = async (id: string) => {
      const state = structuredClone(base)
      for (const story of Object.values(state.storylines)) story.known = false
      const person = state.actors[id]
      person.locationId = state.currentLocationId
      person.pos = { x: 11, y: 9 }
      person.known = true
      person.persona!.talks = 1
      const next = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'say', to: id, tone: 'chat', line: 'How are you doing?', topic: 'self' } })
      return next.storylines[wedding.id].known
    }
    expect(await ask(wedding.roles.partnerA)).toBe(true)
    const guest = Object.values(base.actors).find((actor) => actor.persona?.profile && actor.id !== 'pc' && !Object.values(wedding.roles).includes(actor.id))!
    base.storylines[wedding.id].knownBy.push(guest.id)
    expect(await ask(guest.id)).toBe(false)
  })
})

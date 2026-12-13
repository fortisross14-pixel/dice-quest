import { describe, expect, it } from 'vitest'
import { CAST_PLACES, randomCast } from '../src/content/town'
import { checkCast } from '../src/engine/cast'
import { displayName } from '../src/engine/people'
import type { Intent } from '../src/engine/intent'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter, interpretByKeywords } from '../src/interp/keyword'
import { buildTownPrompt, generateTown } from '../src/interp/worldgen'
import type { SampleFn } from '../src/interp/types'
import { runTurn, type TurnInput } from '../src/play/turn'
import { PREMADES } from '../src/content/world'
import { recordingUi, townGame } from './helpers'

const ctx = (ui = recordingUi()) => ({ ui, interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = (state: GameState, input: TurnInput, ui = recordingUi()) => runTurn(state, input, ctx(ui))
const intent = (value: Intent): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: value })

function byStanding(state: GameState, standing: string, offer = false) {
  return Object.values(state.actors).find((actor) => actor.persona?.standing === standing && (!offer || Object.values(state.offers).some((entry) => entry.giverId === actor.id)))!
}

/** Puts someone where the player is, for a conversation. */
function bring(state: GameState, id: string): GameState {
  const copy = structuredClone(state)
  copy.actors[id].locationId = copy.currentLocationId
  copy.actors[id].pos = { x: 10, y: 7 }
  if (copy.actors[id].persona) copy.actors[id].persona!.home = copy.currentLocationId
  return copy
}

describe('the built-in town', () => {
  it('passes the same checks as a town Claude writes, and differs by seed', () => {
    for (const seed of [1, 2, 3, 99]) expect(checkCast(randomCast(seed), CAST_PLACES).ok).toBe(true)
    expect(randomCast(5)).toEqual(randomCast(5))
    expect(randomCast(5).people.map((person) => person.name)).not.toEqual(randomCast(6).people.map((person) => person.name))
  })

  it('rejects a town with no gig to be tempted by, and fixes unknown places', () => {
    const cast = randomCast(1)
    const noGig = structuredClone(cast)
    for (const person of noGig.people) if (person.offer?.kind !== 'legal') person.offer = null
    expect(checkCast(noGig, CAST_PLACES).ok).toBe(false)
    const wrongPlace = structuredClone(cast)
    wrongPlace.people[0].home = 'loc_the_moon'
    const fixed = checkCast(wrongPlace, CAST_PLACES)
    expect(fixed.ok && CAST_PLACES.includes(fixed.cast.people[0].home)).toBe(true)
  })
})

describe('arriving in town', () => {
  it('starts in the afternoon on Tallow Street, knowing nobody', async () => {
    const state = await turn(townGame(), { kind: 'begin' })
    expect(state.currentLocationId).toBe('loc_tallow_street')
    expect(state.clock.minute).toBe(16 * 60 + 30)
    expect(state.log[0].kind === 'narration' && state.log[0].text).toContain('Tallow Street')
    for (const actor of Object.values(state.actors).filter((entry) => entry.kind === 'npc')) {
      expect(actor.known).toBe(false)
      expect(displayName(actor)).toBe(actor.look)
      // Night people are not out yet: at home, or at work.
      if (actor.persona?.schedule === 'night') expect(actor.locationId).not.toBe('loc_tallow_street')
    }
  })

  it('learns a name by asking, and the keyword reader understands asking', async () => {
    const start = townGame()
    const crook = byStanding(start, 'criminal', true)
    const state = bring(start, crook.id)
    const asked = interpretByKeywords(state, `what's your name? (to the ${crook.look!.split(' ').slice(-2).join(' ')})`)
    expect(asked).toMatchObject({ kind: 'say', to: crook.id, asksName: true })
    const after = await turn(state, intent({ kind: 'say', to: crook.id, tone: 'ask', line: 'Who are you?', asksName: true }))
    expect(after.actors[crook.id].known).toBe(true)
    expect(JSON.stringify(after.log)).toContain(crook.name.split(' ')[0])
  })
})

describe('reading who the player means', () => {
  it('"the woman" means a woman, even if a man is closer', () => {
    const state = townGame(4)
    const people = Object.values(state.actors).filter((actor) => actor.kind === 'npc')
    const man = people.find((actor) => /\bman\b/.test(actor.look ?? ''))!
    const woman = people.find((actor) => /\bwoman\b/.test(actor.look ?? ''))!
    // Just these two here: everyone else is elsewhere.
    for (const actor of people) if (actor !== man && actor !== woman && actor.locationId === state.currentLocationId) actor.locationId = null
    for (const [actor, pos] of [[man, { x: 10, y: 8 }], [woman, { x: 15, y: 9 }]] as const) {
      actor.locationId = state.currentLocationId
      actor.pos = pos
    }
    state.actors.pc.pos = { x: 10, y: 9 }
    expect(interpretByKeywords(state, 'punch the woman')).toMatchObject({ verb: 'attack', target: woman.id })
    expect(interpretByKeywords(state, 'punch the guy')).toMatchObject({ verb: 'attack', target: man.id })
  })
})

describe('the friendly criminal, the warning and the choice', () => {
  it('plays the whole story: name, gift, gossip, accept, night, the job', async () => {
    let state = townGame(4)
    const crook = byStanding(state, 'criminal', true)
    const offer = Object.values(state.offers).find((entry) => entry.giverId === crook.id)!
    state = bring(state, crook.id)

    // The name first. No stranger gets offered work: the "gift" comes after a few conversations.
    state = await turn(state, intent({ kind: 'say', to: crook.id, tone: 'ask', line: 'Name?', asksName: true, topic: 'name' }))
    expect(state.offers[offer.id].status).toBe('hidden')
    for (let chat = 0; chat < 6 && state.offers[offer.id].status === 'hidden'; chat++) {
      state = await turn(state, intent({ kind: 'say', to: crook.id, tone: 'chat', line: 'So, what do people do around here?' }))
    }
    expect(state.offers[offer.id].status).toBe('offered')
    expect(state.offers[offer.id].slot).toBe('night')
    expect(state.actors[crook.id].persona!.history!.some((entry) => entry.text.startsWith('Offered you a gig'))).toBe(true)
    expect(state.choices.map((choice) => choice.label)).toContain('Take the job')

    // Someone who knows him warns you.
    const warner = Object.values(state.actors).find((actor) => actor.persona?.gossip.some((entry) => entry.about === crook.id))!
    state = bring(state, warner.id)
    state = await turn(state, intent({ kind: 'say', to: warner.id, tone: 'ask', line: `What do you know about ${crook.name}?`, about: crook.id }))
    expect(state.actors[crook.id].persona!.secretKnown).toBe(true)
    expect(state.facts.some((fact) => fact.text.includes(crook.name))).toBe(true)

    // You take it anyway, and wait for dark.
    state = await turn(state, intent({ kind: 'action', verb: 'accept', target: crook.id }))
    expect(state.offers[offer.id].status).toBe('accepted')
    expect(state.agenda.some((entry) => entry.refId === offer.id && entry.status === 'planned')).toBe(true)
    expect(Object.values(state.quests).some((quest) => quest.status === 'active')).toBe(true)
    state = await turn(state, intent({ kind: 'action', verb: 'wait', item: 'night' }))
    expect(state.clock.minute).toBeGreaterThanOrEqual(20 * 60)
    // No muggers on the way, for this story (tests/underground.test.ts covers them).
    state = structuredClone(state)
    for (const day of [state.clock.day, state.clock.day + 1]) state.flags[`mugged_${offer.placeId}_${day}`] = 1
    state = await turn(state, intent({ kind: 'action', verb: 'go', target: offer.placeId }))
    expect(state.actors[crook.id].locationId).toBe(offer.placeId)
    expect(state.choices.some((choice) => choice.intent.kind === 'action' && choice.intent.verb === 'work')).toBe(true)

    const ui = recordingUi()
    const money = state.party.money
    state = await turn(state, intent({ kind: 'action', verb: 'work', target: crook.id }), ui)
    expect(ui.rolls).toHaveLength(1)
    if (ui.rolls[0].success) {
      expect(state.party.money).toBeGreaterThanOrEqual(money + offer.reward)
      expect(state.actors[crook.id].persona!.rel!.business).toBeGreaterThan(0)
      expect(state.offers[offer.id].status).toBe('done')
    } else {
      expect(state.offers[offer.id].status).toBe('failed')
      expect(state.combat).not.toBeNull()
    }
  })

  it('a job not turned up for is missed, and the giver remembers', async () => {
    let state = townGame(4)
    const crook = byStanding(state, 'criminal', true)
    const offer = Object.values(state.offers).find((entry) => entry.giverId === crook.id)!
    state.offers[offer.id].status = 'accepted'
    state.offers[offer.id].acceptedDay = 1
    state.offers[offer.id].day = 1
    state.offers[offer.id].slot = 'night'
    const personal = state.actors[crook.id].persona!.rel!.personal
    state.clock = { day: 3, minute: 9 * 60 }
    state = await turn(state, intent({ kind: 'action', verb: 'wait' }))
    expect(state.offers[offer.id].status).toBe('missed')
    expect(state.actors[crook.id].persona!.rel!.personal).toBeLessThan(personal)
    expect(state.actors[crook.id].persona!.rel!.business).toBe(0)
  })
})

describe('Claude writes the town', () => {
  const sheet = PREMADES[0].sheet
  function fakeSample(reply: unknown): SampleFn {
    const fn = (async () => ({ text: '', truncated: false })) as unknown as SampleFn
    fn.json = (async () => {
      if (reply && typeof reply === 'object' && 'code' in reply) throw reply
      return reply
    }) as SampleFn['json']
    return fn
  }

  it('uses a valid town, and falls back to the built-in one with a note otherwise', async () => {
    const good = await generateTown(fakeSample(randomCast(8)), sheet, '', { tone: 'gritty', language: 'English' }, 1)
    expect(good.byAi).toBe(true)
    expect(good.cast.people[0].name).toBe(randomCast(8).people[0].name)

    const bad = await generateTown(fakeSample({ people: [] }), sheet, '', { tone: 'gritty', language: 'English' }, 1)
    expect(bad.byAi).toBe(false)
    expect(bad.problem).toContain('built-in town')

    const limited = await generateTown(fakeSample({ code: 'rate_limited', message: '' }), sheet, '', { tone: 'gritty', language: 'English' }, 1)
    expect(limited.byAi).toBe(false)
    expect(limited.cast.people.length).toBe(randomCast(1).people.length)
  })

  it('asks for the story the player described', () => {
    const prompt = buildTownPrompt(sheet, 'I inherited a bar', 'gritty', 'Spanish')
    expect(prompt).toContain('I inherited a bar')
    expect(prompt).toContain('friendly criminal')
    expect(prompt).toContain('in Spanish')
    expect(prompt).toContain('loc_gate_nine')
  })
})

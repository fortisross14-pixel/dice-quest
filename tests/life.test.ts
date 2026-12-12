import { describe, expect, it } from 'vitest'
import { now, slotStart, absolute } from '../src/engine/calendar'
import type { Intent } from '../src/engine/intent'
import type { GameState, Storyline } from '../src/engine/types'
import { KeywordInterpreter, interpretByKeywords } from '../src/interp/keyword'
import { askDifficulty } from '../src/play/requests'
import { createFromTemplate } from '../src/engine/storylines'
import { STORY_TEMPLATES } from '../src/content/storylines'
import { runTurn, type TurnInput } from '../src/play/turn'
import { recordingUi, townGame } from './helpers'

const ctx = (ui = recordingUi()) => ({ ui, interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = async (state: GameState, input: TurnInput, ui = recordingUi()) => structuredClone(await runTurn(state, input, ctx(ui)))
const say = (to: string, extra: Partial<Intent & { kind: 'say' }> = {}): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: { kind: 'say', to, tone: 'ask', line: 'Hi', ...extra } })
const act = (intent: Partial<Intent & { kind: 'action' }>): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: { kind: 'action', verb: 'wait', ...intent } as Intent })

/** Brings someone next to the player and sets how they feel. */
function friend(state: GameState, id: string, personal = 80, romantic = 0, business = 0): GameState {
  const actor = state.actors[id]
  actor.locationId = state.currentLocationId
  actor.pos = { x: 11 + (Object.keys(state.actors).indexOf(id) % 6), y: 9 }
  actor.persona!.home = state.currentLocationId
  actor.persona!.rel = { personal, business, romantic }
  actor.attitude = personal >= 80 ? 2 : personal >= 55 ? 1 : 0
  actor.persona!.talks = Math.max(actor.persona!.talks, 2)
  actor.known = true
  return state
}

/** The storyline from a template, created if the town did not start with it. */
function story(state: GameState, kind: Storyline['kind'], template: string = { wedding: 'wedding', election: 'election', crime: 'assault', business: 'venture', feud: 'feud', missing: 'missing', eviction: 'eviction', festival: 'street_party' }[kind]): Storyline {
  const existing = Object.values(state.storylines).find((entry) => entry.template === template && entry.status === 'active')
  if (existing) return existing
  const blueprint = STORY_TEMPLATES.find((entry) => entry.id === template)!
  let made = createFromTemplate(state, blueprint)
  if (!made) {
    // Everyone suitable is busy in another storyline: end those, then cast it.
    for (const other of Object.values(state.storylines)) other.status = 'over'
    made = createFromTemplate(state, blueprint)!
  }
  state.storylines[made.id] = made
  return made
}

/** Jumps the clock to just after a slot, then lets a turn pass so the world notices. */
async function after(state: GameState, day: number, minute: number): Promise<GameState> {
  state.clock = { day, minute }
  return turn(state, act({ verb: 'wait' }))
}

describe('storylines', () => {
  it('a new town has five things going on, of different kinds, and the player knows none of them', () => {
    for (const seed of [1, 2, 3, 4]) {
      const stories = Object.values(townGame(seed).storylines)
      expect(stories.length).toBe(5)
      expect(new Set(stories.map((entry) => entry.kind)).size).toBe(5)
      expect(stories.every((entry) => !entry.known && entry.text && !/\{\w+\}/.test(entry.summary + entry.text.inside + entry.text.good))).toBe(true)
    }
  })

  it('there are twenty possible storylines, and every one can be cast in a new town', () => {
    expect(STORY_TEMPLATES.length).toBe(20)
    for (const template of STORY_TEMPLATES) {
      const state = townGame(9)
      for (const other of Object.values(state.storylines)) other.status = 'over'
      const made = createFromTemplate(state, template)
      expect(made, template.id).not.toBeNull()
      expect(made!.title, template.id).not.toMatch(/\{/)
      expect(made!.summary, template.id).not.toMatch(/\b(after|by|until|before) on\b/)
    }
  })

  it('as storylines end, new ones begin: between four and six are always going', async () => {
    let state = townGame(6)
    for (let day = 2; day <= 40; day += 2) {
      state = await after(state, day, 22 * 60)
      const active = Object.values(state.storylines).filter((entry) => entry.status === 'active').length
      expect(active, `day ${day}`).toBeGreaterThanOrEqual(4)
      expect(active, `day ${day}`).toBeLessThanOrEqual(6)
    }
    const templates = new Set(Object.values(state.storylines).map((entry) => entry.template))
    expect(templates.size).toBeGreaterThan(8)
  })

  it('you only hear about them by asking around', async () => {
    let state = townGame(3)
    const election = story(state, 'election')
    for (const other of Object.values(state.storylines)) if (other.id !== election.id) other.status = 'over'
    const knower = election.knownBy.find((id) => !Object.values(election.roles).includes(id))!
    state = friend(state, knower, 60)
    expect(interpretByKeywords(state, `${state.actors[knower].name.split(' ')[0]}, anything going on around here?`)).toMatchObject({ topic: 'news' })
    state = await turn(state, say(knower, { topic: 'news' }))
    expect(Object.values(state.storylines).some((entry) => entry.known)).toBe(true)
  })

  it('the wedding: get invited, a kiss with one of them, and it is called off', async () => {
    let state = townGame(3)
    const wedding = story(state, 'wedding')
    expect(wedding).toBeTruthy()
    wedding.known = true
    const a = wedding.roles.partnerA
    state.actors.pc.gender = state.actors[a].persona!.profile!.orientation === 'gay' ? state.actors[a].persona!.profile!.gender : state.actors[a].persona!.profile!.gender === 'man' ? 'woman' : 'man'
    state.actors[a].persona!.profile!.orientation = 'bi'
    state = friend(state, a, 90, 85)
    for (let tries = 0; tries < 6 && !state.storylines[wedding.id].progress.invited; tries++) state = await turn(state, say(a, { request: 'invite' }))
    expect(state.storylines[wedding.id].progress.invited).toBe(1)
    expect(state.agenda.some((entry) => entry.refId === wedding.id)).toBe(true)
    for (let tries = 0; tries < 6 && !state.storylines[wedding.id].progress.calledOff; tries++) state = await turn(state, say(a, { tone: 'flirt', request: 'kiss' }))
    expect(state.storylines[wedding.id].progress.calledOff).toBe(1)
    state = await after(state, wedding.day, 18 * 60)
    expect(state.storylines[wedding.id].status).toBe('over')
    expect(state.storylines[wedding.id].outcome).toMatch(/called off/)
    expect(Object.values(state.storylines).filter((entry) => entry.status === 'active').length).toBeGreaterThanOrEqual(3)
  })

  it('the election: join a campaign, win votes, and the count decides', async () => {
    let state = townGame(3)
    const election = story(state, 'election')
    election.known = true
    const a = election.roles.candidateA
    state = friend(state, a, 70)
    state = await turn(state, say(a, { request: 'campaign' }))
    expect(state.storylines[election.id].progress.side).toBe(1)
    const voter = Object.keys(election.progress).find((key) => key.startsWith('v_') && election.progress[key] < 0)!.slice(2)
    state = friend(state, voter, 90)
    const money = state.party.money
    for (let tries = 0; tries < 6 && state.storylines[election.id].progress[`v_${voter}`] !== 1; tries++) state = await turn(state, say(voter, { tone: 'persuade', request: 'vote' }))
    expect(state.storylines[election.id].progress[`v_${voter}`]).toBe(1)
    expect(state.party.money).toBe(money + 15)
    state = await after(state, election.day, 13 * 60)
    expect(state.storylines[election.id].outcome).toMatch(/council seat.*votes to/)
  })

  it('the crime: witnesses talk to people they trust, and two clues let you name the culprit', async () => {
    let state = townGame(3)
    const crime = story(state, 'crime')
    crime.known = true
    const witnesses = Object.entries(crime.roles).filter(([role]) => role.startsWith('witness')).map(([, id]) => id)
    for (const id of witnesses) state = friend(state, id, 95)
    // A stranger gets nothing.
    expect(askDifficulty(10)).toBe('extreme')
    for (const id of witnesses) {
      for (let tries = 0; tries < 6 && !state.storylines[crime.id].progress[`clue_${id}`]; tries++) state = await turn(state, say(id, { request: 'info' }))
    }
    expect(Object.keys(state.storylines[crime.id].progress).filter((key) => key.startsWith('clue_')).length).toBeGreaterThanOrEqual(2)
    state = friend(state, crime.roles.culprit, 30)
    const money = state.party.money
    state = await turn(state, act({ verb: 'accuse', target: crime.roles.culprit }))
    expect(state.storylines[crime.id].status).toBe('over')
    expect(state.party.money).toBe(money + 150)
  })

  it('the venture: money in, and it pays double or is lost', async () => {
    let state = townGame(3)
    const venture = story(state, 'business')
    venture.known = true
    state = friend(state, venture.roles.owner, 60)
    // Nobody treacherous in this test: a betrayal would take money too.
    for (const actor of Object.values(state.actors)) if (actor.persona?.profile) actor.persona.profile.traits = actor.persona.profile.traits.filter((trait) => trait !== 'treacherous')
    state = await turn(state, say(venture.roles.owner, { request: 'invest', amount: 100 }))
    expect(state.party.money).toBe(20)
    state = await after(state, venture.day, 18 * 60)
    expect([20, 220]).toContain(state.party.money)
  })
})

describe('more storylines', () => {
  it('a feud: talk both sides down and they make peace', async () => {
    let state = townGame(7)
    const feud = story(state, 'feud')
    feud.known = true
    for (const id of [feud.roles.rivalA, feud.roles.rivalB]) {
      state = friend(state, id, 95)
      for (let tries = 0; tries < 6 && !state.storylines[feud.id].progress[`calm_${id}`]; tries++) state = await turn(state, say(id, { tone: 'persuade', request: 'mediate' }))
    }
    state = await after(state, feud.day + 1, 9 * 60)
    expect(state.storylines[feud.id].outcome).toMatch(/shook hands/)
  })

  it('an eviction: give enough before the day and they keep their home', async () => {
    let state = townGame(7)
    const eviction = story(state, 'eviction')
    eviction.known = true
    state = friend(state, eviction.roles.tenant, 60)
    state.party.money = 1000
    state = await turn(state, say(eviction.roles.tenant, { request: 'donate', amount: eviction.progress.target }))
    state = await after(state, eviction.day, 18 * 60)
    expect(state.storylines[eviction.id].outcome).toMatch(/kept their home/)
  })

  it('a lost dog: two people who saw it point the way, and you find it', async () => {
    let state = townGame(7)
    const lost = story(state, 'missing', 'lost_dog')
    lost.known = true
    const witnesses = Object.entries(lost.roles).filter(([role]) => role.startsWith('witness')).map(([, id]) => id)
    for (const id of witnesses) state = friend(state, id, 95)
    for (const id of witnesses) {
      for (let tries = 0; tries < 6 && !state.storylines[lost.id].progress[`clue_${id}`]; tries++) state = await turn(state, say(id, { request: 'info' }))
      if (state.storylines[lost.id].progress.located) break
    }
    expect(state.storylines[lost.id].progress.located).toBe(1)
    state = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'action', verb: 'go', target: lost.placeId } })
    if (state.encounter) state.encounter = null
    state = await turn(state, act({ verb: 'attend' }))
    expect(state.storylines[lost.id].outcome).toMatch(/found Biscuit/)
  })
})

describe('asking for things', () => {
  it('money: a friend lends it, a stranger does not even consider it', async () => {
    expect(askDifficulty(90, 10)).toBe('easy')
    let lent = false
    for (const seed of [1, 2, 3, 4]) {
      let state = townGame(seed)
      const id = Object.values(state.actors).find((actor) => actor.persona?.profile)!.id
      state = friend(state, id, 95, 0, 60)
      const money = state.party.money
      state = await turn(state, say(id, { request: 'money', amount: 40 }))
      if (state.party.money === money + 40) lent = true
    }
    expect(lent).toBe(true)
    const state = townGame(1)
    expect(interpretByKeywords(friend(state, Object.values(state.actors).find((actor) => actor.persona?.profile)!.id), 'can you lend me 50 dollars?')).toMatchObject({ request: 'money', amount: 50 })
  })

  it('a steady job: offered, taken, worked in its slot, and paid', async () => {
    let state = townGame(3)
    const boss = Object.values(state.actors).find((actor) => actor.persona?.hiring)!
    state = friend(state, boss.id, 60)
    const hiring = boss.persona!.hiring!
    state.actors[boss.id].persona!.hiring!.placeId = state.currentLocationId
    for (let chat = 0; chat < 5 && !state.actors[boss.id].persona!.hiring!.offered; chat++) state = await turn(state, say(boss.id, { tone: 'chat' }))
    expect(state.actors[boss.id].persona!.hiring!.offered).toBe(true)
    state = await turn(state, say(boss.id, { request: 'job' }))
    const job = Object.values(state.jobs)[0]
    expect(job.title).toBe(hiring.title)
    // Jump to the next shift and work it.
    let day = state.clock.day + 1
    while (!job.days.includes((day - 1 + 4) % 7)) day++
    state.clock = { day, minute: slotStart({ day, slot: job.slot }) - absolute(day, 0) + 30 }
    expect(now(state).slot).toBe(job.slot)
    state = await turn(state, act({ verb: 'work' }))
    // Paid for the shift (whatever else the day brings: a betrayal can follow).
    expect(state.log.some((block) => block.kind === 'chips' && block.chips.some((chip) => chip.tone === 'good' && chip.text.startsWith('+$')))).toBe(true)
    expect(Object.values(state.jobs)[0].worked).toContain(day)
  })

  it('a steady job: miss two shifts in a week and you are out', async () => {
    let state = townGame(3)
    const boss = Object.values(state.actors).find((actor) => actor.persona?.hiring)!
    state = friend(state, boss.id, 60)
    state.actors[boss.id].persona!.hiring!.offered = true
    state = await turn(state, say(boss.id, { request: 'job' }))
    expect(Object.keys(state.jobs)).toHaveLength(1)
    // Skip to the second Monday: a full week of shifts missed.
    state = await after(state, 11, 9 * 60)
    expect(Object.keys(state.jobs)).toHaveLength(0)
    expect(state.actors[boss.id].persona!.history!.some((entry) => entry.text.startsWith('Fired you'))).toBe(true)
  })
})

describe('romance', () => {
  it('nothing doing with someone who could never be interested; a kiss from someone who loves you makes you a couple', async () => {
    let state = townGame(4)
    const person = Object.values(state.actors).find((actor) => actor.persona?.profile && actor.persona.standing !== 'criminal')!
    state = friend(state, person.id, 90, 90)
    state.actors[person.id].persona!.profile!.orientation = 'ace'
    const ui = recordingUi()
    state = await turn(state, say(person.id, { tone: 'flirt', request: 'flirt' }), ui)
    expect(ui.rolls).toHaveLength(0)
    expect(state.actors[person.id].persona!.known!.orientation).toBe(true)
    state.actors[person.id].persona!.profile!.orientation = 'bi'
    for (let tries = 0; tries < 6 && !state.actors[person.id].persona!.partner; tries++) state = await turn(state, say(person.id, { tone: 'flirt', request: 'kiss' }))
    expect(state.actors[person.id].persona!.partner).toBe(true)
  })

  it('two partners find out about each other sooner or later', async () => {
    let state = townGame(4)
    const [a, b] = Object.values(state.actors).filter((actor) => actor.persona?.profile).slice(0, 2)
    state.actors[a.id].persona!.partner = true
    state.actors[b.id].persona!.partner = true
    for (let day = 2; day < 30 && state.actors[a.id].persona!.partner && state.actors[b.id].persona!.partner; day++) {
      state = await after(state, day, 10 * 60)
    }
    expect(state.actors[a.id].persona!.partner && state.actors[b.id].persona!.partner).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { absolute } from '../src/engine/calendar'
import { previewCheck } from '../src/engine/checks'
import type { Intent } from '../src/engine/intent'
import { buildingType } from '../src/engine/city'
import { decayNeeds } from '../src/engine/needs'
import { arriveParty } from '../src/engine/map'
import { relOf } from '../src/engine/people'
import type { GameState } from '../src/engine/types'
import { KeywordInterpreter, interpretByKeywords } from '../src/interp/keyword'
import { runTurn, type TurnInput } from '../src/play/turn'
import { recordingUi, townGame } from './helpers'

const ctx = (ui = recordingUi()) => ({ ui, interpreter: null, fallback: new KeywordInterpreter(), onAiUnavailable: () => {} })
const turn = async (state: GameState, input: TurnInput, ui = recordingUi()) => structuredClone(await runTurn(state, input, ctx(ui)))
const act = (intent: Partial<Intent & { kind: 'action' }>): TurnInput => ({ kind: 'intent', actorId: 'pc', intent: { kind: 'action', verb: 'wait', ...intent } as Intent })

/** Puts the party somewhere, as if they had walked in. */
function goTo(state: GameState, locationId: string): GameState {
  state.currentLocationId = locationId
  state.locations[locationId].visited = true
  arriveParty(state, null)
  return state
}

describe('the town', () => {
  it('has about 130 people, and the rich live in mansions or towers', () => {
    const state = townGame(4)
    const people = Object.values(state.actors).filter((actor) => actor.kind === 'npc')
    expect(people.length).toBeGreaterThanOrEqual(120)
    for (const actor of people.filter((entry) => entry.persona?.cls === 'rich')) {
      expect(['mansion', 'tower']).toContain(state.locations[actor.persona!.homeId!].building?.type)
    }
  })
})

describe('needs', () => {
  it('fall with time, social faster for a social butterfly than a loner', () => {
    const state = townGame(2)
    const player = state.actors[state.playerId]
    player.needs = { food: 80, energy: 80, social: 80, fun: 80 }
    player.temperament = { social: 'social', reading: 'neutral' }
    state.flags.needs_at = absolute(state.clock.day, state.clock.minute)
    state.clock.minute += 5 * 60
    decayNeeds(state)
    const social = player.needs.social
    expect(player.needs.food).toBeLessThan(80)
    const loner = townGame(2)
    const other = loner.actors[loner.playerId]
    other.needs = { food: 80, energy: 80, social: 80, fun: 80 }
    other.temperament = { social: 'loner', reading: 'neutral' }
    loner.flags.needs_at = absolute(loner.clock.day, loner.clock.minute)
    loner.clock.minute += 5 * 60
    decayNeeds(loner)
    expect(other.needs.social).toBeGreaterThan(social + 10)
  })

  it('a low need costs a point on the rolls it touches', () => {
    const state = townGame(2)
    state.actors[state.playerId].needs = { food: 10, energy: 80, social: 10, fun: 80 }
    const parts = previewCheck(state, { actorId: 'pc', skill: 'persuasion', difficulty: 'moderate', advantage: 'none', targetId: null, helperId: null, reason: '' }).parts
    expect(parts.map((part) => part.label)).toEqual(expect.arrayContaining(['Hungry', 'Lonely']))
    const athletics = previewCheck(state, { actorId: 'pc', skill: 'athletics', difficulty: 'moderate', advantage: 'none', targetId: null, helperId: null, reason: '' }).parts
    expect(athletics.map((part) => part.label)).not.toContain('Lonely')
  })

  it('sleeping at home restores energy and wakes you at seven', async () => {
    let state = goTo(townGame(2), 'loc_home')
    state.actors[state.playerId].needs!.energy = 10
    state = await turn(state, act({ verb: 'activity', item: 'sleep' }))
    expect(state.clock.minute).toBe(7 * 60)
    expect(state.actors[state.playerId].needs!.energy).toBeGreaterThan(90)
  })

  it('cooking needs groceries, and feeds you', async () => {
    let state = goTo(townGame(2), 'loc_home')
    state.actors[state.playerId].needs!.food = 20
    state = await turn(state, act({ verb: 'activity', item: 'cook' }))
    expect(state.log.some((block) => block.kind === 'system' && block.text.includes('groceries'))).toBe(true)
    state.party.inventory.push({ id: 'item_groceries', name: 'Groceries', description: '', quantity: 3 })
    state = await turn(state, act({ verb: 'activity', item: 'cook' }))
    expect(state.actors[state.playerId].needs!.food).toBeGreaterThan(55)
    expect(state.party.inventory.find((item) => item.name === 'Groceries')!.quantity).toBe(2)
  })
})

describe('learning', () => {
  it('a workout at the gym costs money and time, and adds points to the chosen skill', async () => {
    let state = townGame(2)
    const gym = Object.values(state.locations).find((place) => place.building?.type === 'gym')!
    state = goTo(state, gym.id)
    const money = state.party.money
    const minute = state.clock.minute
    state = await turn(state, act({ verb: 'activity', item: 'workout', skill: 'endurance' }))
    expect(state.party.money).toBe(money - 6)
    expect(state.actors.pc.skillPoints?.endurance).toBeGreaterThanOrEqual(10)
    expect(absolute(state.clock.day, state.clock.minute) - absolute(1, minute)).toBeGreaterThanOrEqual(60)
  })

  it('every skill has a cheap way and a dearer, faster way to learn, somewhere', async () => {
    const { ACTIVITIES } = await import('../src/content/activities')
    const { SKILL_IDS } = await import('../src/engine/rules')
    for (const skill of SKILL_IDS) {
      const ways = ACTIVITIES.filter((activity) => activity.skills?.includes(skill))
      expect(ways.length, skill).toBeGreaterThanOrEqual(2)
      expect(Math.min(...ways.map((way) => way.cost)), skill).toBeLessThanOrEqual(6)
      expect(Math.max(...ways.map((way) => way.points ?? 0)), skill).toBeGreaterThanOrEqual(25)
    }
  })

  it('reads "work out" and "study medicine" where they can be done', () => {
    const state = townGame(2)
    const library = Object.values(state.locations).find((place) => buildingType(place.building?.type)?.id === 'library')!
    goTo(state, library.id)
    expect(interpretByKeywords(state, 'I want to study medicine')).toMatchObject({ kind: 'action', verb: 'activity', item: 'study', skill: 'medicine' })
  })

  it('rolls teach a little', async () => {
    let state = townGame(2)
    const someone = Object.values(state.actors).find((actor) => actor.persona && actor.locationId === state.currentLocationId)!
    state = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'say', to: someone.id, tone: 'persuade', line: 'Come on.' } })
    expect((state.actors.pc.skillPoints?.persuasion ?? 0)).toBeGreaterThan(0)
  })
})

describe('tone', () => {
  it('a kind word warms people; an insult cools them, more so for the guarded', async () => {
    let state = townGame(2)
    const someone = Object.values(state.actors).find((actor) => actor.persona && actor.locationId === state.currentLocationId && actor.attitude > -2)!
    const before = relOf(someone).personal
    state = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'say', to: someone.id, tone: 'compliment', line: 'Nice jacket.' } })
    expect(relOf(state.actors[someone.id]).personal).toBeGreaterThan(before)
    const warmed = relOf(state.actors[someone.id]).personal
    state = await turn(state, { kind: 'intent', actorId: 'pc', intent: { kind: 'say', to: someone.id, tone: 'insult', line: 'You idiot.' } })
    expect(relOf(state.actors[someone.id]).personal).toBeLessThan(warmed)
    expect(interpretByKeywords(state, `you're so kind, ${someone.look ?? someone.name}`)).toMatchObject({ kind: 'say', tone: 'compliment' })
  })
})

describe('the city by the hour', () => {
  it('every business has someone at work whenever it is open', async () => {
    const { isOpen } = await import('../src/engine/crowd')
    const { updateSchedules } = await import('../src/engine/people')
    const state = townGame(6)
    for (const [day, hour] of [[1, 10], [1, 19], [2, 15], [3, 22], [4, 9]] as const) {
      state.clock = { day, minute: hour * 60 }
      updateSchedules(state)
      for (const place of Object.values(state.locations)) {
        if (!place.building || !isOpen(place.building.type, day, hour * 60)) continue
        const staff = Object.values(state.actors).filter((actor) => actor.locationId === place.id && actor.persona?.workId === place.id)
        expect(staff.length, `${place.name} (${place.building.type}) at day ${day} ${hour}:00`).toBeGreaterThan(0)
      }
    }
  })

  it('the pub is shut in the morning and busy on a Saturday night; streets are not crowds', async () => {
    const { updateSchedules } = await import('../src/engine/people')
    const state = townGame(6)
    const pub = Object.values(state.locations).find((place) => place.building?.type === 'pub')!
    const at = (id: string) => Object.values(state.actors).filter((actor) => actor.locationId === id).length
    state.clock = { day: 3, minute: 10 * 60 } // Sunday morning
    updateSchedules(state)
    expect(at(pub.id)).toBe(0)
    state.clock = { day: 2, minute: 21 * 60 + 30 } // Saturday night
    updateSchedules(state)
    expect(at(pub.id)).toBeGreaterThanOrEqual(5)
    for (const street of Object.values(state.locations).filter((place) => place.grid)) expect(at(street.id), street.name).toBeLessThanOrEqual(9)
  })
})

describe('homes to rent', () => {
  it('has one in every district, and the park house has an upstairs', () => {
    const state = townGame(3)
    const lets = Object.values(state.locations).filter((place) => place.rental)
    expect(new Set(lets.map((place) => place.district)).size).toBe(6)
    const park = lets.find((place) => place.district === 'Glasshouse')!
    expect(park.building?.type).toBe('mansion')
    expect(park.exits.some((id) => state.locations[id].floorOf === park.id)).toBe(true)
    expect(Object.values(state.actors).some((actor) => actor.persona?.homeId === park.id)).toBe(false)
  })

  it('rent it, sleep there, pay each week, and lose it when the money runs out', async () => {
    let state = townGame(3)
    const flat = Object.values(state.locations).find((place) => place.rental && place.district === 'Ropewalk')!
    state = goTo(state, flat.id)
    state.party.money = 300
    state = await turn(state, act({ verb: 'activity', item: 'rent' }))
    expect(state.rentals?.[flat.id]).toBeDefined()
    expect(state.party.money).toBe(300 - flat.rental!.weekly)
    state.actors.pc.needs!.energy = 10
    state = await turn(state, act({ verb: 'activity', item: 'sleep' }))
    expect(state.actors.pc.needs!.energy).toBeGreaterThan(90)
    // A week on: rent is taken; with no money, the home goes.
    state.party.money = 0
    state.clock = { day: state.rentals![flat.id].paidUntil, minute: 9 * 60 }
    state = await turn(state, act({ verb: 'wait' }))
    expect(state.rentals?.[flat.id]).toBeUndefined()
  })
})

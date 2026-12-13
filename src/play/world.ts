// The world turning around the party: heat, police stops and arrests, the
// factions' plans, experience and levels, shops, and the day-by-day journal.

import { foodOf } from '../content/activities'
import { changeNeeds, tasteEffect } from '../engine/needs'
import { FACTIONS, FACTION_PLAN_LENGTH } from '../content/factions'
import { SHOPS, TYPE_SHOPS, UNDER_THE_COUNTER, type Shop, type ShopItem } from '../content/shops'
import { placeActor, arriveParty } from '../engine/map'
import { leaveParty, type PartyEvent } from '../engine/party'
import { DisplayName, changeRel, learn, noteHistory } from '../engine/people'
import { nextFloat } from '../engine/rng'
import { advanceClock, buildNpc, markPresentMet, presentActors, uniqueId } from '../engine/state'
import { FACTION_IDS, type FactionId, type GameState } from '../engine/types'
import { HEAT_PATROL, districtHeat, gainXp, raiseHeat, shiftFaction } from '../engine/world'
import type { Play } from './play'
import { startFight } from './combat'
import { spec } from './resolve'

// --- The journal ---------------------------------------------------------------

/** Adds a line to today's journal entry. */
export function jot(play: Play, text: string): void {
  play.update((draft) => {
    const last = draft.journal[draft.journal.length - 1]
    if (last && last.day === draft.clock.day) last.text = `${last.text} ${text}`.trim()
    else draft.journal.push({ day: draft.clock.day, text })
  })
}

// --- Heat ------------------------------------------------------------------------

const EVENT_HEAT: Partial<Record<PartyEvent, number>> = { violence: 2, theft: 1, crime_job: 2, threat: 1, won_fight: 1 }

/** Raises heat for what the party did this turn. */
export function heatFromEvents(play: Play): void {
  const amount = [...new Set(play.events)].reduce((sum, event) => sum + (EVENT_HEAT[event] ?? 0), 0)
  if (!amount) return
  const before = districtHeat(play.state)
  let after = before
  play.update((draft) => {
    after = raiseHeat(draft, amount)
  })
  if (after !== before) {
    const district = play.state.locations[play.state.currentLocationId].district
    play.log({ kind: 'chips', chips: [{ tone: 'bad', text: `Heat in ${district}: ${after}/10` }] })
  }
}

/** Police stop the party when it arrives somewhere its heat is high. Returns true if they did. */
export function maybePoliceStop(play: Play): boolean {
  const state = play.state
  const district = state.locations[state.currentLocationId].district
  const flag = `patrol_${district.replace(/\W+/g, '_').toLowerCase()}_${state.clock.day}`
  if (districtHeat(state) < HEAT_PATROL || state.flags[flag] || state.combat || state.encounter) return false
  const ids: string[] = []
  play.update((draft) => {
    draft.flags[flag] = 1
    for (const [name, look] of [['Officer Brandt', 'a police officer in a wet raincoat'], ['Officer Lisle', 'a younger police officer with a radio']]) {
      const id = uniqueId('npc', name, (candidate) => candidate in draft.actors)
      const officer = buildNpc({
        name, role: 'police officer', description: `${look[0].toUpperCase()}${look.slice(1)}.`, wants: 'To bring you in.', tier: 'capable',
        strengths: ['grit', 'insight'], trained: ['perception', 'intimidation', 'firearms', 'athletics'], knack: null, attitude: -1, locationId: draft.currentLocationId,
      }, id)
      officer.look = look
      officer.known = false
      officer.weapon = 'pistol'
      draft.actors[id] = officer
      placeActor(draft, officer, draft.currentLocationId)
      ids.push(id)
    }
    draft.encounter = { kind: 'police', officers: ids }
  })
  play.narrate('Two police officers step into your path. "You. A word." One of them already has a hand on your arm. People are describing someone who looks a lot like you.')
  return true
}

function endEncounter(play: Play): void {
  play.update((draft) => {
    for (const id of draft.encounter?.officers ?? []) {
      draft.actors[id].locationId = null
      draft.actors[id].pos = null
    }
    draft.encounter = null
  })
}

/** Talking to the police during a stop: a good story sends them away, a bad one gets you arrested. */
export async function talkToPolice(play: Play, actorId: string, tone: string): Promise<void> {
  const skill = tone === 'lie' ? 'deception' : tone === 'threaten' ? 'intimidation' : 'persuasion'
  const result = await play.check(spec(actorId, skill, 'hard', 'Talk your way out of it', play.state.encounter!.officers[0]))
  if (result.success) {
    play.speech('Officer Brandt', '"Fine. But we\'ll be watching you."')
    endEncounter(play)
    play.update((draft) => {
      raiseHeat(draft, -2)
    })
    jot(play, 'The police stopped you, and you talked your way out of it.')
    return
  }
  play.speech('Officer Brandt', '"Nice try. Hands where I can see them."')
  arrest(play)
}

/** Running from a stop. */
export async function runFromPolice(play: Play, actorId: string): Promise<void> {
  const result = await play.check(spec(actorId, 'athletics', 'hard', 'Break free and run'))
  if (!result.success) {
    play.narrate('You make it three steps before you are on the wet ground with a knee in your back.')
    arrest(play)
    return
  }
  const here = play.state.locations[play.state.currentLocationId]
  endEncounter(play)
  play.update((draft) => {
    raiseHeat(draft, 1)
  })
  play.narrate('You twist free and run. Shouts behind you, then nothing.')
  jot(play, 'You ran from the police.')
  const exit = here.exits[0]
  if (exit) play.tool('travel', { location: exit })
}

/** A night in the cells and a fine. */
export function arrest(play: Play): void {
  const fine = Math.min(play.state.party.money, 50 + 20 * districtHeat(play.state))
  const district = play.state.locations[play.state.currentLocationId].district
  endEncounter(play)
  play.update((draft) => {
    draft.combat = null
    const minutes = ((24 * 60 + 8 * 60) - draft.clock.minute) % (24 * 60) || 24 * 60
    advanceClock(draft, minutes)
    draft.party.money -= fine
    draft.heat[district] = 2
    draft.currentLocationId = draft.locations.loc_clocktower_square ? 'loc_clocktower_square' : draft.currentLocationId
    draft.locations[draft.currentLocationId].visited = true
    arriveParty(draft, null)
    markPresentMet(draft)
  })
  play.narrate(`A night in a holding cell that smells of bleach. In the morning a magistrate fines you $${fine} and lets you go on the courthouse steps.`)
  if (fine) play.log({ kind: 'chips', chips: [{ tone: 'bad', text: `−$${fine} fine` }] })
  play.tool('record_fact', { subject: 'Police', fact: `${play.state.actors[play.state.playerId].name} was arrested on day ${play.state.clock.day - 1} and fined $${fine}.` })
  jot(play, `You were arrested and spent the night in a cell. The fine was $${fine}.`)
}

// --- Factions --------------------------------------------------------------------

/** A faction's view of the party moves, with a chip. */
export function factionShift(play: Play, faction: FactionId, step: number, why: string): void {
  let moved = 0
  play.update((draft) => {
    moved = shiftFaction(draft, faction, step)
  })
  if (moved) play.log({ kind: 'chips', chips: [{ tone: moved > 0 ? 'good' : 'bad', text: `${FACTIONS[faction].name} ${moved > 0 ? 'like' : 'dislike'} that ${why}` }] })
}

/** Each new day: heat cools, and the factions' plans move on. */
export function dailyTick(play: Play): void {
  const day = play.state.clock.day
  const last = play.state.flags.tick_day ?? 1
  if (day <= last) return
  const rumours: string[] = []
  play.update((draft) => {
    draft.flags.tick_day = day
    for (let passed = last; passed < day; passed++) {
      for (const district of Object.keys(draft.heat)) draft.heat[district] = Math.max(0, draft.heat[district] - 1)
      for (const id of FACTION_IDS) {
        const faction = draft.factions[id]
        if (faction.clock >= FACTION_PLAN_LENGTH || nextFloat(draft.rng) > 0.6) continue
        faction.clock += 1
        const rumour = FACTIONS[id].rumours[faction.clock]
        if (rumour) rumours.push(rumour)
      }
    }
  })
  betrayal(play)
  for (const rumour of rumours) {
    play.narrate(`Word on the street: ${rumour}`)
    play.tool('record_fact', { subject: 'Rumour', fact: rumour })
    jot(play, `Word on the street: ${rumour}`)
  }
}

// --- Experience ------------------------------------------------------------------

export function giveXp(play: Play, amount: number): void {
  let gained: number[] = []
  play.update((draft) => {
    gained = gainXp(draft, amount)
  })
  for (const level of gained) {
    play.log({ kind: 'chips', chips: [{ tone: 'good', text: `Level ${level}! Choose a new talent on your character sheet.` }] })
    jot(play, `You reached level ${level}.`)
  }
}

// --- Shops -----------------------------------------------------------------------

/** What can be bought here, including from a criminal who trusts the party. */
/** The shop of a place: its own, or its kind of building's. */
export function shopOf(state: GameState, locationId = state.currentLocationId): Shop | null {
  const location = state.locations[locationId]
  return SHOPS[locationId] ?? (location?.building ? TYPE_SHOPS[location.building.type] ?? null : null)
}

/** Where you buy here: the stand (a counter, cart or stall), or the staff at work. */
export function sellersHere(state: GameState): { standId: string | null; staffIds: string[] } {
  const shop = shopOf(state)
  if (!shop) return { standId: null, staffIds: [] }
  const here = state.locations[state.currentLocationId]
  const stand = shop.stand ? here.objects.find((object) => shop.stand!.test(object.name)) : undefined
  const staffIds = presentActors(state).filter((actor) => actor.persona?.workId === here.id || (here.id === 'loc_stopped_clock' && /owner|bartender/i.test(actor.role))).map((actor) => actor.id)
  return { standId: stand?.id ?? null, staffIds: stand ? [] : staffIds }
}

/** Everything on sale here, including what a friendly criminal sells under the counter. */
export function shopHere(state: GameState): ShopItem[] {
  const items = [...(shopOf(state)?.items ?? [])]
  const dealer = presentActors(state).find((actor) => actor.persona?.standing === 'criminal' && actor.attitude >= 1)
  if (dealer) items.push(...UNDER_THE_COUNTER)
  return items
}

/**
 * Pocketing something from a stand. Easy when nobody is watching; against
 * whoever is, a hard one. Caught, the owner turns on you, and a tough one fights.
 */
export async function stealFromStand(play: Play, actorId: string, standName: string): Promise<void> {
  const items = (shopOf(play.state)?.items ?? []).filter((item) => item.price <= 50)
  if (!items.length) return play.system('There is nothing here worth pocketing.')
  const watchers = presentActors(play.state).filter((actor) => actor.kind === 'npc' && actor.attitude > -2)
  const watcher = watchers.sort((a, b) => (b.attributes.insight + (b.trained.includes('perception') ? 2 : 0)) - (a.attributes.insight + (a.trained.includes('perception') ? 2 : 0)))[0]
  const result = await play.check(spec(actorId, 'sleight_of_hand', watcher ? 'hard' : 'easy', `Pocket something from the ${standName.toLowerCase()}${watcher ? ` while ${DisplayName(watcher)} is watching` : ''}`, watcher?.id ?? null))
  play.note('theft')
  if (result.success) {
    const item = items[play.state.nextLogId % items.length]
    play.narrate(`Nobody sees your hand move. ${item.name}, yours.`)
    play.tool('give_item', { name: item.name, description: item.description, quantity: 1 })
    return
  }
  if (!watcher) {
    play.narrate('You fumble it and leave empty-handed, heart going.')
    return
  }
  play.narrate(`${DisplayName(watcher)} catches your wrist. "Put it back."`)
  play.update((draft) => {
    changeRel(draft.actors[watcher.id], 'personal', -15)
    changeRel(draft.actors[watcher.id], 'business', -10)
  })
  const tough = watcher.persona?.standing === 'criminal' || watcher.persona?.profile?.traits.includes('violent')
  if (tough && result.grade === 'critical_failure') {
    play.narrate(`${DisplayName(watcher)} doesn't wait for an apology.`)
    startFight(play, [watcher.id], actorId)
  }
}

export function buy(play: Play, itemName: string | undefined): void {
  const items = shopHere(play.state)
  if (!items.length) return play.system('Nobody is selling anything here.')
  const key = (itemName ?? '').toLowerCase()
  const item = items.find((entry) => entry.name.toLowerCase() === key) ?? items.find((entry) => key && (entry.name.toLowerCase().includes(key) || key.includes(entry.name.toLowerCase())))
  if (!item) return play.system(`For sale here: ${items.map((entry) => `${entry.name} $${entry.price}`).join(', ')}.`)
  if (play.state.party.money < item.price) return play.system(`${item.name} costs $${item.price}. You have $${play.state.party.money}.`)
  play.tool('change_money', { direction: 'lose', amount: item.price, reason: item.name })
  const eaten = foodOf(item)
  if (item.heal || Object.keys(eaten).length) {
    play.update((draft) => {
      for (const id of draft.party.memberIds) {
        const member = draft.actors[id]
        member.hp = Math.min(member.maxHp, member.hp + (item.heal ?? 0))
      }
      const player = draft.actors[draft.playerId]
      const meal = (eaten.food ?? 0) >= 20 ? tasteEffect(player, ['food'], 30).fun : 0
      changeNeeds(player, { ...eaten, fun: (eaten.fun ?? 0) + meal })
    })
    play.narrate(`You have the ${item.name.toLowerCase()}. ${item.description}`)
    return
  }
  const dealer = UNDER_THE_COUNTER.includes(item) ? presentActors(play.state).find((actor) => actor.persona?.standing === 'criminal' && actor.attitude >= 1) : undefined
  if (dealer) play.speech(DisplayName(dealer), '"You didn\'t get this from me."')
  play.tool('give_item', { name: item.name, description: item.description, quantity: item.quantity ?? 1 })
}

// --- The friend who isn't --------------------------------------------------------------

/**
 * A treacherous person who has won the party's trust may, on any new day, rob
 * them and vanish for a few days. It is the first time the player learns what
 * they really are.
 */
function betrayal(play: Play): void {
  if (play.state.party.money < 80) return
  const traitor = Object.values(play.state.actors).find((actor) =>
    actor.persona?.profile?.traits.includes('treacherous') && (actor.persona.rel?.personal ?? 0) >= 65 &&
    !actor.persona.known?.traits.includes('treacherous') && actor.hp > 0)
  if (!traitor) return
  let roll = 1
  play.update((draft) => {
    roll = nextFloat(draft.rng)
  })
  if (roll > 0.35) return
  const taken = Math.round(play.state.party.money * 0.6)
  play.update((draft) => {
    const actor = draft.actors[traitor.id]
    draft.party.money -= taken
    if (draft.party.memberIds.includes(actor.id)) leaveParty(draft, actor.id, true)
    actor.locationId = null
    actor.pos = null
    draft.flags[`gone_${actor.id}`] = draft.clock.day + 2
    learn(actor, 'treacherous')
    changeRel(actor, 'personal', -100)
    noteHistory(actor, draft.clock.day, `Took $${taken} from you and disappeared.`)
  })
  play.narrate(`Your money is gone: $${taken}, from the place only ${traitor.name} saw you keep it. ${traitor.name}'s phone goes straight to voicemail. Nobody has seen ${traitor.name} since last night.`)
  play.log({ kind: 'chips', chips: [{ tone: 'bad', text: `−$${taken}` }, { tone: 'bad', text: `${traitor.name} is treacherous` }] })
  play.tool('record_fact', { subject: traitor.name, fact: `${traitor.name} robbed you of $${taken} and vanished.` })
  jot(play, `${traitor.name} robbed you and vanished.`)
}

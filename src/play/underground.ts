// The city after dark (content/underground.ts) and the property market: what
// happens when you fight in the pit, sit down to cards, race, run a package,
// break in, or work a door. Also muggings on night streets, and buying, letting
// and selling homes. Every outcome is worked out here; the AI never decides.

import { NIGHT_ACTIVITIES, FIGHTER_NAMES, type NightActivity } from '../content/underground'
import { weekdayIndex, WEEKDAYS } from '../engine/calendar'
import { placeActor } from '../engine/map'
import { nextFloat } from '../engine/rng'
import { advanceClock, buildNpc, uniqueId } from '../engine/state'
import { raiseHeat } from '../engine/world'
import type { DifficultyId } from '../engine/rules'
import type { NpcTier } from '../engine/state'
import type { CheckSpec, GameState, SkillId, WeaponId } from '../engine/types'
import type { Play } from './play'
import { startFight } from './combat'
import { arrest, factionShift, giveXp, jot, maybePoliceStop } from './world'

function check(actorId: string, skill: SkillId, difficulty: DifficultyId, reason: string): CheckSpec {
  return { actorId, skill, difficulty, advantage: 'none', targetId: null, helperId: null, reason }
}

/** A roll of the world's dice, 0 to 1. */
export function chance(play: Play): number {
  let value = 0
  play.update((draft) => {
    value = nextFloat(draft.rng)
  })
  return value
}

function inHours(hours: [number, number], minute: number): boolean {
  const hour = Math.floor(minute / 60)
  const [from, to] = hours
  return from < to ? hour >= from && hour < to : hour >= from || hour < to
}

/** The night's weekday: after midnight it still counts as the evening before. */
function nightWeekday(state: GameState): number {
  const day = state.clock.minute < 6 * 60 ? state.clock.day - 1 : state.clock.day
  return weekdayIndex(day)
}

export function runningNow(state: GameState, activity: NightActivity): boolean {
  if (!inHours(activity.hours, state.clock.minute)) return false
  return !activity.days || activity.days.includes(nightWeekday(state))
}

/** Someone in the criminal world who likes you enough to say you're all right, or the street sense to need nobody. */
export function vouched(state: GameState): string | null {
  const me = state.actors[state.playerId]
  if (me.trained.includes('streetwise')) return 'your own street sense'
  const friend = Object.values(state.actors).find((actor) =>
    actor.kind === 'npc' && actor.persona?.standing === 'criminal' && (actor.persona.rel?.personal ?? 0) >= 70 && actor.persona.talks >= 2 && actor.hp > 0)
  return friend ? friend.name : null
}

export function hoursLabel(activity: NightActivity): string {
  const hour = (h: number) => (h === 0 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h}am` : `${h - 12}pm`)
  const days = activity.days ? activity.days.map((day) => WEEKDAYS[day].slice(0, 3)).join(', ') + ', ' : ''
  return `${days}${hour(activity.hours[0])} to ${hour(activity.hours[1])}`
}

/**
 * What the night offers here. Legal things always show (greyed out of hours).
 * Illegal ones only show while they are running; without someone to vouch for
 * you they show shut, with a hint of what it would take.
 */
export function nightHere(state: GameState): { activity: NightActivity; blocked?: string }[] {
  const here = state.locations[state.currentLocationId]
  const type = here.building?.type
  const out: { activity: NightActivity; blocked?: string }[] = []
  for (const activity of NIGHT_ACTIVITIES) {
    const fits = (type && activity.at.types?.includes(type)) || activity.at.places?.includes(here.id)
    if (!fits) continue
    const live = runningNow(state, activity)
    if (activity.illegal && !live) continue
    let blocked: string | undefined
    if (!live) blocked = `Only ${hoursLabel(activity)}.`
    else if (activity.vouch && !vouched(state)) blocked = 'Something is going on in the back, and nobody lets a stranger near it. Someone from that world has to vouch for you (a criminal friend), or train Streetwise.'
    else if (activity.id === 'boxing_bout' && state.flags[`bout_${state.clock.day}`]) blocked = 'You already fought in today\'s tournament.'
    else if (activity.id === 'pit_fight' && state.flags[`pit_${state.clock.day}`]) blocked = 'One fight a night. Come back tomorrow.'
    else if (state.party.money < activity.cost) blocked = `It costs $${activity.cost}.`
    out.push({ activity, ...(blocked ? { blocked } : {}) })
  }
  return out
}

/** Somebody made for one night: an opponent, a mugger, a drunk at the door. */
function spawn(play: Play, entries: { name: string; look: string; role: string; tier: NpcTier; weapon: WeaponId; known?: boolean }[]): string[] {
  const ids: string[] = []
  play.update((draft) => {
    for (const entry of entries) {
      const id = uniqueId('npc', entry.name, (candidate) => candidate in draft.actors)
      const npc = buildNpc({
        name: entry.name, role: entry.role, description: `${entry.look[0].toUpperCase()}${entry.look.slice(1)}.`, wants: 'To win.', tier: entry.tier,
        strengths: ['brawn', 'grit'], trained: ['brawl', 'athletics'], knack: null, attitude: -1, locationId: draft.currentLocationId,
      }, id)
      npc.look = entry.look
      npc.known = entry.known ?? false
      npc.weapon = entry.weapon
      draft.actors[id] = npc
      placeActor(draft, npc, draft.currentLocationId)
      ids.push(id)
    }
  })
  return ids
}

function pay(play: Play, amount: number, reason: string): void {
  if (amount > 0) play.tool('change_money', { direction: 'gain', amount, reason })
}

function pick<T>(play: Play, list: T[]): T {
  return list[Math.floor(chance(play) * list.length)]
}

/** A fight with a purse on it. */
function bout(play: Play, kind: 'pit' | 'bout' | 'job', prize: number, label: string, opponents: string[]): void {
  play.update((draft) => {
    draft.bout = { kind, prize, opponents, label }
  })
  startFight(play, opponents, play.state.playerId)
}

export async function doNight(play: Play, activity: NightActivity): Promise<void> {
  const me = play.state.playerId
  if (activity.cost) play.tool('change_money', { direction: 'lose', amount: activity.cost, reason: activity.label })
  switch (activity.special) {
    case 'pit': {
      const wins = play.state.flags.pit_wins ?? 0
      const tier: NpcTier = wins >= 4 ? 'dangerous' : wins >= 1 ? 'capable' : 'minor'
      const prize = activity.money + 100 * Math.min(wins, 5)
      play.update((draft) => {
        draft.flags[`pit_${draft.clock.day}`] = 1
      })
      const name = pick(play, FIGHTER_NAMES)
      play.narrate(`A ring of pallets, a single bulb and forty people shouting. Your opponent is ${name}. The purse is $${prize}.`)
      bout(play, 'pit', prize, 'the pit', spawn(play, [{ name, look: 'a fighter with taped fists and a flattened nose', role: 'pit fighter', tier, weapon: 'fists', known: true }]))
      return
    }
    case 'bout': {
      play.update((draft) => {
        draft.flags[`bout_${draft.clock.day}`] = 1
      })
      const name = pick(play, FIGHTER_NAMES)
      play.narrate(`Gloves on, a referee, a crowd on folding chairs. Your opponent is ${name}. $${activity.money} to the winner.`)
      bout(play, 'bout', activity.money, 'the tournament', spawn(play, [{ name, look: 'a boxer in a club vest, bouncing on their toes', role: 'boxer', tier: 'capable', weapon: 'fists', known: true }]))
      return
    }
    case 'poker': {
      const result = await play.check(check(me, 'deception', 'hard', 'Read the table, hide your hand'))
      play.update((draft) => advanceClock(draft, activity.minutes))
      if (result.grade === 'critical_success') {
        pay(play, activity.cost * 5, 'A big pot')
        play.narrate('You sit on a full house for an hour and then take the biggest pot of the night. Nobody at the table likes you now.')
      } else if (result.success) {
        pay(play, activity.cost * 2, 'Poker winnings')
        play.narrate('Two hours, a few good reads, and you walk away up.')
      } else {
        play.narrate('The cards were cold and the man in the hat was not. Your buy-in stays on the table.')
      }
      if (chance(play) < 0.15) {
        play.update((draft) => {
          raiseHeat(draft, 1)
        })
      }
      return
    }
    case 'race': {
      const result = await play.check(check(me, 'driving', 'hard', 'Win the race on the port road'))
      play.update((draft) => advanceClock(draft, activity.minutes))
      if (result.success) {
        pay(play, activity.money, 'Race winnings')
        play.narrate('Headlights, the long bend by the cranes, and you cross the line first. The pot is yours.')
        giveXp(play, 1)
      } else if (result.grade === 'critical_failure') {
        play.tool('apply_effect', { actor: me, effect: 'damage', impact: 'solid', reason: 'Crash' })
        play.update((draft) => {
          raiseHeat(draft, 2)
        })
        play.narrate('The back end goes on the wet cobbles. Glass, a lamp post, sirens in the distance. You run.')
      } else {
        play.narrate('You lose by a car\'s length. Your stake goes to someone with a better engine.')
      }
      return
    }
    case 'courier': {
      const result = await play.check(check(me, 'stealth', 'moderate', 'Get the package across town unseen'))
      play.update((draft) => advanceClock(draft, activity.minutes))
      if (result.success) {
        pay(play, activity.money, 'Courier run')
        factionShift(play, 'tallymen', 1, 'You ran a package for them')
        play.narrate('Two buses, a long walk, a door that opens before you knock. An envelope of cash comes back the other way.')
        jot(play, 'You ran a package across town for the Tallymen.')
        return
      }
      play.narrate('A patrol car slows beside you. The package suddenly weighs a ton.')
      play.update((draft) => {
        raiseHeat(draft, 4)
      })
      if (!maybePoliceStop(play)) arrest(play)
      return
    }
    case 'debt': {
      const debtor = pick(play, ['Benny Ash', 'Carla Voss', 'Old Pruitt', 'Dez Moreno'])
      const result = await play.check(check(me, 'intimidation', 'moderate', `Make ${debtor} pay`))
      play.update((draft) => {
        advanceClock(draft, 30)
        raiseHeat(draft, 1)
      })
      if (result.success) {
        pay(play, activity.money, 'Debt collected')
        factionShift(play, 'tallymen', 1, 'You collected for them')
        play.narrate(`${debtor} counts it out with shaking hands. The Tallymen will be pleased.`)
        jot(play, `You collected a debt from ${debtor} for the Tallymen.`)
        return
      }
      play.narrate(`${debtor} laughs, and then picks up a bat.`)
      bout(play, 'job', activity.money, 'the debt', spawn(play, [{ name: debtor, look: 'someone who owes money and is done being scared', role: 'debtor', tier: 'minor', weapon: 'bat', known: true }]))
      return
    }
    case 'burglary': {
      const sneak = await play.check(check(me, 'stealth', 'hard', 'Get in without waking anyone'))
      play.update((draft) => advanceClock(draft, activity.minutes))
      if (!sneak.success) {
        play.narrate('A light goes on upstairs. A dog. Then a siren, closer than it should be.')
        play.update((draft) => {
          raiseHeat(draft, 5)
        })
        if (!maybePoliceStop(play)) arrest(play)
        return
      }
      const hands = await play.check(check(me, 'sleight_of_hand', 'moderate', 'Find the good stuff and get out'))
      const haul = hands.grade === 'critical_success' ? activity.money * 2 : hands.success ? activity.money : Math.round(activity.money / 4)
      pay(play, haul, 'What you fenced')
      if (hands.success) play.tool('give_item', { name: 'Gold watch', description: 'Heavy, engraved to someone else.', quantity: 1 })
      play.update((draft) => {
        raiseHeat(draft, 2)
      })
      play.narrate(hands.success ? 'Drawers, a jewellery box, a safe left open. You are out of the window before the clock strikes.' : 'You panic, grab what is nearest and run. Not much, but nobody saw you.')
      jot(play, 'You broke into a house on Corvin Park.')
      return
    }
    case 'door':
    case 'security': {
      const trouble = chance(play) < 0.3
      if (!trouble) {
        play.update((draft) => advanceClock(draft, activity.minutes))
        pay(play, activity.money, activity.label)
        play.narrate(activity.special === 'door' ? 'Four hours of IDs, a couple of drunks turned away politely. Easy money.' : 'Six hours of torchlight and rain. Nothing moves but the rats. You get paid.')
        return
      }
      play.update((draft) => advanceClock(draft, Math.round(activity.minutes / 2)))
      if (activity.special === 'door') {
        play.narrate('Two men who were refused come back, and they did not come back to talk.')
        bout(play, 'job', activity.money + 30, 'the door', spawn(play, [
          { name: 'A drunk in a suit', look: 'a drunk man in a torn suit', role: 'troublemaker', tier: 'minor', weapon: 'fists' },
          { name: 'His friend', look: 'his bigger, angrier friend', role: 'troublemaker', tier: 'minor', weapon: 'fists' },
        ]))
      } else {
        play.narrate('Bolt cutters on the yard fence. Two figures, and one of them has a knife.')
        bout(play, 'job', activity.money + 40, 'the yard', spawn(play, [
          { name: 'A thief', look: 'a thief in a dark hoodie', role: 'thief', tier: 'minor', weapon: 'knife' },
          { name: 'A lookout', look: 'a nervous lookout', role: 'thief', tier: 'minor', weapon: 'fists' },
        ]))
      }
    }
  }
}

// --- Fights with stakes ----------------------------------------------------------

/** The fight is won: the purse, a reputation. Returns true if this was a bout (so nobody watching minds). */
export function boutWon(play: Play): boolean {
  const stakes = play.state.bout
  if (!stakes) return false
  clearBout(play)
  pay(play, stakes.prize, `Won ${stakes.label}`)
  if (stakes.kind === 'pit') {
    play.update((draft) => {
      draft.flags.pit_wins = (draft.flags.pit_wins ?? 0) + 1
    })
    play.narrate(`The crowd roars. Someone presses $${stakes.prize} into your taped hand.`)
    jot(play, `You won a fight in the pit ($${stakes.prize}).`)
  } else if (stakes.kind === 'bout') {
    play.narrate(`The referee lifts your arm. $${stakes.prize} and a cheap trophy.`)
    jot(play, `You won the boxing tournament ($${stakes.prize}).`)
  } else {
    play.narrate('Done. You get paid, with a little extra for the trouble.')
  }
  return true
}

/** The fight is lost: no purse, bruises, but nobody robs you. Returns true if this was a bout. */
export function boutLost(play: Play): boolean {
  const stakes = play.state.bout
  if (!stakes) return false
  clearBout(play)
  play.update((draft) => {
    draft.combat = null
    advanceClock(draft, 60)
    for (const id of draft.party.memberIds) {
      const member = draft.actors[id]
      member.hp = Math.max(1, Math.ceil(member.maxHp / 3))
      member.conditions = []
    }
  })
  play.narrate(stakes.kind === 'job'
    ? 'You come round on the ground with someone splashing water on your face. No pay tonight.'
    : 'You come round on a bench with a towel on your face. Someone says you went down like a sack of coal. No purse.')
  jot(play, `You lost ${stakes.label}.`)
  return true
}

/** Takes away the people made for the fight. */
export function clearBout(play: Play): void {
  play.update((draft) => {
    for (const id of draft.bout?.opponents ?? []) {
      if (draft.actors[id]) {
        draft.actors[id].locationId = null
        draft.actors[id].pos = null
      }
    }
    draft.bout = null
  })
}

// --- Night streets ------------------------------------------------------------------

/** How likely a mugging is, alone on a street here after nine at night. */
export const MUGGING_RISK: Record<string, number> = {
  Ropewalk: 0.25, 'Saltmarsh Flats': 0.25, 'Lantern Row': 0.15, 'The Narrows': 0.1, 'Meridian Hill': 0.08, Glasshouse: 0.03,
}

/** Alone on a street at night, you might meet someone who wants your wallet. Returns true if you did. */
export function maybeMugging(play: Play, force = false): boolean {
  const state = play.state
  const here = state.locations[state.currentLocationId]
  const hour = Math.floor(state.clock.minute / 60)
  const night = hour >= 21 || hour < 5
  const flag = `mugged_${here.id}_${state.clock.day}`
  if (!force && (!here.grid || !night || state.party.memberIds.length > 1 || state.combat || state.encounter || state.flags[flag])) return false
  if (!force && chance(play) >= (MUGGING_RISK[here.district] ?? 0.1)) return false
  const two = chance(play) < 0.4
  const ids = spawn(play, [
    { name: 'A mugger', look: 'a man in a hood with a knife held low', role: 'mugger', tier: 'minor', weapon: 'knife' },
    ...(two ? [{ name: 'A second mugger', look: 'a wiry woman blocking the way back', role: 'mugger', tier: 'minor' as NpcTier, weapon: 'fists' as WeaponId }] : []),
  ])
  play.update((draft) => {
    draft.flags[flag] = 1
    draft.encounter = { kind: 'mugging', officers: ids }
  })
  play.narrate(`A shape steps out of a doorway${two ? ', and another behind you' : ''}. A blade catches the streetlight. "Wallet. Phone. Now."`)
  return true
}

function endMugging(play: Play): void {
  play.update((draft) => {
    for (const id of draft.encounter?.officers ?? []) {
      draft.actors[id].locationId = null
      draft.actors[id].pos = null
    }
    draft.encounter = null
  })
}

/** What you do when held up. Returns true if handled. */
export async function muggingStop(play: Play, actorId: string, intent: { kind: string; verb?: string; tone?: string; target?: string }): Promise<boolean> {
  const muggers = play.state.encounter!.officers
  if (intent.kind === 'question' || intent.kind === 'unclear') return false
  if (intent.kind === 'say') {
    const skill: SkillId = intent.tone === 'threaten' ? 'intimidation' : intent.tone === 'lie' ? 'deception' : 'persuasion'
    const result = await play.check(check(actorId, skill, 'moderate', skill === 'intimidation' ? 'Scare them off' : 'Talk them down'))
    if (result.success) {
      play.narrate(skill === 'intimidation' ? 'Something in your face makes them think twice. They melt back into the dark.' : 'They hesitate, swear, and decide you are more trouble than you are worth.')
      endMugging(play)
      return true
    }
    play.narrate('"Wrong answer."')
    fightMuggers(play, actorId, muggers)
    return true
  }
  if (intent.kind === 'action' && intent.verb === 'comply') {
    const lost = Math.floor(play.state.party.money / 2)
    if (lost) play.tool('change_money', { direction: 'lose', amount: lost, reason: 'Mugged' })
    play.narrate(lost ? `You hand it over. They take $${lost} and are gone.` : 'You turn out empty pockets. They curse you and leave.')
    jot(play, lost ? `You were mugged on ${play.state.locations[play.state.currentLocationId].name} and lost $${lost}.` : 'Muggers stopped you, but you had nothing on you.')
    endMugging(play)
    return true
  }
  if (intent.kind === 'action' && (intent.verb === 'flee' || intent.verb === 'go')) {
    const result = await play.check(check(actorId, 'athletics', 'moderate', 'Outrun them'))
    if (result.success) {
      play.narrate('You run, and you are faster. Footsteps behind you give up after a block.')
      endMugging(play)
      return true
    }
    play.narrate('A hand grabs your collar.')
    fightMuggers(play, actorId, muggers)
    return true
  }
  if (intent.kind === 'action' && intent.verb === 'attack') {
    fightMuggers(play, actorId, muggers)
    return true
  }
  play.system('They want your money: hand it over, talk them down, run, or fight.')
  return true
}

function fightMuggers(play: Play, actorId: string, muggers: string[]): void {
  play.update((draft) => {
    draft.encounter = null
    draft.bout = { kind: 'job', prize: 0, opponents: muggers, label: 'the muggers' }
  })
  startFight(play, muggers, actorId)
}

// --- Property ----------------------------------------------------------------------

export const PRICE_WEEKS = 90
export const LET_SHARE = 0.9
export const SALE_SHARE = 0.9

export function homePrice(weekly: number): number {
  return weekly * PRICE_WEEKS
}

/** Buy the home you are standing in. */
export function buyHome(play: Play): void {
  const here = play.state.locations[play.state.currentLocationId]
  const price = homePrice(here.rental?.weekly ?? 0)
  play.update((draft) => {
    draft.party.money -= price
    if (draft.rentals) delete draft.rentals[here.id]
    draft.owned = { ...(draft.owned ?? {}), [here.id]: { price, letOut: false, nextIncome: draft.clock.day + 7 } }
  })
  play.log({ kind: 'chips', chips: [{ tone: 'bad', text: `−$${price}` }, { tone: 'good', text: `You own ${here.name}` }] })
  play.narrate(`A lawyer's office, a pen that costs more than your shoes, and ${here.name} is yours outright. No more rent, ever.`)
  jot(play, `You bought ${here.name} for $${price}.`)
}

/** Let your home to a tenant, or take it back to live in. */
export function letHome(play: Play, letOut: boolean): void {
  const here = play.state.locations[play.state.currentLocationId]
  play.update((draft) => {
    const own = draft.owned![here.id]
    own.letOut = letOut
    own.nextIncome = draft.clock.day + 7
  })
  const weekly = Math.round((here.rental?.weekly ?? 0) * LET_SHARE)
  play.narrate(letOut ? `An agent finds a tenant within the day. $${weekly} a week will come in every week, after the agent's cut.` : 'You give the tenant notice, and the place is yours to live in again.')
}

export function sellHome(play: Play): void {
  const here = play.state.locations[play.state.currentLocationId]
  const own = play.state.owned![here.id]
  const value = Math.round(own.price * SALE_SHARE)
  play.update((draft) => {
    draft.party.money += value
    delete draft.owned![here.id]
  })
  play.log({ kind: 'chips', chips: [{ tone: 'good', text: `+$${value}` }] })
  play.narrate(`Sold. $${value} after the agent and the lawyers take their bite.`)
  jot(play, `You sold ${here.name} for $${value}.`)
}

/** Rent from your tenants, every week. */
export function collectRents(play: Play): void {
  for (const [id, own] of Object.entries(play.state.owned ?? {})) {
    if (!own.letOut || play.state.clock.day < own.nextIncome) continue
    const place = play.state.locations[id]
    const weekly = Math.round((place.rental?.weekly ?? 0) * LET_SHARE)
    play.update((draft) => {
      draft.party.money += weekly
      draft.owned![id].nextIncome += 7
    })
    play.log({ kind: 'chips', chips: [{ tone: 'good', text: `+$${weekly} rent from ${place.name}` }] })
  }
}

/** Is a place open to you now because the night has something on there? */
export function nightOpen(state: GameState, locationId: string): boolean {
  const place = state.locations[locationId]
  const type = place?.building?.type
  return NIGHT_ACTIVITIES.some((activity) =>
    ((type && activity.at.types?.includes(type)) || activity.at.places?.includes(locationId)) && runningNow(state, activity) && (!activity.vouch || !!vouched(state)))
}


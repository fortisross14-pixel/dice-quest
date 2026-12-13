// Plays out fights: the player's moves and attacks (rolled in front of them),
// the enemies' turns (decided by code, never the AI), nerve, and the ending.

import {
  SPEED, WEAPONS, activeEnemies, activeParty, advanceTurn, approachForAttack, attackBonus, currentFighter,
  defenseOf, inReach, isPartyTurn, nearestExit, nextTo, openCombat, reachable, weaponOf,
} from '../engine/combat'
import { arriveParty, distance, key, placeActor } from '../engine/map'
import { DisplayName, displayName, setAttitude } from '../engine/people'
import { rollDice, rollDie } from '../engine/rng'
import { proficiencyBonus } from '../engine/rules'
import { advanceClock, buildNpc, markPresentMet, pushChips, pushLog, uniqueId } from '../engine/state'
import type { Actor, CheckResult, GameState, Point } from '../engine/types'
import type { Play } from './play'
import { giveXp, jot } from './world'
import { boutLost, boutWon, clearBout } from './underground'
import { XP } from '../engine/world'

export type CombatAction =
  | { type: 'move'; to: Point }
  | { type: 'attack'; target: string }
  | { type: 'hunker' }
  | { type: 'flee' }
  | { type: 'end' }

const HIT_LINES = {
  melee: ['{a} lands a hit on {t}.', '{a} catches {t} hard.', '{t} doesn\'t get out of the way in time.'],
  ranged: ['The shot hits {t}.', '{a} fires. {t} staggers.'],
  miss: ['{a} swings and misses {t}.', '{t} twists away from {a}.', '{a} misses.'],
  crit: ['{a} hits {t} with everything. It lands perfectly.'],
}

function line(play: Play, list: string[], a: Actor, t: Actor): string {
  return play.line(list, { a: DisplayName(a), t: displayName(t) }).replace(/^./, (c) => c.toUpperCase())
}

/** Starts a fight. The one who started it acts first. */
export function startFight(play: Play, enemies: string[], startedBy: string): void {
  let rolls: { id: string; roll: number }[] = []
  play.update((draft) => {
    ({ rolls } = openCombat(draft, enemies, startedBy))
    for (const id of enemies) {
      const enemy = draft.actors[id]
      if (enemy.attitude > -2) setAttitude(enemy, -2)
    }
  })
  const names = rolls.map((entry) => `${entry.id === play.state.playerId ? 'You' : DisplayName(play.state.actors[entry.id])} ${entry.roll}`)
  play.log({ kind: 'system', text: `Fight! Initiative: ${names.join(', ')}.` })
}

async function attack(play: Play, attackerId: string, targetId: string): Promise<void> {
  const attacker = play.state.actors[attackerId]
  const target = play.state.actors[targetId]
  const weapon = WEAPONS[weaponOf(play.state, attacker)]
  const defense = defenseOf(play.state, target, attacker)
  const party = play.state.party.memberIds.includes(attackerId)
  const spec = {
    actorId: attackerId, skill: weapon.skill, difficulty: 'moderate' as const, advantage: 'none' as const,
    targetId, helperId: null, reason: `${weapon.name === 'fists' ? 'Hit' : `Attack with the ${weapon.name}`} ${displayName(target)}`,
    target: { number: defense.value, label: defense.cover ? `Defense (cover +${defense.cover})` : 'Defense' },
  }
  let result: CheckResult
  if (party) {
    result = await play.check(spec)
  } else {
    // Enemies roll on their own; the roll is shown in the story.
    const die = (() => {
      let value = 0
      play.update((draft) => {
        value = rollDie(draft.rng, 20)
      })
      return value
    })()
    const bonus = attackBonus(play.state, attacker)
    const total = die + bonus
    const success = die === 20 || (die !== 1 && total >= defense.value)
    result = {
      spec, actorName: DisplayName(attacker), skillName: weapon.name === 'fists' ? 'Brawl' : `${weapon.name[0].toUpperCase()}${weapon.name.slice(1)}`,
      difficultyName: spec.target.label, target: defense.value,
      parts: [{ label: 'Attack', value: bonus }], bonus, dice: [die], die, total,
      grade: die === 20 ? 'critical_success' : success ? 'success' : die === 1 ? 'critical_failure' : 'failure', success,
    }
    play.log({ kind: 'roll', result })
  }
  if (!result.success) {
    play.narrate(line(play, HIT_LINES.miss, attacker, target))
    return
  }
  let damage = 0
  play.update((draft) => {
    damage = rollDice(draft.rng, weapon.count * (result.grade === 'critical_success' ? 2 : 1), weapon.sides)
    const hit = draft.actors[targetId]
    hit.hp = Math.max(0, hit.hp - damage)
    if (hit.hp === 0 && !hit.conditions.includes('downed')) hit.conditions.push('downed')
    pushChips(draft, [{ tone: party ? 'good' : 'bad', text: `${DisplayName(hit)} −${damage} health${hit.hp === 0 ? ' · down' : ''}` }])
  })
  play.narrate(line(play, result.grade === 'critical_success' ? HIT_LINES.crit : weapon.range > 1 ? HIT_LINES.ranged : HIT_LINES.melee, attacker, target))
  const hurt = play.state.actors[targetId]
  if (hurt.hp === 0) {
    play.narrate(party ? `${DisplayName(hurt)} goes down and stays down.` : `${DisplayName(hurt)} ${hurt.id === play.state.playerId ? 'go' : 'goes'} down.`)
  } else if (!party) {
    // the party does not test its nerve
  } else {
    nerve(play, targetId)
  }
}

/** A badly hurt enemy may run or give up. */
function nerve(play: Play, id: string): void {
  const actor = play.state.actors[id]
  const combat = play.state.combat
  if (!combat || actor.hp > actor.maxHp / 2 || combat.shaken.includes(id)) return
  let roll = 0
  play.update((draft) => {
    draft.combat!.shaken.push(id)
    roll = rollDie(draft.rng, 20)
  })
  const bonus = actor.attributes.grit + (actor.trained.includes('composure') ? proficiencyBonus(actor.level) : 0)
  if (roll + bonus >= 12) return
  if (roll % 2 === 0 && actor.pos && nearestExit(play.state, actor.pos)) {
    play.narrate(`${DisplayName(actor)} has had enough and runs for it.`)
    leave(play, id)
  } else {
    play.narrate(`${DisplayName(actor)} backs off with both hands up. "All right! All right. I'm done."`)
    play.update((draft) => {
      draft.combat!.enemies = draft.combat!.enemies.filter((other) => other !== id)
    })
  }
}

/** Takes someone out of the scene until tomorrow. */
function leave(play: Play, id: string): void {
  play.update((draft) => {
    const actor = draft.actors[id]
    actor.locationId = null
    actor.pos = null
    draft.flags[`gone_${id}`] = draft.clock.day
    if (draft.combat) draft.combat.enemies = draft.combat.enemies.filter((other) => other !== id)
  })
}

/** The end of a fight, if it is over. Returns true if it ended. */
function checkEnd(play: Play): boolean {
  const combat = play.state.combat
  if (!combat) return true
  if (activeParty(play.state).length === 0) {
    defeat(play)
    return true
  }
  if (activeEnemies(play.state).length === 0) {
    play.update((draft) => {
      draft.combat = null
    })
    if (play.state.bout) {
      // A bout or a night job: paid, and nobody watching holds it against you.
      const muggers = play.state.bout.prize === 0
      boutWon(play)
      if (muggers) play.narrate('They scatter into the dark. Your wallet is still yours.')
      play.note('won_fight')
      giveXp(play, XP.fightWon)
      return true
    }
    play.narrate('It\'s over. Your heart is still hammering.')
    play.note('won_fight')
    jot(play, `You won a fight at ${play.state.locations[play.state.currentLocationId].name}.`)
    giveXp(play, XP.fightWon)
    play.update((draft) => {
      for (const witness of Object.values(draft.actors)) {
        if (witness.kind === 'npc' && witness.locationId === draft.currentLocationId && witness.attitude > -2 && witness.hp > 0) {
          setAttitude(witness, Math.max(-2, witness.attitude - 1))
        }
      }
    })
    play.tool('record_fact', { subject: 'Fight', fact: `${play.state.actors[play.state.playerId].name} was in a fight at ${play.state.locations[play.state.currentLocationId].name} on day ${play.state.clock.day}.` })
    return true
  }
  return false
}

/** Losing is not the end: the story goes on, worse off. */
function defeat(play: Play): void {
  // A bout or a night job only costs you the purse; muggers still take your wallet.
  if (play.state.bout && play.state.bout.prize > 0) {
    boutLost(play)
    return
  }
  if (play.state.bout) clearBout(play)
  const lost = Math.floor(play.state.party.money / 2)
  play.update((draft) => {
    draft.combat = null
    const minutesToMorning = ((24 * 60 + 8 * 60) - draft.clock.minute) % (24 * 60) || 24 * 60
    advanceClock(draft, minutesToMorning)
    draft.party.money -= lost
    for (const id of draft.party.memberIds) {
      const member = draft.actors[id]
      member.hp = Math.max(1, Math.ceil(member.maxHp / 3))
      member.conditions = []
    }
    for (const actor of Object.values(draft.actors)) {
      if (actor.kind === 'npc' && actor.conditions.includes('downed')) {
        actor.conditions = actor.conditions.filter((condition) => condition !== 'downed')
        actor.hp = Math.max(1, actor.hp)
      }
    }
    const home = draft.locations.loc_home ? 'loc_home' : draft.currentLocationId
    draft.currentLocationId = home
    draft.locations[home].visited = true
    arriveParty(draft, null)
    markPresentMet(draft)
    pushLog(draft, { kind: 'narration', text: 'Everything goes dark.' })
    pushLog(draft, {
      kind: 'narration',
      text: `You wake in your rented room the next morning with a split lip and a head full of broken glass. Someone brought you here. ${lost ? `Your wallet is lighter by $${lost}.` : ''}`.trim(),
    })
    if (lost) pushChips(draft, [{ tone: 'bad', text: `−$${lost}` }])
  })
  play.tool('record_fact', { subject: 'Fight', fact: `${play.state.actors[play.state.playerId].name} lost a fight and woke up at home on day ${play.state.clock.day}.` })
  jot(play, 'You lost a fight and woke up at home, robbed.')
}

/** Runs everyone's turn until it is the party's turn again, or the fight ends. */
export async function runEnemies(play: Play): Promise<void> {
  for (let guard = 0; guard < 40; guard++) {
    if (checkEnd(play) || isPartyTurn(play.state)) return
    const enemy = currentFighter(play.state)
    if (enemy && activeEnemies(play.state).some((other) => other.id === enemy.id)) await enemyTurn(play, enemy.id)
    if (checkEnd(play)) return
    play.update((draft) => advanceTurn(draft))
  }
}

async function enemyTurn(play: Play, id: string): Promise<void> {
  const enemy = play.state.actors[id]
  const targets = activeParty(play.state).filter((member) => member.pos && enemy.pos)
  if (!targets.length) return
  const target = targets.sort((a, b) => distance(a.pos!, enemy.pos!) - distance(b.pos!, enemy.pos!))[0]
  if (!inReach(play.state, enemy, target)) {
    const move = approachForAttack(play.state, id, target.id, SPEED)
    if (move) {
      play.update((draft) => {
        draft.actors[id].pos = { ...move.point }
      })
    }
  }
  const now = play.state.actors[id]
  if (inReach(play.state, now, play.state.actors[target.id])) {
    await attack(play, id, target.id)
  } else {
    play.narrate(`${DisplayName(now)} closes in.`)
  }
}

/** The player's move in a fight. Throws Cancelled (from the roll) if they back out. */
export async function playerAction(play: Play, action: CombatAction): Promise<void> {
  const combat = play.state.combat
  const actor = currentFighter(play.state)
  if (!combat || !actor || !play.state.party.memberIds.includes(actor.id)) return
  switch (action.type) {
    case 'move': {
      const option = reachable(play.state, actor.id, SPEED - combat.moved).get(key(action.to))
      if (!option) return play.system('Too far to move there this turn.')
      play.update((draft) => {
        draft.actors[actor.id].pos = { ...option.point }
        draft.combat!.moved += option.cost
      })
      return
    }
    case 'attack': {
      if (combat.acted) return play.system('You have already acted this turn. Move, or end your turn.')
      const target = play.state.actors[action.target]
      if (!target || !combat.order.includes(target.id)) return play.system('They are not in this fight.')
      if (!inReach(play.state, actor, target)) {
        const move = approachForAttack(play.state, actor.id, target.id, SPEED - combat.moved)
        if (!move) return play.system(`You can't get to ${displayName(target)} from here.`)
        if (!inReach(play.state, actor, target, move.point)) {
          play.update((draft) => {
            draft.actors[actor.id].pos = { ...move.point }
            draft.combat!.moved += move.cost
          })
          return play.narrate(`You close in on ${displayName(target)}, but can't reach them this turn.`)
        }
        play.update((draft) => {
          draft.actors[actor.id].pos = { ...move.point }
          draft.combat!.moved += move.cost
        })
      }
      await attack(play, actor.id, target.id)
      play.update((draft) => {
        if (draft.combat) draft.combat.acted = true
      })
      if (!checkEnd(play)) await endIfSpent(play)
      return
    }
    case 'hunker': {
      if (combat.acted) return play.system('You have already acted this turn.')
      play.update((draft) => {
        draft.combat!.hunkered.push(actor.id)
        draft.combat!.acted = true
      })
      play.narrate('You get low behind whatever is closest.')
      await endTurn(play)
      return
    }
    case 'flee': {
      const exit = actor.pos ? nearestExit(play.state, actor.pos) : null
      if (!exit || !actor.pos || distance(actor.pos, exit.point) > 1) return play.system('Get next to a door first, then run.')
      const chased = activeEnemies(play.state).some((enemy) => nextTo(enemy.pos, actor.pos))
      if (chased) {
        const result = await play.check({ actorId: actor.id, skill: 'athletics', difficulty: 'moderate', advantage: 'none', targetId: null, helperId: null, reason: 'Break away and run' })
        if (!result.success) {
          play.narrate('A hand catches your collar and drags you back.')
          play.update((draft) => {
            draft.combat!.acted = true
          })
          await endTurn(play)
          return
        }
      }
      play.update((draft) => {
        draft.combat = null
      })
      play.narrate('You bolt through the door and don\'t stop running for two streets.')
      play.note('ran_away')
      jot(play, 'You ran from a fight.')
      const outcome = play.tool('travel', { location: exit.id })
      if (!outcome.ok) play.system(outcome.message)
      return
    }
    case 'end':
      await endTurn(play)
  }
}

async function endIfSpent(play: Play): Promise<void> {
  const combat = play.state.combat
  if (combat && combat.acted && combat.moved >= SPEED) await endTurn(play)
}

export async function endTurn(play: Play): Promise<void> {
  if (!play.state.combat) return
  play.update((draft) => advanceTurn(draft))
  await runEnemies(play)
}

/** Trouble arriving: people who were not in the scene come in to fight. */
export function bringTrouble(play: Play, names: { name: string; look: string; role: string }[]): string[] {
  const ids: string[] = []
  play.update((draft) => {
    for (const entry of names) {
      const id = uniqueId('npc', entry.name, (candidate) => candidate in draft.actors)
      const npc = buildNpc({
        name: entry.name, role: entry.role, description: `${entry.look}.`, wants: 'To stop you.', tier: 'capable',
        strengths: ['brawn', 'grit'], trained: ['brawl', 'athletics', 'intimidation'], knack: null, attitude: -2, locationId: draft.currentLocationId,
      }, id)
      npc.look = entry.look
      npc.known = false
      npc.weapon = 'bat'
      draft.actors[id] = npc
      placeActor(draft, npc, draft.currentLocationId)
      ids.push(id)
    }
  })
  return ids
}

/** Fights in progress also need a little help from outside: people put down earlier get back up the next day. */
export function recoverOvernight(state: GameState): void {
  const day = state.clock.day
  if ((state.flags.recovered_day ?? 0) >= day) return
  state.flags.recovered_day = day
  for (const actor of Object.values(state.actors)) {
    if (actor.kind !== 'npc') continue
    if (actor.conditions.includes('downed') || actor.hp < actor.maxHp) {
      actor.hp = actor.maxHp
      actor.conditions = actor.conditions.filter((condition) => condition !== 'downed')
    }
    if (state.flags[`gone_${actor.id}`] !== undefined && state.flags[`gone_${actor.id}`] < day) delete state.flags[`gone_${actor.id}`]
  }
}

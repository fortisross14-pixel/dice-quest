// What a turn changed, shown as one strip of effects at its end: money, things
// gained and lost, health, how people feel about you, heat and experience.
// Worked out by comparing the state before and after, so every action shows
// its effect without each rule having to announce it.

import { DisplayName, relOf } from '../engine/people'
import type { EffectItem, GameState, LogBlock } from '../engine/types'

export interface Snapshot {
  money: number
  items: Map<string, number>
  hp: Map<string, number>
  rel: Map<string, { personal: number; business: number; romantic: number }>
  heat: number
  xp: number
  district: string
  log: number
  needs: Record<string, number> | null
}

export function snapshot(state: GameState): Snapshot {
  const items = new Map<string, number>()
  for (const item of state.party.inventory) items.set(item.name, (items.get(item.name) ?? 0) + (item.quantity ?? 1))
  const rel = new Map<string, { personal: number; business: number; romantic: number }>()
  for (const actor of Object.values(state.actors)) if (actor.persona) rel.set(actor.id, { ...relOf(actor) })
  const district = state.locations[state.currentLocationId]?.district ?? ''
  return {
    money: state.party.money,
    items,
    hp: new Map(state.party.memberIds.map((id) => [id, state.actors[id].hp])),
    rel,
    heat: state.heat?.[district] ?? 0,
    xp: state.actors[state.playerId].xp ?? 0,
    district,
    log: state.nextLogId,
    needs: state.actors[state.playerId].needs ? { ...state.actors[state.playerId].needs } : null,
  }
}

const METERS = { personal: 'Friendship', business: 'Business', romantic: 'Romance' } as const

/** The effects between two moments, or nothing if nothing that matters changed. */
export function effectsBetween(before: Snapshot, state: GameState): EffectItem[] {
  const after = snapshot(state)
  const effects: EffectItem[] = []
  // Money (unless the turn already shows it as a chip).
  const shown = state.log.filter((block) => block.id >= before.log)
  const moneyShown = shown.some((block: LogBlock) => block.kind === 'chips' && block.chips.some((chip) => chip.text.includes('$')))
  const money = after.money - before.money
  if (money && !moneyShown) effects.push({ icon: 'coin', tone: money > 0 ? 'good' : 'bad', text: `${money > 0 ? '+' : '−'}$${Math.abs(money)}` })
  // Things.
  const names = new Set([...before.items.keys(), ...after.items.keys()])
  for (const name of names) {
    const change = (after.items.get(name) ?? 0) - (before.items.get(name) ?? 0)
    if (change > 0) effects.push({ icon: 'bag', tone: 'good', text: `+ ${name}${change > 1 ? ` ×${change}` : ''}` })
    if (change < 0) effects.push({ icon: 'bag', tone: 'bad', text: `− ${name}${change < -1 ? ` ×${-change}` : ''}` })
  }
  // Health out of a fight (fights show every hit already).
  if (!state.combat) {
    for (const [id, hp] of after.hp) {
      const change = hp - (before.hp.get(id) ?? hp)
      if (!change) continue
      const who = id === state.playerId ? 'Health' : `${state.actors[id].name.split(' ')[0]}'s health`
      effects.push({ icon: 'heart', tone: change > 0 ? 'good' : 'bad', text: `${who} ${change > 0 ? '+' : '−'}${Math.abs(change)}` })
    }
  }
  // How people feel about you.
  for (const [id, now] of after.rel) {
    const then = before.rel.get(id)
    if (!then) continue
    for (const meter of ['personal', 'business', 'romantic'] as const) {
      const change = Math.round(now[meter] - then[meter])
      if (!change) continue
      effects.push({
        icon: meter === 'romantic' ? 'heart' : meter === 'business' ? 'coin' : 'person',
        tone: change > 0 ? 'good' : 'bad',
        text: `${DisplayName(state.actors[id])} · ${METERS[meter]} ${change > 0 ? '+' : '−'}${Math.abs(change)}`,
        actorId: id,
      })
    }
  }
  if (after.district === before.district && after.heat !== before.heat) {
    effects.push({ icon: 'flame', tone: after.heat > before.heat ? 'bad' : 'good', text: `Heat ${after.heat > before.heat ? '+' : '−'}${Math.abs(after.heat - before.heat)}` })
  }
  // Needs: what went up (they fall slowly on their own, and warn when low).
  if (before.needs && after.needs) {
    const icons = { food: 'food', energy: 'bolt', social: 'chat', fun: 'spark' } as const
    const names = { food: 'Food', energy: 'Energy', social: 'Social', fun: 'Fun' } as const
    for (const need of ['food', 'energy', 'social', 'fun'] as const) {
      const change = Math.round(after.needs[need] - before.needs[need])
      if (change >= 5) effects.push({ icon: icons[need], tone: 'good', text: `${names[need]} +${change}` })
      // A big drop is an effect of what you did (a chore of a book, a hard workout); slow decay is not.
      if (change <= -10) effects.push({ icon: icons[need], tone: 'bad', text: `${names[need]} −${-change}` })
    }
  }
  if (after.xp > before.xp) effects.push({ icon: 'star', tone: 'good', text: `+${after.xp - before.xp} XP` })
  return effects
}

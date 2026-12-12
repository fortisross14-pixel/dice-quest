import { describe, expect, it } from 'vitest'
import { WEAPONS } from '../src/engine/combat'
import { buildNpc } from '../src/engine/state'
import { PREMADES } from '../src/content/world'
import { actorFromSheet } from '../src/engine/character'
import type { Actor, WeaponId } from '../src/engine/types'

// The rpg skill's balance check, in hits that land (at equal footing, from
// average damage): a normal tough goes down in a few hits, the player survives
// several. Guns are meant to be deadly: a reason to talk, run or take cover.

const average = (weapon: WeaponId) => (WEAPONS[weapon].count * (WEAPONS[weapon].sides + 1)) / 2
const hits = (weapon: WeaponId, target: Actor) => target.maxHp / average(weapon)

describe('combat balance', () => {
  const players = PREMADES.map((premade) => actorFromSheet(premade.sheet, 'pc'))
  const npc = (tier: 'minor' | 'capable') => buildNpc({ name: tier, role: '', description: '', wants: '', tier, strengths: ['brawn', 'grit'], trained: ['brawl'], knack: null, attitude: 0, locationId: null }, `npc_${tier}`)
  const minor = npc('minor')
  const capable = npc('capable')

  it('keeps fights to a few hits each way', () => {
    const rows = [`minor tough: ${minor.maxHp} health · capable tough: ${capable.maxHp} health`]
    for (const weapon of ['fists', 'knife', 'bat', 'pistol'] as WeaponId[]) {
      rows.push(`${weapon.padEnd(6)} downs a minor tough in ${hits(weapon, minor).toFixed(1)} hits, a capable one in ${hits(weapon, capable).toFixed(1)}`)
    }
    for (const player of players) {
      rows.push(`${player.name} (${player.maxHp} health) goes down after ${hits('fists', player).toFixed(1)} punches, ${hits('knife', player).toFixed(1)} stabs, ${hits('pistol', player).toFixed(1)} shots`)
      // Even the frailest (the con artist, no grit) takes four punches.
      expect(hits('fists', player)).toBeGreaterThanOrEqual(4)
      expect(hits('pistol', player)).toBeLessThan(4)
    }
    const typical = players.reduce((sum, player) => sum + hits('fists', player), 0) / players.length
    expect(typical).toBeGreaterThanOrEqual(5)
    console.log(rows.join('\n'))
    expect(hits('fists', minor)).toBeLessThanOrEqual(5)
    expect(hits('knife', capable)).toBeLessThanOrEqual(4.5)
    expect(hits('fists', capable)).toBeLessThanOrEqual(6)
    console.log(rows.join('\n'))
  })
})

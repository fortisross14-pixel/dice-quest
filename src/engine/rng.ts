import type { RngState } from './types'

// Seeded generator (mulberry32). The seed lives in the game state, so the same
// save always produces the same sequence of rolls.
export function nextFloat(rng: RngState): number {
  rng.seed = (rng.seed + 0x6d2b79f5) | 0
  let t = rng.seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function rollDie(rng: RngState, sides: number): number {
  return 1 + Math.floor(nextFloat(rng) * sides)
}

export function rollDice(rng: RngState, count: number, sides: number): number {
  let total = 0
  for (let i = 0; i < count; i++) total += rollDie(rng, sides)
  return total
}

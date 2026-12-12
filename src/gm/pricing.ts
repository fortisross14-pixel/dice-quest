import type { GmUsage } from './types'

// Model ids and prices in one place. Prices are US dollars per million tokens
// and are used only for the on-screen estimate.
export interface ModelInfo {
  id: string
  name: string
  note: string
  input: number
  output: number
  cacheRead: number
}

export const MODELS: ModelInfo[] = [
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    note: 'Best storytelling and rulings. Recommended.',
    input: 4,
    output: 20,
    cacheRead: 0.2,
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    note: 'Faster and about half the cost. Good quality.',
    input: 2,
    output: 10,
    cacheRead: 0.1,
  },
  {
    id: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    note: 'Fastest and far cheaper. Simpler writing.',
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
  },
]

export const DEFAULT_MODEL = MODELS[0].id

const CACHE_WRITE_MULTIPLIER = 1.25

export function estimateCost(modelId: string, usage: GmUsage): number {
  const model = MODELS.find((entry) => entry.id === modelId)
  if (!model) return 0
  return (
    (usage.inputTokens * model.input +
      usage.cacheWriteTokens * model.input * CACHE_WRITE_MULTIPLIER +
      usage.cacheReadTokens * model.cacheRead +
      usage.outputTokens * model.output) /
    1_000_000
  )
}

export function formatUsd(amount: number): string {
  if (amount > 0 && amount < 0.01) return '<$0.01'
  return `$${amount.toFixed(2)}`
}

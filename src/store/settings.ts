import { DEFAULT_MODEL, MODELS } from '../gm/pricing'

export interface Settings {
  model: string
  sessionLimitUsd: number
  tone: 'gritty' | 'lighter'
  language: string
  autoRoll: boolean
  /** Estimated spend across every session on this browser. */
  lifetimeUsd: number
}

const SETTINGS_KEY = 'dice-quest:settings'
// Kept apart from settings and from saves so it can never end up in an export.
const API_KEY_KEY = 'dice-quest:api-key'

export const DEFAULT_SETTINGS: Settings = {
  model: DEFAULT_MODEL,
  sessionLimitUsd: 3,
  tone: 'gritty',
  language: 'English',
  autoRoll: false,
  lifetimeUsd: 0,
}

export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>
    const merged = { ...DEFAULT_SETTINGS, ...stored }
    if (!MODELS.some((model) => model.id === merged.model)) merged.model = DEFAULT_MODEL
    return merged
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function storeSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

export function loadApiKey(): string {
  return localStorage.getItem(API_KEY_KEY) ?? ''
}

export function storeApiKey(key: string): void {
  if (key) localStorage.setItem(API_KEY_KEY, key)
  else localStorage.removeItem(API_KEY_KEY)
}

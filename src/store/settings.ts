export interface Settings {
  /** Let Claude read typed lines. Off: word matching only. */
  useAi: boolean
  tone: 'gritty' | 'lighter'
  language: string
  autoRoll: boolean
  /** 3D scenes, or the flat map (for slow computers). */
  graphics: '3d' | 'flat'
  /** Screen shake and big animations; 'reduced' turns them off. */
  motion: 'full' | 'reduced'
}

const SETTINGS_KEY = 'dice-quest:settings'

export const DEFAULT_SETTINGS: Settings = {
  useAi: true,
  tone: 'gritty',
  language: 'English',
  autoRoll: false,
  graphics: '3d',
  motion: 'full',
}

/** Settings are a convenience kept in this browser; storage may be missing inside the artifact frame. */
export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>
    return {
      useAi: typeof stored.useAi === 'boolean' ? stored.useAi : DEFAULT_SETTINGS.useAi,
      tone: stored.tone === 'lighter' ? 'lighter' : 'gritty',
      language: typeof stored.language === 'string' && stored.language.trim() ? stored.language : DEFAULT_SETTINGS.language,
      autoRoll: stored.autoRoll === true,
      graphics: stored.graphics === 'flat' ? 'flat' : '3d',
      motion: stored.motion === 'reduced' ? 'reduced' : 'full',
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function storeSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // No storage in this view: settings last for this visit only.
  }
}

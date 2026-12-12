import { useState } from 'react'
import { useStore } from '../store/store'
import { SavesDrawer, SettingsDrawer } from './Panels'

export function TitleScreen() {
  const { saves, apiKey, load, go, startCreation } = useStore()
  const [drawer, setDrawer] = useState<null | 'saves' | 'settings'>(null)
  const latest = saves[0]

  return (
    <div className="screen title-screen">
      <div className="title-card">
        <h1>Dice <span>Quest</span></h1>
        <p className="tagline">Be anyone. Try anything. Saint Corvin will answer.</p>
        <div className="title-menu">
          {latest && (
            <button className="primary" onClick={() => void load(latest.id)}>
              Continue
              <div className="small" style={{ fontWeight: 400 }}>{latest.summary}</div>
            </button>
          )}
          <button className={latest ? '' : 'primary'} onClick={() => (apiKey ? startCreation(false) : go('key'))}>
            New game
          </button>
          <button onClick={() => startCreation(true)}>Try the free demo</button>
          {saves.length > 0 && <button onClick={() => setDrawer('saves')}>Load a save</button>}
          <button onClick={() => setDrawer('settings')}>Settings</button>
        </div>
        <p className="title-foot">
          {apiKey ? 'A Claude API key is stored in this browser.' : 'The full game needs your own Claude API key. The demo does not.'}
        </p>
      </div>
      {drawer === 'saves' && <SavesDrawer onClose={() => setDrawer(null)} />}
      {drawer === 'settings' && <SettingsDrawer onClose={() => setDrawer(null)} />}
    </div>
  )
}

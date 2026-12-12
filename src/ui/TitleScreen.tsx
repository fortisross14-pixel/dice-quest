import { useState } from 'react'
import { useStore } from '../store/store'
import { SavesDrawer, SettingsDrawer } from './Panels'

export function TitleScreen() {
  const { saves, load, startCreation, ai, saveWhere } = useStore()
  const [problem, setProblem] = useState('')
  const [drawer, setDrawer] = useState<null | 'saves' | 'settings'>(null)
  const latest = saves[0]

  return (
    <div className="screen title-screen">
      <div className="title-card">
        <div className="title-logo die" aria-hidden="true">20</div>
        <h1>Dice <span>Quest</span></h1>
        <p className="tagline">Be anyone. Try anything. Saint Corvin will answer.</p>
        <div className="title-menu">
          {latest && (
            <button className="primary" onClick={() => void load(latest.id).catch((error: unknown) => setProblem(error instanceof Error ? error.message : 'That save could not be loaded.'))}>
              Continue
              <div className="small" style={{ fontWeight: 400 }}>{latest.summary}</div>
            </button>
          )}
          <button className={latest ? '' : 'primary'} onClick={startCreation}>
            New game
          </button>
          {saves.length > 0 && <button onClick={() => setDrawer('saves')}>Load a save</button>}
          <button onClick={() => setDrawer('settings')}>Settings</button>
        </div>
        <p className="title-foot">
          {ai === 'checking' ? 'Connecting…' : ai === 'on' ? 'Type anything: Claude reads it, on your Claude plan. No key, no extra cost.' : 'Typed lines are read by keywords. Everything is also on menus and buttons.'}
          {saveWhere === 'checking' ? ' Loading saves…' : ''}
        </p>
        {problem && <div className="notice bad">{problem}</div>}
      </div>
      {drawer === 'saves' && <SavesDrawer onClose={() => setDrawer(null)} />}
      {drawer === 'settings' && <SettingsDrawer onClose={() => setDrawer(null)} />}
    </div>
  )
}

import { useState } from 'react'
import { GmError } from '../gm/types'
import { useStore } from '../store/store'

/** Reusable key form: tests the key against the service before storing it. */
export function KeyForm(props: { onSaved?: () => void }) {
  const { apiKey, setApiKey, testApiKey } = useStore()
  const [value, setValue] = useState('')
  const [state, setState] = useState<{ kind: 'idle' | 'testing' | 'ok' | 'error'; message?: string }>({ kind: 'idle' })

  async function submit() {
    const key = value.trim()
    if (!key) return
    setState({ kind: 'testing' })
    try {
      await testApiKey(key)
      setApiKey(key)
      setValue('')
      setState({ kind: 'ok' })
      props.onSaved?.()
    } catch (error) {
      const detail = error instanceof GmError && error.detail ? ` (${error.detail})` : ''
      setState({ kind: 'error', message: (error instanceof Error ? error.message : 'The key could not be checked.') + detail })
    }
  }

  return (
    <div className="stack">
      <label className="field">
        <span>Claude API key</span>
        <input
          type="password"
          autoComplete="off"
          placeholder={apiKey ? 'A key is stored. Paste a new one to replace it.' : 'sk-ant-…'}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && void submit()}
        />
      </label>
      <div className="row">
        <button className="primary" disabled={!value.trim() || state.kind === 'testing'} onClick={() => void submit()}>
          {state.kind === 'testing' ? 'Checking…' : 'Check and save key'}
        </button>
        {apiKey && <button className="danger" onClick={() => { setApiKey(''); setState({ kind: 'idle' }) }}>Remove stored key</button>}
      </div>
      {state.kind === 'ok' && <div className="notice good">The key works and is saved in this browser.</div>}
      {state.kind === 'error' && <div className="notice bad">{state.message}</div>}
    </div>
  )
}

export function KeyScreen() {
  const { go, startCreation } = useStore()
  return (
    <div className="screen">
      <div className="key-page stack">
        <h1 className="serif" style={{ fontSize: 34 }}>Connect the game master</h1>
        <p className="serif" style={{ fontSize: 18, color: 'var(--muted)' }}>
          The game master is Claude, an AI. It runs on your own Claude API key, and each turn costs a few cents.
        </p>
        <div className="card stack">
          <KeyForm onSaved={() => startCreation(false)} />
        </div>
        <div className="card stack small">
          <div><b>Where to get a key.</b> Sign in to the Claude Console at platform.claude.com, add credit, and create an API key.</div>
          <div><b>Use a dedicated key with a spending limit.</b> Anyone with access to this browser profile could read a key stored here.</div>
          <div><b>Where it goes.</b> The key stays in this browser and is sent only to the Claude service, along with the story as you play. It is never put in save files.</div>
        </div>
        <div className="row">
          <button onClick={() => go('title')}>Back</button>
          <button onClick={() => startCreation(true)}>Play the free demo instead</button>
        </div>
      </div>
    </div>
  )
}

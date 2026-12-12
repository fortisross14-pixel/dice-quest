import { useRef, useState } from 'react'
import {
  ATTITUDE_LABELS, ATTRIBUTES, ATTRIBUTE_NAMES, KNACKS, SKILLS, SKILL_IDS, TALENTS, proficiencyBonus,
} from '../engine/rules'
import { partyMembers } from '../engine/state'
import type { Actor, GameState } from '../engine/types'
import { MODELS, formatUsd } from '../gm/pricing'
import { useStore } from '../store/store'
import { Drawer, Token, signed } from './common'
import { KeyForm } from './KeyScreen'

function skillBonus(actor: Actor, id: (typeof SKILL_IDS)[number]): number {
  const talent = actor.talents.reduce((sum, talentId) => sum + (TALENTS[talentId].skillBonus?.[id] ?? 0), 0)
  const trained = actor.trained.includes(id) ? proficiencyBonus(actor.level) : 0
  return actor.attributes[SKILLS[id].attribute] + trained + talent
}

export function SheetDrawer(props: { game: GameState; onClose: () => void }) {
  const [member] = partyMembers(props.game)
  return (
    <Drawer title={member.name} onClose={props.onClose}>
      <div className="section">
        <div className="serif" style={{ fontSize: 18 }}>{member.role} · level {member.level}</div>
        {member.description && <p className="muted" style={{ marginTop: 6 }}>{member.description}</p>}
      </div>
      <div className="section">
        <h3>Attributes</h3>
        <div className="statgrid">
          {ATTRIBUTES.map((id) => (
            <div className="stat-box" key={id}><b>{signed(member.attributes[id])}</b><span>{ATTRIBUTE_NAMES[id]}</span></div>
          ))}
        </div>
      </div>
      <div className="section">
        <h3>Condition</h3>
        <div className="list">
          <div className="list-row"><span>Health</span><b>{member.hp} / {member.maxHp}</b></div>
          {member.maxStrain > 0 && <div className="list-row"><span>Strain</span><b>{member.strain} / {member.maxStrain}</b></div>}
          <div className="list-row"><span>Conditions</span><b>{member.conditions.join(', ') || 'none'}</b></div>
        </div>
      </div>
      <div className="section">
        <h3>Skills · trained skills add {signed(proficiencyBonus(member.level))}</h3>
        <div className="skill-list">
          {SKILL_IDS.map((id) => (
            <div key={id} className={member.trained.includes(id) ? 'trained' : ''}>
              <span>{SKILLS[id].name}</span><b>{signed(skillBonus(member, id))}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="section">
        <h3>Knack</h3>
        {member.knack ? (
          <div className="list-row"><div><b>{KNACKS[member.knack].name}</b><div className="sub">{KNACKS[member.knack].theme} Uses {ATTRIBUTE_NAMES[KNACKS[member.knack].attribute]} and costs strain.</div></div></div>
        ) : <div className="muted">No knack.</div>}
      </div>
      <div className="section">
        <h3>Talents</h3>
        <div className="list">
          {member.talents.map((id) => (
            <div className="list-row" key={id}><b>{TALENTS[id].name}</b><span className="sub">{TALENTS[id].summary}</span></div>
          ))}
          {member.talents.length === 0 && <div className="muted">None.</div>}
        </div>
      </div>
    </Drawer>
  )
}

export function InventoryDrawer(props: { game: GameState; onClose: () => void }) {
  const { party } = props.game
  return (
    <Drawer title="Inventory" onClose={props.onClose}>
      <div className="list-row"><span>Money</span><b>${party.money}</b></div>
      <div className="section">
        <h3>Carrying</h3>
        <div className="list">
          {party.inventory.map((item) => (
            <div className="list-row" key={item.id}>
              <div><b>{item.name}</b>{item.description && <div className="sub">{item.description}</div>}</div>
              {item.quantity > 1 && <b>×{item.quantity}</b>}
            </div>
          ))}
          {party.inventory.length === 0 && <div className="muted">Nothing of note.</div>}
        </div>
      </div>
    </Drawer>
  )
}

type JournalTab = 'quests' | 'people' | 'places' | 'story'

export function JournalDrawer(props: { game: GameState; onClose: () => void }) {
  const { game } = props
  const [tab, setTab] = useState<JournalTab>('quests')
  const quests = Object.values(game.quests)
  const people = Object.values(game.actors).filter((actor) => actor.kind === 'npc' && actor.met)
  const places = Object.values(game.locations).filter((location) => location.visited)
  const labels: Record<JournalTab, string> = { quests: 'Quests', people: 'People', places: 'Places', story: 'Story so far' }
  return (
    <Drawer title="Journal" onClose={props.onClose}>
      <div className="tabs">
        {(Object.keys(labels) as JournalTab[]).map((id) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{labels[id]}</button>
        ))}
      </div>
      {tab === 'quests' && (
        <div className="list">
          {quests.length === 0 && <div className="muted">No quests yet. They appear when you take something on.</div>}
          {quests.map((quest) => (
            <div className="list-row" key={quest.id}>
              <div><b>{quest.title}</b><div className="sub">{quest.notes[quest.notes.length - 1] ?? ''}</div></div>
              <span className="sub">{quest.status === 'active' ? 'Active' : quest.status === 'done' ? 'Done' : 'Failed'}</span>
            </div>
          ))}
        </div>
      )}
      {tab === 'people' && (
        <div className="list">
          {people.length === 0 && <div className="muted">Nobody yet.</div>}
          {people.map((actor) => (
            <div className="list-row" key={actor.id}>
              <div className="row"><Token name={actor.name} attitude={actor.attitude} small /><div><b>{actor.name}</b><div className="sub">{actor.role}</div></div></div>
              <span className="sub">{ATTITUDE_LABELS[actor.attitude]}</span>
            </div>
          ))}
        </div>
      )}
      {tab === 'places' && (
        <div className="list">
          {places.map((location) => (
            <div className="list-row" key={location.id}>
              <div><b>{location.name}</b><div className="sub">{location.district}</div></div>
              {location.id === game.currentLocationId && <span className="sub">You are here</span>}
            </div>
          ))}
        </div>
      )}
      {tab === 'story' && (
        <>
          <div className="list">
            {game.journal.length === 0 && <div className="muted">The story so far is written up as chapters close.</div>}
            {game.journal.map((entry, index) => (
              <div className="list-row" key={index}><div><div className="sub">Day {entry.day}</div><div className="serif">{entry.text}</div></div></div>
            ))}
          </div>
          {game.facts.length > 0 && (
            <div className="section">
              <h3>What is known</h3>
              <div className="list">
                {game.facts.map((fact) => (
                  <div className="list-row" key={fact.id}><div>{fact.text}<div className="sub">{fact.subject} · day {fact.day}</div></div></div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </Drawer>
  )
}

export function SettingsDrawer(props: { onClose: () => void }) {
  const { settings, updateSettings, sessionUsd } = useStore()
  const model = MODELS.find((entry) => entry.id === settings.model)
  return (
    <Drawer title="Settings" onClose={props.onClose}>
      <div className="section">
        <h3>Game master key</h3>
        <KeyForm />
      </div>
      <div className="section stack">
        <h3>AI model</h3>
        <select value={settings.model} onChange={(event) => updateSettings({ model: event.target.value })}>
          {MODELS.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <div className="small muted">{model?.note}</div>
      </div>
      <div className="section stack">
        <h3>Spending</h3>
        <div className="list">
          <div className="list-row"><span>This session</span><b>{formatUsd(sessionUsd)}</b></div>
          <div className="list-row"><span>All time on this browser</span><b>{formatUsd(settings.lifetimeUsd)}</b></div>
        </div>
        <label className="field">
          <span>Pause and ask me when a session reaches (US dollars)</span>
          <input
            type="number" min={0.5} step={0.5} value={settings.sessionLimitUsd}
            onChange={(event) => updateSettings({ sessionLimitUsd: Math.max(0.5, Number(event.target.value) || 0.5) })}
          />
        </label>
        <div className="small muted">These figures are estimates from token counts. Your Claude Console shows the real charges.</div>
      </div>
      <div className="section stack">
        <h3>Story</h3>
        <label className="field">
          <span>Tone</span>
          <select value={settings.tone} onChange={(event) => updateSettings({ tone: event.target.value as 'gritty' | 'lighter' })}>
            <option value="gritty">Gritty crime drama</option>
            <option value="lighter">Lighter and wry</option>
          </select>
        </label>
        <label className="field">
          <span>Narration language</span>
          <input type="text" value={settings.language} onChange={(event) => updateSettings({ language: event.target.value })} onBlur={(event) => !event.target.value.trim() && updateSettings({ language: 'English' })} />
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.autoRoll} onChange={(event) => updateSettings({ autoRoll: event.target.checked })} />
          <span>Roll dice automatically instead of waiting for my click</span>
        </label>
      </div>
    </Drawer>
  )
}

export function SavesDrawer(props: { onClose: () => void; inGame?: boolean }) {
  const { saves, saveNow, load, remove, exportCurrent, importFile, quitToTitle, busy } = useStore()
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const file = useRef<HTMLInputElement>(null)

  function download() {
    const text = exportCurrent()
    if (!text) return
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'dice-quest-save.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    try {
      await importFile(await chosen.text())
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That file could not be loaded.')
    }
  }

  return (
    <Drawer title="Saves" onClose={props.onClose}>
      {props.inGame && (
        <div className="section stack">
          <h3>This game</h3>
          <div className="small muted">The game saves itself after every turn. Use these for extra copies.</div>
          <div className="row">
            <input type="text" placeholder="Name this save" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
            <button className="primary" disabled={busy} style={{ whiteSpace: 'nowrap' }} onClick={() => { void saveNow(name); setName(''); setMessage('Saved.') }}>Save now</button>
          </div>
          <div className="row">
            <button onClick={download}>Export to a file</button>
            <button disabled={busy} onClick={quitToTitle}>Quit to title</button>
          </div>
        </div>
      )}
      <div className="section stack">
        <h3>Saved games</h3>
        <div className="list">
          {saves.length === 0 && <div className="muted">No saves yet.</div>}
          {saves.map((save) => (
            <div className="list-row" key={save.id}>
              <div><b>{save.name}</b><div className="sub">{save.summary}</div><div className="sub">{new Date(save.updatedAt).toLocaleString()}</div></div>
              <div className="row">
                <button disabled={busy} onClick={() => void load(save.id)}>Load</button>
                <button className="danger" onClick={() => void remove(save.id)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
        <div className="row">
          <button onClick={() => file.current?.click()}>Import from a file</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(event) => void onFile(event)} />
        </div>
        {message && <div className="notice">{message}</div>}
      </div>
    </Drawer>
  )
}

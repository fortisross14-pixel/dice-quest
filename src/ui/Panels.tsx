import { LOW_NEED, NEED_IDS, NEED_LOW, NEED_NAMES, READING_NAMES, SOCIAL_NAMES, skillProgress } from '../engine/needs'
import { useEffect, useRef, useState } from 'react'
import {
  ATTRIBUTES, ATTRIBUTE_NAMES, KNACKS, SKILLS, SKILL_IDS, TALENTS, TALENT_IDS, proficiencyBonus,
} from '../engine/rules'
import { partyMembers } from '../engine/state'
import { PeopleList, StorylinesPage } from './People'
import { FACTIONS } from '../content/factions'
import { FACTION_IDS } from '../engine/types'
import { heatLabel, nextLevelXp } from '../engine/world'
import { EVENT_TEXT, LEAVE_AT, VALUES, approvalLabel, approvalOf, type PartyEvent } from '../engine/party'
import type { Actor, GameState } from '../engine/types'
import { useStore } from '../store/store'
import { Drawer, signed } from './common'

function skillBonus(actor: Actor, id: (typeof SKILL_IDS)[number]): number {
  const talent = actor.talents.reduce((sum, talentId) => sum + (TALENTS[talentId].skillBonus?.[id] ?? 0), 0)
  const trained = actor.trained.includes(id) ? proficiencyBonus(actor.level) : 0
  return actor.attributes[SKILLS[id].attribute] + trained + talent
}

export function SheetDrawer(props: { game: GameState; onClose: () => void }) {
  const members = partyMembers(props.game)
  const [index, setIndex] = useState(0)
  const member = members[Math.min(index, members.length - 1)]
  const doIntent = useStore((state) => state.doIntent)
  const busy = useStore((state) => state.busy)
  const chooseTalent = useStore((state) => state.chooseTalent)
  const chooseSkill = useStore((state) => state.chooseSkill)
  const companion = member.id !== props.game.playerId
  const values = member.persona ? VALUES[member.persona.standing] : {}
  const likes = Object.entries(values).filter(([, delta]) => (delta ?? 0) > 0).map(([event]) => EVENT_TEXT[event as PartyEvent].replace(/^you /, ''))
  const dislikes = Object.entries(values).filter(([, delta]) => (delta ?? 0) < 0).map(([event]) => EVENT_TEXT[event as PartyEvent].replace(/^you /, ''))
  return (
    <Drawer title={member.name} onClose={props.onClose}>
      {members.length > 1 && (
        <div className="tabs">
          {members.map((entry, position) => (
            <button key={entry.id} className={entry.id === member.id ? 'on' : ''} onClick={() => setIndex(position)}>{entry.name.split(' ')[0]}</button>
          ))}
        </div>
      )}
      <div className="section">
        <div className="serif" style={{ fontSize: 18 }}>{member.role} · level {member.level}</div>
        {!companion && (
          <div className="small muted">
            Experience {member.xp ?? 0}{nextLevelXp(props.game) ? ` · next level at ${nextLevelXp(props.game)}` : ' · highest level'}
          </div>
        )}
        {member.description && <p className="muted" style={{ marginTop: 6 }}>{member.description}</p>}
      </div>
      {!companion && (member.pendingTalents ?? 0) > 0 && (
        <div className="section stack">
          <h3>Level up · choose a new talent</h3>
          <div className="pick-grid talents">
            {TALENT_IDS.filter((id) => !member.talents.includes(id) && (member.knack !== null || id !== 'deep_reserves')).map((id) => (
              <button key={id} className="pick" onClick={() => chooseTalent(id)}>{TALENTS[id].name} <small>{TALENTS[id].summary.replace(/\.$/, '')}</small></button>
            ))}
          </div>
        </div>
      )}
      {!companion && (member.pendingSkills ?? 0) > 0 && (
        <div className="section stack">
          <h3>Level up · train a new skill</h3>
          <div className="pick-grid">
            {SKILL_IDS.filter((id) => !member.trained.includes(id)).map((id) => (
              <button key={id} className="pick" onClick={() => chooseSkill(id)}>{SKILLS[id].name}</button>
            ))}
          </div>
        </div>
      )}
      {companion && (
        <div className="section stack">
          <h3>With you · {approvalLabel(approvalOf(member))} ({approvalOf(member)}/100)</h3>
          {likes.length > 0 && <div className="small">Likes it when you: {likes.join(', ')}.</div>}
          {dislikes.length > 0 && <div className="small">Dislikes it when you: {dislikes.join(', ')}.</div>}
          <div className="small muted">At {LEAVE_AT} or below, they walk out.</div>
          <div>
            <button
              disabled={busy || !!props.game.combat}
              onClick={() => { props.onClose(); void doIntent({ kind: 'action', verb: 'dismiss', target: member.id }, `Send ${member.name.split(' ')[0]} home`) }}
            >
              Send them home
            </button>
          </div>
        </div>
      )}
      <div className="section">
        <h3>Attributes</h3>
        <div className="statgrid">
          {ATTRIBUTES.map((id) => (
            <div className="stat-box" key={id}><b>{signed(member.attributes[id])}</b><span>{ATTRIBUTE_NAMES[id]}</span></div>
          ))}
        </div>
      </div>
      {!companion && member.needs && (
        <div className="section">
          <h3>Needs</h3>
          <div className="list">
            {NEED_IDS.map((need) => (
              <div className="list-row need-row" key={need}>
                <span>{NEED_NAMES[need]}{member.needs![need] < LOW_NEED ? <em className="bad-text"> · {NEED_LOW[need]} (−1 on rolls)</em> : ''}</span>
                <span className="meter-track wide"><i style={{ width: `${member.needs![need]}%` }} /></span>
                <b>{Math.round(member.needs![need])}</b>
              </div>
            ))}
          </div>
          {member.temperament && (
            <div className="small muted" style={{ marginTop: 8 }}>
              {SOCIAL_NAMES[member.temperament.social]}: {member.temperament.social === 'loner' ? 'company is rarely missed' : member.temperament.social === 'social' ? 'needs to talk to people often' : 'needs company now and then'}. {READING_NAMES[member.temperament.reading]}.
            </div>
          )}
        </div>
      )}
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
          {SKILL_IDS.map((id) => {
            const progress = skillProgress(member, id)
            return (
              <div key={id} className={member.trained.includes(id) ? 'trained' : ''} title={progress.rank === 'expert' ? 'Expert' : `${progress.points}/${progress.next} towards ${progress.rank === 'untrained' ? 'trained' : 'expert'}`}>
                <span>{SKILLS[id].name}{progress.rank === 'expert' ? ' ★' : ''}</span>
                {!companion && progress.rank !== 'expert' && <span className="skill-progress"><i style={{ width: `${Math.min(100, (100 * (progress.points - (progress.rank === 'trained' ? 100 : 0))) / (progress.next - (progress.rank === 'trained' ? 100 : 0)))}%` }} /></span>}
                <b>{signed(skillBonus(member, id) + (member.expert?.includes(id) ? 2 : 0))}</b>
              </div>
            )
          })}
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
  const doIntent = useStore((state) => state.doIntent)
  const busy = useStore((state) => state.busy)
  return (
    <Drawer title="Inventory" onClose={props.onClose}>
      <div className="list-row"><span>Money</span><b>${party.money}</b></div>
      <div className="section">
        <h3>Carrying</h3>
        <div className="list">
          {party.inventory.map((item) => (
            <div className="list-row" key={item.id}>
              <div><b>{item.name}</b>{item.description && <div className="sub">{item.description}</div>}</div>
              <div className="row">
                {item.quantity > 1 && <b>×{item.quantity}</b>}
                <button
                  disabled={busy || props.game.log.length === 0}
                  onClick={() => { props.onClose(); void doIntent({ kind: 'action', verb: 'use', item: item.name }, `Use the ${item.name.toLowerCase()}`) }}
                >
                  Use
                </button>
              </div>
            </div>
          ))}
          {party.inventory.length === 0 && <div className="muted">Nothing of note.</div>}
        </div>
      </div>
    </Drawer>
  )
}

type JournalTab = 'storylines' | 'quests' | 'people' | 'places' | 'world' | 'story'

export function JournalDrawer(props: { game: GameState; onClose: () => void }) {
  const { game } = props
  const [tab, setTab] = useState<JournalTab>('quests')
  const quests = Object.values(game.quests)
  const places = Object.values(game.locations).filter((location) => location.visited)
  const labels: Record<JournalTab, string> = { storylines: 'Storylines', quests: 'Quests', people: 'People', places: 'Places', world: 'The city', story: 'Story so far' }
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
      {tab === 'people' && <PeopleList game={game} />}
      {tab === 'storylines' && <StorylinesPage game={game} />}
      {tab === 'world' && (
        <div className="stack">
          <div className="section">
            <h3>Factions</h3>
            <div className="list">
              {FACTION_IDS.map((id) => {
                const entry = game.factions?.[id] ?? { standing: 0, clock: 0 }
                return (
                  <div className="list-row" key={id}>
                    <div><b>{FACTIONS[id].name}</b><div className="sub">{FACTIONS[id].summary}</div></div>
                    <span className="sub">{entry.standing > 0 ? `like you (+${entry.standing})` : entry.standing < 0 ? `against you (${entry.standing})` : 'don\'t know you'}</span>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="section">
            <h3>Heat by district</h3>
            <div className="list">
              {game.districts.map((district) => (
                <div className="list-row" key={district}><span>{district}</span><span className="sub">{game.heat?.[district] ?? 0}/10 · {heatLabel(game.heat?.[district] ?? 0)}</span></div>
              ))}
            </div>
          </div>
          {game.town && (
            <div className="section">
              <h3>Lately</h3>
              <div className="serif">{game.town.background}</div>
            </div>
          )}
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
          {game.town && (
            <div className="section">
              <h3>Why you came</h3>
              <div className="serif">{game.town.reason}</div>
            </div>
          )}
          <div className="list">
            {game.journal.length === 0 && !game.town && <div className="muted">The story so far is written up as chapters close.</div>}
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

export function AiExplainer() {
  const { ai, aiNote, retryAi } = useStore()
  const text = {
    checking: 'Checking whether Claude is available…',
    on: 'Claude reads what you type and turns it into an action, or answers your question in a line. It uses the quick model on your Claude plan: no key, no extra cost. Clicks, moving and dice never use it.',
    off: 'The AI is off. Typed lines are read by matching keywords, and every action is also on the menus and buttons.',
    paused: 'The AI is paused for a few minutes. Typed lines are read by keywords until then.',
  }[ai]
  return (
    <div className="stack">
      <div>{text}</div>
      {aiNote && ai !== 'on' && <div className="small muted">{aiNote}</div>}
      {(ai === 'paused') && <button onClick={retryAi}>Try the AI again now</button>}
    </div>
  )
}

export function SettingsDrawer(props: { onClose: () => void }) {
  const { settings, updateSettings, aiRequests, saveWhere, game, busy, quitToTitle } = useStore()
  return (
    <Drawer title="Settings" onClose={props.onClose}>
      {game && (
        <div className="section stack">
          <h3>Game</h3>
          <div className="small muted">This game saves itself after every turn. From the main menu you can continue it, start a new game or load another save.</div>
          <button className="primary" disabled={busy} onClick={quitToTitle}>Back to main menu</button>
        </div>
      )}
      <div className="section stack">
        <h3>AI</h3>
        <label className="row">
          <input type="checkbox" checked={settings.useAi} onChange={(event) => updateSettings({ useAi: event.target.checked })} />
          <span>Let Claude read what I type</span>
        </label>
        <AiExplainer />
        <div className="list">
          <div className="list-row"><span>AI requests this session</span><b>{aiRequests}</b></div>
        </div>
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
          <span>Language of AI answers</span>
          <input type="text" value={settings.language} onChange={(event) => updateSettings({ language: event.target.value })} onBlur={(event) => !event.target.value.trim() && updateSettings({ language: 'English' })} />
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.autoRoll} onChange={(event) => updateSettings({ autoRoll: event.target.checked })} />
          <span>Roll dice automatically instead of waiting for my click</span>
        </label>
      </div>
      <div className="section stack">
        <h3>Graphics</h3>
        <label className="field">
          <span>Scenes</span>
          <select value={settings.graphics} onChange={(event) => updateSettings({ graphics: event.target.value as '3d' | 'flat' })}>
            <option value="3d">3D</option>
            <option value="flat">Flat map (faster)</option>
          </select>
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.motion === 'reduced'} onChange={(event) => updateSettings({ motion: event.target.checked ? 'reduced' : 'full' })} />
          <span>Reduce motion: no screen shake or big animations</span>
        </label>
      </div>
      <div className="section">
        <h3>Saves</h3>
        <div className="small muted">
          {saveWhere === 'account' ? 'Kept in your Claude account, private to you.' : saveWhere === 'browser' ? 'Kept in this browser only. Export a file to keep a copy.' : 'Checking…'}
        </div>
      </div>
    </Drawer>
  )
}

export function SavesDrawer(props: { onClose: () => void; inGame?: boolean }) {
  const { saves, saveNow, load, remove, exportCurrent, importFile, quitToTitle, busy, saveWhere, refreshSaves } = useStore()
  useEffect(() => {
    void refreshSaves()
  }, [refreshSaves])
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const file = useRef<HTMLInputElement>(null)

  async function download() {
    try {
      if (await exportCurrent()) setMessage('Exported.')
    } catch {
      setMessage('The file was not saved.')
    }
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
          <div className="small muted">The game saves itself after every turn{saveWhere === 'account' ? ', to your Claude account' : ', in this browser'}. Use these for extra copies.</div>
          <div className="row">
            <input type="text" placeholder="Name this save" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
            <button className="primary" disabled={busy} style={{ whiteSpace: 'nowrap' }} onClick={() => { void saveNow(name).then(() => setMessage('Saved.'), () => setMessage('That save did not go through. Try again.')); setName('') }}>Save now</button>
          </div>
          <div className="row">
            <button onClick={() => void download()}>Export to a file</button>
            <button disabled={busy} onClick={quitToTitle}>Back to main menu</button>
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
                <button disabled={busy} onClick={() => void load(save.id).catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'That save could not be loaded.'))}>Load</button>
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

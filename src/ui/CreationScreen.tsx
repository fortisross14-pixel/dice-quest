import { TASTE_TOPICS, TASTE_WORDS, fullTemperament, type Hours, type Pace, type ReadingTaste, type SocialNeed, type Taste, type TasteTopic } from '../engine/needs'
import { useState } from 'react'
import { PREMADES } from '../content/world'
import { blankSheet, sheetLimits, validateSheet, type CharacterSheet } from '../engine/character'
import {
  ATTRIBUTES, ATTRIBUTE_NAMES, CREATION, KNACKS, KNACK_IDS, SKILLS, SKILL_IDS, TALENTS, TALENT_IDS,
  baseMaxHp, baseMaxStrain,
  type AttributeId, type KnackId,
} from '../engine/rules'
import { useStore } from '../store/store'
import { signed } from './common'

const VALUES = [3, 2, 1, 0, -1]

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item]
}

function SheetEditor(props: { sheet: CharacterSheet; onChange: (sheet: CharacterSheet) => void }) {
  const { sheet, onChange } = props
  const limits = sheetLimits(sheet.knack)
  const set = (patch: Partial<CharacterSheet>) => onChange({ ...sheet, ...patch })

  // Choosing a value swaps it with whichever attribute held it, so the six
  // values always stay the standard set.
  function setAttribute(id: AttributeId, value: number) {
    const attributes = { ...sheet.attributes }
    const other = ATTRIBUTES.find((entry) => entry !== id && attributes[entry] === value)
    if (other) attributes[other] = attributes[id]
    attributes[id] = value
    set({ attributes })
  }

  const hp = baseMaxHp(sheet.attributes.grit, 1) + sheet.talents.reduce((sum, id) => sum + (TALENTS[id].maxHp ?? 0), 0)
  const strain = sheet.knack ? baseMaxStrain(1) + sheet.talents.reduce((sum, id) => sum + (TALENTS[id].maxStrain ?? 0), 0) : 0

  return (
    <div className="card stack" data-testid="sheet-editor">
      <div className="row">
        <label className="field grow">
          <span>Name</span>
          <input type="text" value={sheet.name} maxLength={40} onChange={(event) => set({ name: event.target.value })} />
        </label>
        <label className="field">
          <span>Gender</span>
          <select value={sheet.gender ?? ''} onChange={(event) => set({ gender: (event.target.value || undefined) as CharacterSheet['gender'] })}>
            <option value="">Not stated</option>
            <option value="woman">Woman</option>
            <option value="man">Man</option>
            <option value="nonbinary">Non-binary</option>
          </select>
        </label>
        <label className="field grow">
          <span>Who they are</span>
          <input type="text" value={sheet.concept} maxLength={80} placeholder="e.g. night-shift locksmith" onChange={(event) => set({ concept: event.target.value })} />
        </label>
      </div>

      <div>
        <h3>Attributes · health {hp}{sheet.knack ? ` · strain ${strain}` : ''}</h3>
        <div className="attr-grid">
          {ATTRIBUTES.map((id) => (
            <label className="field" key={id}>
              <span>{ATTRIBUTE_NAMES[id]}</span>
              <select value={sheet.attributes[id]} onChange={(event) => setAttribute(id, Number(event.target.value))}>
                {VALUES.map((value) => <option key={value} value={value}>{signed(value)}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Knack (optional)</span>
        <select value={sheet.knack ?? 'none'} onChange={(event) => set({ knack: event.target.value === 'none' ? null : (event.target.value as KnackId) })}>
          <option value="none">No knack: one more skill and two more talents</option>
          {KNACK_IDS.map((id) => <option key={id} value={id}>{KNACKS[id].name}: {KNACKS[id].theme}</option>)}
        </select>
      </label>

      <div>
        <h3>Trained skills · {sheet.trained.length} of {limits.trained}</h3>
        <div className="pick-grid">
          {SKILL_IDS.map((id) => (
            <button key={id} className={`pick${sheet.trained.includes(id) ? ' on' : ''}`} onClick={() => set({ trained: toggle(sheet.trained, id) })}>
              {SKILLS[id].name} <small>{ATTRIBUTE_NAMES[SKILLS[id].attribute]}</small>
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3>Talents · {sheet.talents.length} of {limits.talents}</h3>
        <div className="pick-grid talents">
          {TALENT_IDS.map((id) => (
            <button key={id} className={`pick${sheet.talents.includes(id) ? ' on' : ''}`} title={TALENTS[id].summary} onClick={() => set({ talents: toggle(sheet.talents, id) })}>
              {TALENTS[id].name} <small>{TALENTS[id].summary.replace(/\.$/, '')}</small>
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Carrying (up to {CREATION.maxGear}, separated by commas)</span>
        <input
          type="text"
          value={sheet.gear.join(', ')}
          onChange={(event) => set({ gear: event.target.value.split(',').map((entry) => entry.trimStart()) })}
          onBlur={() => set({ gear: sheet.gear.map((entry) => entry.trim()).filter(Boolean) })}
        />
      </label>
      <div className="temperament">
        <label className="field grow">
          <span>Company</span>
          <select value={fullTemperament(sheet).social} onChange={(event) => set({ temperament: { ...fullTemperament(sheet), social: event.target.value as SocialNeed } })}>
            <option value="loner">A loner: rarely misses company</option>
            <option value="balanced">Balanced</option>
            <option value="social">A social butterfly: needs people often</option>
          </select>
        </label>
        <label className="field grow">
          <span>Books</span>
          <select value={fullTemperament(sheet).reading} onChange={(event) => set({ temperament: { ...fullTemperament(sheet), reading: event.target.value as ReadingTaste } })}>
            <option value="loves">Loves reading: it's fun</option>
            <option value="neutral">Can take or leave a book</option>
            <option value="dislikes">Finds reading a chore</option>
          </select>
        </label>
        <label className="field grow">
          <span>Energy</span>
          <select value={fullTemperament(sheet).pace} onChange={(event) => set({ temperament: { ...fullTemperament(sheet), pace: event.target.value as Pace } })}>
            <option value="active">Active: exercise is fun, the sofa is boring</option>
            <option value="balanced">Neither active nor lazy</option>
            <option value="lazy">Lazy: loves the sofa, hates the gym</option>
          </select>
        </label>
        <label className="field grow">
          <span>Hours</span>
          <select value={fullTemperament(sheet).hours} onChange={(event) => set({ temperament: { ...fullTemperament(sheet), hours: event.target.value as Hours } })}>
            <option value="owl">A night owl: tires late, slow mornings</option>
            <option value="either">Normal hours</option>
            <option value="lark">An early bird: bright mornings, fades at night</option>
          </select>
        </label>
        {(Object.keys(TASTE_TOPICS) as TasteTopic[]).map((topic) => (
          <label className="field grow" key={topic}>
            <span>{TASTE_TOPICS[topic]}</span>
            <select value={fullTemperament(sheet)[topic]} onChange={(event) => set({ temperament: { ...fullTemperament(sheet), [topic]: event.target.value as Taste } })}>
              {(['loves', 'neutral', 'dislikes'] as Taste[]).map((taste) => <option key={taste} value={taste}>{TASTE_WORDS[topic][taste]}</option>)}
            </select>
          </label>
        ))}
      </div>
      <label className="field">
        <span>About them</span>
        <textarea rows={2} value={sheet.description} maxLength={600} onChange={(event) => set({ description: event.target.value })} />
      </label>
      <label className="field">
        <span>What drives them</span>
        <textarea rows={2} value={sheet.hook} maxLength={300} onChange={(event) => set({ hook: event.target.value })} />
      </label>
    </div>
  )
}

export function CreationScreen() {
  const { describeCharacter, newGame, go, canDescribe } = useStore()
  const aiReady = useStore((state) => state.ai === 'on') && canDescribe()
  const [sheet, setSheet] = useState<CharacterSheet | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [description, setDescription] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  const creating = useStore((state) => state.creating)

  const cleaned = sheet ? { ...sheet, gear: sheet.gear.map((entry) => entry.trim()).filter(Boolean) } : null
  const problems = cleaned ? validateSheet(cleaned) : []

  async function ask() {
    setAsking(true)
    setError('')
    try {
      setSheet(await describeCharacter(description))
      setPicked(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong.')
    } finally {
      setAsking(false)
    }
  }

  return (
    <div className="screen">
      <div className="sheet-page">
        <header>
          <h1>Who are you in Saint Corvin?</h1>
          <span className="muted">Anyone you can describe.</span>
          <button className="ghost" style={{ marginLeft: 'auto' }} onClick={() => go('title')}>Back</button>
        </header>
        <div className="columns">
          <div className="stack">
            <div className="card stack">
              <h2>Describe your own</h2>
              <textarea
                rows={5}
                placeholder="A retired stage magician who drives a taxi at night and owes money to the wrong people…"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
              <button className="primary" disabled={!aiReady || asking || description.trim().length < 10} onClick={() => void ask()}>
                {asking ? 'Claude is writing your sheet…' : 'Create from this description'}
              </button>
              {!aiReady && <div className="small muted">This needs the AI, which is off right now. Pick a ready-made character or start from a blank sheet.</div>}
              {error && <div className="notice bad">{error}</div>}
            </div>
            <div className="card stack">
              <h2>Or pick someone ready-made</h2>
              {PREMADES.map((premade, index) => (
                <button
                  key={premade.sheet.name}
                  className={`premade${picked === index ? ' selected' : ''}`}
                  onClick={() => { setSheet(structuredClone(premade.sheet)); setPicked(index) }}
                >
                  <strong>{premade.sheet.name}</strong>
                  <span>{premade.sheet.concept}. </span>
                  <span className="muted">{premade.tagline}</span>
                </button>
              ))}
              <button className="ghost" onClick={() => { setSheet(blankSheet()); setPicked(null) }}>Start from a blank sheet</button>
            </div>
          </div>

          {sheet ? (
            <div className="stack">
              <SheetEditor sheet={sheet} onChange={setSheet} />
              {problems.length > 0 && (
                <div className="notice bad">
                  {problems.map((problem) => <div key={problem}>{problem}</div>)}
                </div>
              )}
              <div className="card stack">
                <h2>Why are you coming to Saint Corvin?</h2>
                <textarea
                  rows={2}
                  maxLength={240}
                  aria-label="Why are you coming to Saint Corvin?"
                  placeholder="Optional. A job that fell through, an inheritance, running from something… Leave it empty and the town decides."
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
                <div className="small muted">You arrive knowing nobody. Every new game has a different town: different people, secrets and jobs.</div>
              </div>
              <div className="row">
                <button className="primary" style={{ padding: '12px 28px', fontSize: 17 }} disabled={problems.length > 0 || !!creating} onClick={() => cleaned && void newGame(cleaned, reason)}>
                  {creating ? 'Writing the town…' : 'Arrive in town'}
                </button>
                <span className="muted small">{creating ?? 'You can adjust anything above first. The rules keep every character fair.'}</span>
              </div>
            </div>
          ) : (
            <div className="card">
              <h2>Your character sheet appears here</h2>
              <p className="muted">Describe someone on the left, or pick a ready-made character. You will be able to change every part of the sheet before you start.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

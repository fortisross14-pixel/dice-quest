import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GRADE_LABELS } from '../engine/checks'
import { formatClock, formatTime, partyMembers } from '../engine/state'
import { clockLabel } from '../engine/calendar'
import { AgendaDrawer } from './Agenda'
import { DisplayName } from '../engine/people'
import { SPEED, currentFighter, isPartyTurn, nearestExit } from '../engine/combat'
import { approvalLabel, approvalOf } from '../engine/party'
import { HEAT_WARY, heatLabel } from '../engine/world'
import { distance } from '../engine/map'
import type { CheckPreview, CheckResult, GameState, LogBlock } from '../engine/types'
import { useShownGame, useStore } from '../store/store'
import { Folded, Token, signed } from './common'
import { Icon, type IconName } from './icons'
import { CityMap } from './CityMap'
import { InventoryDrawer, JournalDrawer, SavesDrawer, SettingsDrawer, SheetDrawer } from './Panels'
import { ScenePanel } from './ScenePanel'
import { ActivitySheet } from './Activities'
import { activitiesHere } from '../play/activities'
import { LOW_NEED, NEED_IDS, NEED_LOW, NEED_NAMES, type NeedId, type Needs } from '../engine/needs'
import { SKILLS } from '../engine/rules'
import { PeopleDrawer, PersonDrawer } from './People'

/** True on a phone-sized screen (the layout switch in theme.css). */
function useNarrow(): boolean {
  const query = '(max-width: 760px)'
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches)
  useEffect(() => {
    const list = window.matchMedia?.(query)
    if (!list) return
    const update = () => setNarrow(list.matches)
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [])
  return narrow
}

// --- Needs ------------------------------------------------------------------------

const NEED_ICONS: Record<NeedId, IconName> = { food: 'food', energy: 'bolt', social: 'chat', fun: 'spark' }

/** Four small bars: food, energy, social, fun. Low ones turn red and say so. */
function NeedsBars(props: { needs: Needs }) {
  return (
    <div className="needs" aria-label="Needs">
      {NEED_IDS.map((need) => {
        const value = Math.round(props.needs[need])
        return (
          <div key={need} className={`need${value < LOW_NEED ? ' low' : value < 40 ? ' mid' : ''}`} title={`${NEED_NAMES[need]} ${value}/100${value < LOW_NEED ? ` · ${NEED_LOW[need]}` : ''}`} aria-label={`${NEED_NAMES[need]} ${value} of 100`}>
            <Icon name={NEED_ICONS[need]} size={13} />
            <span className="need-track"><i style={{ width: `${value}%` }} /></span>
          </div>
        )
      })}
    </div>
  )
}

// --- Top bar -------------------------------------------------------------------

const MENU: { modal: 'map' | 'sheet' | 'inventory' | 'agenda' | 'journal' | 'saves' | 'settings' | 'people'; label: string; icon: IconName; key: string }[] = [
  { modal: 'map', label: 'City map', icon: 'map', key: 'M' },
  { modal: 'sheet', label: 'Character', icon: 'person', key: 'C' },
  { modal: 'people', label: 'People', icon: 'people', key: 'P' },
  { modal: 'inventory', label: 'Inventory', icon: 'bag', key: 'I' },
  { modal: 'agenda', label: 'Agenda', icon: 'calendar', key: 'A' },
  { modal: 'journal', label: 'Journal', icon: 'book', key: 'J' },
  { modal: 'saves', label: 'Saves', icon: 'save', key: 'S' },
  { modal: 'settings', label: 'Settings', icon: 'gear', key: 'O' },
]

function TopBar(props: { game: GameState }) {
  const { game } = props
  const ai = useStore((state) => state.ai)
  const saveProblem = useStore((state) => state.saveProblem)
  const openModal = useStore((state) => state.openModal)
  const [menu, setMenu] = useState(false)
  const here = game.locations[game.currentLocationId]
  const player = game.actors[game.playerId]
  const heat = game.heat?.[here.district] ?? 0
  return (
    <div className="topbar">
      <div className="brand"><Icon name="spark" size={18} /> Dice <span>Quest</span></div>
      <div className="place"><b>{here.name}</b><span>{here.district}</span></div>
      <div className="pill time" title={formatClock(game.clock)}><Icon name="clock" size={16} /><b className="hide-narrow">{clockLabel(game)}</b> <span className="hide-narrow">{formatTime(game.clock.minute)} · day {game.clock.day}</span><b className="narrow-inline">{clockLabel(game).slice(0, 3)} {formatTime(game.clock.minute)}</b></div>
      <div className="pill money" title="Money"><Icon name="coin" size={16} /><b>${game.party.money}</b></div>
      {/* On a phone the party bar moves up here: health at a glance. */}
      <button className="pill hp only-narrow" onClick={() => openModal('sheet')} title="Health" aria-label={`Health ${player.hp} of ${player.maxHp}`}>
        <Icon name="heart" size={16} /><b>{player.hp}</b><span>/{player.maxHp}</span>
      </button>
      {(() => {
        const needs = player.needs
        if (!needs) return null
        const lowest = NEED_IDS.reduce((a, b) => (needs[a] <= needs[b] ? a : b))
        if (needs[lowest] >= 40) return null
        return (
          <button className={`pill need-pill${needs[lowest] < LOW_NEED ? ' low' : ''}`} onClick={() => openModal('sheet')} title={`${NEED_NAMES[lowest]} ${Math.round(needs[lowest])}/100`} aria-label={`${NEED_LOW[lowest]}: ${NEED_NAMES[lowest]} ${Math.round(needs[lowest])} of 100`}>
            <Icon name={NEED_ICONS[lowest]} size={16} /><span>{NEED_LOW[lowest]}</span>
          </button>
        )
      })()}
      {heat > 0 && (
        <div className={`stat heat${heat >= HEAT_WARY ? ' bad' : ''}`} title="How much the police and gangs are looking for you in this district. It cools a point a day.">
          <Icon name="flame" size={16} /><span className="hide-narrow">Heat</span> <b>{heat}</b>/10<span className="hide-narrow"> · {heatLabel(heat)}</span>
        </div>
      )}
      {player.pendingTalents ? (
        <button className="stat level-up" onClick={() => openModal('sheet')}><Icon name="star" size={16} /> <span>Level up!</span></button>
      ) : null}
      <button
        className={`stat ai-badge ${ai} hide-narrow`}
        title="What reads your typed lines. Click for details."
        onClick={() => openModal('settings')}
      >
        <Icon name="ai" size={16} />{ai === 'on' ? 'AI on' : ai === 'checking' ? 'AI…' : ai === 'paused' ? 'AI paused' : 'AI off'}
      </button>
      {saveProblem && <div className="stat bad" title={saveProblem}>Save issue</div>}
      <nav className="hud-nav" aria-label="Game menu">
        {MENU.map((item) => (
          <button key={item.modal} onClick={() => openModal(item.modal)} title={`${item.label} (${item.key})`} aria-label={item.label} aria-keyshortcuts={item.key}>
            <Icon name={item.icon} /><span>{item.label}</span>
          </button>
        ))}
      </nav>
      <button className="menu-button" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(true)}><Icon name="menu" size={22} /></button>
      {menu && <GameMenu game={game} onClose={() => setMenu(false)} />}
    </div>
  )
}

/** The phone's game menu: big tiles for every screen, and the status that no longer fits the bar. */
function GameMenu(props: { game: GameState; onClose: () => void }) {
  const { game, onClose } = props
  const ai = useStore((state) => state.ai)
  const openModal = useStore((state) => state.openModal)
  const quitToTitle = useStore((state) => state.quitToTitle)
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    first.current?.focus()
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="overlay center" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="game-menu panel" role="dialog" aria-label="Menu">
        <header>
          <h2>Menu</h2>
          <button className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="menu-tiles">
          {MENU.map((item, index) => (
            <button key={item.modal} ref={index === 0 ? first : undefined} onClick={() => { onClose(); openModal(item.modal) }}>
              <Icon name={item.icon} size={28} /><span>{item.label}</span>
            </button>
          ))}
        </div>
        <div className="menu-status">
          <span><Icon name="clock" size={16} /> {formatClock(game.clock)}</span>
          <span><Icon name="ai" size={16} /> {ai === 'on' ? 'Claude reads what you type' : ai === 'paused' ? 'AI paused for now' : 'AI off: keywords only'}</span>
        </div>
        <button className="ghost" onClick={() => { onClose(); quitToTitle() }}>Back to main menu</button>
      </div>
    </div>
  )
}

// --- Rolls ---------------------------------------------------------------------

function RollParts(props: { roll: CheckPreview; die?: number }) {
  return (
    <div className="parts">
      {props.die !== undefined && <><span>Die</span><b>{props.die}</b></>}
      {props.roll.parts.map((part) => (
        <span key={part.label} style={{ display: 'contents' }}><span>{part.label}</span><b>{signed(part.value)}</b></span>
      ))}
      <span>Needed</span><b>{props.roll.target}</b>
    </div>
  )
}

function RollHead(props: { roll: CheckPreview }) {
  const { roll } = props
  const twice = roll.spec.advantage === 'advantage' ? ' · two dice, keep the better'
    : roll.spec.advantage === 'disadvantage' ? ' · two dice, keep the worse' : ''
  return (
    <>
      <div className="head">
        <span className="what">{roll.actorName} · {roll.skillName}</span>
        <span className="target">{roll.difficultyName} · needs {roll.target}{twice}</span>
      </div>
      {roll.spec.reason && <div className="reason">{roll.spec.reason}</div>}
    </>
  )
}

function RollOutcome(props: { result: CheckResult }) {
  const { result } = props
  const [why, setWhy] = useState(false)
  return (
    <>
      <div className="body">
        <div className={`die landed${result.die === 20 ? ' crit' : result.die === 1 ? ' fumble' : ''}`}>{result.die}</div>
        <div className="sum">
          <div className={`grade ${result.success ? 'success' : 'failure'}`}>
            <Icon name={result.success ? 'check' : 'cross'} size={18} /> {GRADE_LABELS[result.grade]}
          </div>
          <div>{result.die} {signed(result.bonus)} = <b>{result.total}</b> <span className="muted">needed {result.target}</span></div>
        </div>
        <button className="link small" style={{ marginLeft: 'auto' }} onClick={() => setWhy(!why)}>{why ? 'Hide' : 'Why this number?'}</button>
      </div>
      {why && <RollParts roll={result} die={result.die} />}
    </>
  )
}

/** The live roll: waits for the player's click, shakes the die, then shows the result. */
function PendingRollCard() {
  const pending = useStore((state) => state.pendingRoll)
  const autoRoll = useStore((state) => state.settings.autoRoll)
  const rollNow = useStore((state) => state.rollNow)
  const finishRoll = useStore((state) => state.finishRoll)
  const cancelRoll = useStore((state) => state.cancelRoll)
  const [face, setFace] = useState(20)
  const [settled, setSettled] = useState(false)
  const result = pending?.result ?? null

  useEffect(() => {
    if (!pending || result || !autoRoll) return
    const timer = setTimeout(rollNow, 500)
    return () => clearTimeout(timer)
  }, [pending, result, autoRoll, rollNow])

  useEffect(() => {
    if (!result) return
    setSettled(false)
    const spin = setInterval(() => setFace(1 + Math.floor(Math.random() * 20)), 60)
    const settle = setTimeout(() => { clearInterval(spin); setSettled(true) }, 700)
    const done = setTimeout(finishRoll, 1900)
    return () => { clearInterval(spin); clearTimeout(settle); clearTimeout(done) }
  }, [result, finishRoll])

  if (!pending) return null
  return (
    <div className={`roll pending${result && settled ? (result.success ? ' won' : ' lost') : ''}`} data-testid="pending-roll">
      <RollHead roll={pending.preview} />
      {result && settled ? (
        <RollOutcome result={result} />
      ) : (
        <div className="body">
          <div className={`die${result ? ' rolling' : ''}`}>{result ? face : '?'}</div>
          {result ? <span className="muted">Rolling…</span> : (
            <>
              <button className="primary roll-button" onClick={rollNow}>Roll the die</button>
              <button className="ghost" onClick={cancelRoll}>Don't do it</button>
              <span className="muted small">You add {signed(pending.preview.bonus)}</span>
            </>
          )}
        </div>
      )}
      {!result && <RollParts roll={pending.preview} />}
    </div>
  )
}

// --- Story panel ---------------------------------------------------------------

function Block(props: { block: LogBlock }) {
  const { block } = props
  const game = useStore((state) => state.game)
  const openPerson = useStore((state) => state.openPerson)
  const actors = game?.actors ?? {}
  switch (block.kind) {
    case 'player':
      return <div className="block player">{block.text}</div>
    case 'narration':
      return <div className="block narration"><Folded text={block.text} limit={130} lead={70} /></div>
    case 'system':
      return <div className="block system">{block.text}</div>
    case 'intent':
      return <div className="block intent">{block.text}</div>
    case 'speech': {
      const speaker = block.speakerId ? actors[block.speakerId] : undefined
      return (
        <div className="block speech">
          {speaker?.persona ? (
            <button className="face-button" onClick={() => openPerson(speaker.id, 'chat')} aria-label={`About ${block.speaker}`} title="Who is this?">
              <Token name={block.speaker.startsWith('A ') || block.speaker.startsWith('An ') ? '?' : block.speaker} actor={speaker} small />
            </button>
          ) : (
            <Token name={block.speaker.startsWith('A ') || block.speaker.startsWith('An ') ? '?' : block.speaker} actor={speaker} small />
          )}
          <div className="bubble">
            <span className="speaker">{block.speaker}</span>
            <Folded text={block.text} limit={70} lead={50} />
          </div>
        </div>
      )
    }
    case 'effects':
      return (
        <div className="effects" aria-label="What changed">
          {block.effects.map((effect, index) => (
            effect.actorId && actors[effect.actorId]
              ? <button key={index} className={`effect ${effect.tone}`} onClick={() => openPerson(effect.actorId!, 'chat')}><Icon name={effect.icon} size={15} />{effect.text}</button>
              : <span key={index} className={`effect ${effect.tone}`}><Icon name={effect.icon} size={15} />{effect.text}</span>
          ))}
        </div>
      )
    case 'chips':
      return (
        <div className="chips">
          {block.chips.map((chip, index) => <span key={index} className={`chip ${chip.tone}`}>{chip.text}</span>)}
        </div>
      )
    case 'roll':
      return (
        <div className="roll">
          <RollHead roll={block.result} />
          <RollOutcome result={block.result} />
        </div>
      )
  }
}

/** Splits the story into turns: each starts with what the player did. */
function turnsOf(log: LogBlock[]): LogBlock[][] {
  const turns: LogBlock[][] = []
  for (const block of log) {
    if (block.kind === 'player' || turns.length === 0) turns.push([block])
    else turns[turns.length - 1].push(block)
  }
  return turns
}

function StoryPanel(props: { game: GameState }) {
  const { game } = props
  const status = useStore((state) => state.status)
  const pendingRoll = useStore((state) => state.pendingRoll)
  const error = useStore((state) => state.error)
  const busy = useStore((state) => state.busy)
  const retry = useStore((state) => state.retry)
  const useBestGuess = useStore((state) => state.useBestGuess)
  const cancelTurn = useStore((state) => state.cancelTurn)
  const begin = useStore((state) => state.begin)
  const end = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [game.log.length, status, pendingRoll, error])

  return (
    <section className="story" aria-label="Story">
      <div className="story-log" data-testid="story-log">
        {turnsOf(game.log).map((turn, index, all) => (
          <div key={turn[0].id} className={`turn${index === all.length - 1 ? ' latest' : index < all.length - 3 ? ' old' : ''}`}>
            {turn.map((block) => <Block key={block.id} block={block} />)}
          </div>
        ))}
        <PendingRollCard />
        {status && !pendingRoll && <div className="thinking">{status}</div>}
        {error && (
          <div className="notice bad stack" role="alert">
            <div><b>{error.message}</b></div>
            <div className="row">
              <button className="primary" onClick={() => void retry()}>Try again</button>
              {error.canGuess && <button onClick={() => void useBestGuess()}>Use the keyword reading</button>}
              <button onClick={cancelTurn}>Cancel</button>
            </div>
            <div className="small muted">Nothing has happened in the game yet.</div>
          </div>
        )}
        {game.log.length === 0 && !busy && !error && (
          <div className="stack" style={{ alignItems: 'flex-start' }}>
            <div className="muted">The story has not started yet.</div>
            <button className="primary" onClick={() => void begin()}>Begin the story</button>
          </div>
        )}
        <div ref={end} />
      </div>
    </section>
  )
}

// --- Action bar ----------------------------------------------------------------

function ActionBar(props: { game: GameState; locked: boolean; text: string; setText: (text: string) => void; inputRef: React.RefObject<HTMLTextAreaElement | null>; talkingTo: { prefix: string; label: string } | null; endTalk: () => void }) {
  const { game, locked, text, setText, inputRef, talkingTo, endTalk } = props
  const act = useStore((state) => state.act)
  const choose = useStore((state) => state.choose)
  const reading = useStore((state) => state.status !== null && state.pendingRoll === null)
  const cancelTurn = useStore((state) => state.cancelTurn)
  const ai = useStore((state) => state.ai)
  const openModal = useStore((state) => state.openModal)
  const started = game.log.length > 0
  const narrow = useNarrow()
  const doIntent = useStore((state) => state.doIntent)
  const todoOpen = useStore((state) => state.todoOpen)
  const setTodoOpen = useStore((state) => state.setTodoOpen)
  const todo = game.combat ? [] : activitiesHere(game)

  function send() {
    if (locked || !text.trim()) return
    // A line that names someone else is sent as written.
    const addressed = talkingTo && !/^(to|with) /i.test(text.trim()) ? `${talkingTo.prefix}${text}` : text
    void act(addressed)
    setText('')
  }

  return (
    <div className="actionbar">
      <div className="party">
        {partyMembers(game).map((member) => (
          <button key={member.id} className="member ghost" onClick={() => openModal('sheet')} title="Open character sheet">
            <Token name={member.name} actor={member} party small />
            <div>
              <div className="name">{member.name}</div>
              {member.id !== game.playerId && <div className="bar-label"><span>{approvalLabel(approvalOf(member))}</span><span>{approvalOf(member)}</span></div>}
              <div className="bar"><i style={{ width: `${(100 * member.hp) / member.maxHp}%` }} /></div>
              <div className="bar-label"><span>Health</span><span>{member.hp}/{member.maxHp}</span></div>
              {member.maxStrain > 0 && (
                <>
                  <div className="bar strain"><i style={{ width: `${(100 * member.strain) / member.maxStrain}%` }} /></div>
                  <div className="bar-label"><span>Strain</span><span>{member.strain}/{member.maxStrain}</span></div>
                </>
              )}
              {member.needs && <NeedsBars needs={member.needs} />}
            </div>
          </button>
        ))}
      </div>
      {game.combat ? <CombatBar game={game} locked={locked} /> : (
      <div className="choices" data-testid="choices">
        {todo.length > 0 && (
          <button className="todo-button" disabled={locked} onClick={() => setTodoOpen(true)}><Icon name="spark" size={15} /> Things to do here ({todo.length})</button>
        )}
        {game.choices.map((choice) => (
          <button key={choice.label} disabled={locked} onClick={() => void choose(choice)}>{choice.label}</button>
        ))}
        {game.choices.length === 0 && <span className="muted small">{locked ? '' : started ? 'Type what you do, or click something in the scene.' : ''}</span>}
      </div>
      )}
      {todoOpen && (
        <ActivitySheet
          game={game}
          locked={locked}
          onClose={() => setTodoOpen(false)}
          onDo={(activity, skill) => {
            setTodoOpen(false)
            void doIntent({ kind: 'action', verb: 'activity', item: activity.id, ...(skill ? { skill } : {}) }, skill ? `${activity.label}: ${SKILLS[skill].name}` : activity.label)
          }}
        />
      )}
      <div className="say">
        {talkingTo && (
          <div className="conversation-bar" role="status">
            <Icon name="chat" size={16} />
            <span className="grow">Talking to <b>{talkingTo.label}</b></span>
            <button className="leave" onClick={endTalk} title="Leave the conversation (Esc)" aria-label={`Leave the conversation with ${talkingTo.label}`}>
              <Icon name="close" size={14} /> Leave
            </button>
          </div>
        )}
        <textarea
          ref={inputRef}
          aria-label="What do you do?"
          placeholder={talkingTo ? `Say something to ${talkingTo.label}…` : narrow ? (game.combat ? 'What do you do in the fight?' : 'What do you do?') : game.combat ? 'In a fight: "throw the chair at him", "tell them to back off"… or use the map.' : ai === 'on' ? 'Do or ask anything… "Kick that guy\'s ass!", "Is the bartender lying?" Then press Enter.' : 'Type what you do: "what\'s your name?", "anything going on?", "buy noodles", "go to the Stopped Clock".'}
          value={text}
          disabled={!started}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              send()
            }
          }}
        />
        {reading ? (
          <button onClick={cancelTurn}>Stop</button>
        ) : (
          <button className="primary" disabled={locked || !text.trim()} onClick={send}>Do it</button>
        )}
      </div>
    </div>
  )
}

// --- Fights ---------------------------------------------------------------------

function CombatBar(props: { game: GameState; locked: boolean }) {
  const { game, locked } = props
  const combatAct = useStore((state) => state.combatAct)
  const combat = game.combat!
  const myTurn = isPartyTurn(game)
  const fighter = currentFighter(game)
  const me = myTurn && fighter ? fighter : game.actors[game.playerId]
  const who = me.id === game.playerId ? 'Your turn' : `${me.name.split(' ')[0]}'s turn (you control them)`
  const exit = me.pos ? nearestExit(game, me.pos) : null
  const nearDoor = !!exit && !!me.pos && distance(me.pos, exit.point) <= 1
  return (
    <div className="combat-bar" data-testid="combat-bar">
      <div className="head">
        <b>Fight · round {combat.round}</b>
        <span className="muted small">
          {myTurn
            ? `${who} · ${SPEED - combat.moved} moves left · action ${combat.acted ? 'used' : 'ready'}`
            : 'Their turn…'}
        </span>
      </div>
      <div className="order">
        {combat.order.map((id, index) => {
          const actor = game.actors[id]
          const out = actor.hp <= 0 || actor.conditions.includes('downed') || actor.locationId !== game.currentLocationId || (!combat.enemies.includes(id) && !game.party.memberIds.includes(id))
          return (
            <span key={id} className={`${index === combat.turn ? 'now' : ''} ${combat.enemies.includes(id) ? 'foe' : ''} ${out ? 'out' : ''}`}>
              {id === game.playerId ? 'You' : DisplayName(actor)} {actor.hp}/{actor.maxHp}
            </span>
          )
        })}
      </div>
      <div className="row">
        <button disabled={locked || !myTurn || combat.acted} onClick={() => void combatAct({ type: 'hunker' })} title="+2 Defense until your next turn. Ends your turn.">Take cover</button>
        <button disabled={locked || !myTurn || !nearDoor} onClick={() => void combatAct({ type: 'flee' })} title={nearDoor ? 'Run out of the nearest door' : 'Get next to a door first'}>Run for it</button>
        <button className="primary" disabled={locked || !myTurn} onClick={() => void combatAct({ type: 'end' })}>End turn</button>
        <span className="muted small">Click a blue tile to move, an enemy to attack. Or type what you do.</span>
      </div>
    </div>
  )
}

// --- Screen --------------------------------------------------------------------

export function GameScreen() {
  const game = useShownGame()
  const modal = useStore((state) => state.modal)
  const openModal = useStore((state) => state.openModal)
  const travelTo = useStore((state) => state.travelTo)
  const busy = useStore((state) => state.busy)
  const error = useStore((state) => state.error)
  const restoredText = useStore((state) => state.restoredText)
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (restoredText) setText(restoredText)
  }, [restoredText])

  // Keyboard shortcuts, when the player is not typing: a letter opens a screen, "/" goes to the input.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.ctrlKey || event.metaKey || event.altKey) return
      // Esc leaves a conversation, even from the input; screens close themselves first.
      if (event.key === 'Escape' && !useStore.getState().modal && !useStore.getState().todoOpen) {
        setTalkingTo(null)
        return
      }
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if (event.key === '/') {
        event.preventDefault()
        inputRef.current?.focus()
        return
      }
      if (useStore.getState().modal) return
      const item = MENU.find((entry) => entry.key === event.key.toUpperCase())
      if (item) {
        event.preventDefault()
        openModal(item.modal)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openModal])

  // Who typed lines go to: set by Talk or "Something else…", shown as a chip in
  // the input, and ended by walking away or leaving, so there is nothing to exit.
  const [talkingTo, setTalkingTo] = useState<{ id: string; prefix: string; label: string } | null>(null)
  function say(prefix: string, targetId?: string, label?: string) {
    if (targetId) {
      setTalkingTo({ id: targetId, prefix, label: label ?? prefix.replace(/^(To|With) /, '').replace(/: $/, '') })
      setText('')
    } else {
      setText(prefix)
    }
    // On a phone the keyboard would cover the map: only focus the box on a big screen.
    if (!window.matchMedia?.('(max-width: 760px)').matches) inputRef.current?.focus()
  }
  const target = talkingTo && game ? game.actors[talkingTo.id] ?? null : null
  const targetObject = talkingTo && game && !target ? game.locations[game.currentLocationId].objects.find((object) => object.id === talkingTo.id) ?? null : null
  const player = game ? game.actors[game.playerId] : null
  const targetPos = target?.pos ?? targetObject?.pos ?? null
  const gap = targetPos && player?.pos ? Math.max(Math.abs(targetPos.x - player.pos.x), Math.abs(targetPos.y - player.pos.y)) : 0
  // The party may still be walking over when the talk starts: only walking away again ends it.
  const reached = useRef(false)
  if (!talkingTo) reached.current = false
  else if (gap <= 3) reached.current = true
  const stillNear = !!talkingTo && !!game && (target ? target.locationId === game.currentLocationId : !!targetObject) && (!reached.current || gap <= 3)
  useEffect(() => {
    if (talkingTo && !stillNear) setTalkingTo(null)
  }, [talkingTo, stillNear])
  if (!game) return null
  const locked = busy || error !== null || game.log.length === 0


  return (
    <div className="game">
      <TopBar game={game} />
      <div className="main">
        <ScenePanel game={game} locked={locked} onSay={say} />
        <StoryPanel game={game} />
      </div>
      <ActionBar game={game} locked={locked} text={text} setText={setText} inputRef={inputRef} talkingTo={stillNear ? talkingTo : null} endTalk={() => setTalkingTo(null)} />

      {modal === 'sheet' && <SheetDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'inventory' && <InventoryDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'journal' && <JournalDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'agenda' && <AgendaDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'saves' && <SavesDrawer onClose={() => openModal(null)} inGame />}
      {modal === 'settings' && <SettingsDrawer onClose={() => openModal(null)} />}
      {modal === 'people' && <PeopleDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'person' && <PersonDrawer game={game} />}
      {modal === 'map' && (
        <CityMap
          game={game}
          locked={locked}
          onClose={() => openModal(null)}
          onTravel={(id) => { openModal(null); void travelTo(id) }}
        />
      )}

    </div>
  )
}

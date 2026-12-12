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
import { CityMap } from './CityMap'
import { InventoryDrawer, JournalDrawer, SavesDrawer, SettingsDrawer, SheetDrawer } from './Panels'
import { ScenePanel } from './ScenePanel'

// --- Top bar -------------------------------------------------------------------

function TopBar(props: { game: GameState }) {
  const { game } = props
  const ai = useStore((state) => state.ai)
  const saveProblem = useStore((state) => state.saveProblem)
  const openModal = useStore((state) => state.openModal)
  const here = game.locations[game.currentLocationId]
  return (
    <div className="topbar">
      <div className="brand">Dice <span>Quest</span></div>
      <div className="place"><b>{here.name}</b><span>{here.district}</span></div>
      <div className="pill" title={formatClock(game.clock)}><b>{clockLabel(game)}</b> {formatTime(game.clock.minute)}<span>day {game.clock.day}</span></div>
      <div className="pill money"><b>${game.party.money}</b></div>
      {(game.heat?.[here.district] ?? 0) > 0 && (
        <div className={`stat heat${(game.heat[here.district] ?? 0) >= HEAT_WARY ? ' bad' : ''}`} title="How much the police and gangs are looking for you in this district. It cools a point a day.">
          Heat <b>{game.heat[here.district]}</b>/10 · {heatLabel(game.heat[here.district])}
        </div>
      )}
      {game.actors[game.playerId].pendingTalents ? (
        <button className="stat level-up" onClick={() => openModal('sheet')}>Level up! Choose a talent</button>
      ) : null}
      <button
        className={`stat ai-badge ${ai}`}
        title="What reads your typed lines. Click for details."
        onClick={() => openModal('settings')}
      >
        {ai === 'on' ? 'AI on' : ai === 'checking' ? 'AI…' : ai === 'paused' ? 'AI paused' : 'AI off'}
      </button>
      {saveProblem && <div className="stat bad" title={saveProblem}>Save issue</div>}
      <nav>
        <button onClick={() => openModal('map')}>City map</button>
        <button onClick={() => openModal('sheet')}>Character</button>
        <button onClick={() => openModal('inventory')}>Inventory</button>
        <button onClick={() => openModal('agenda')}>Agenda</button>
        <button onClick={() => openModal('journal')}>Journal</button>
        <button onClick={() => openModal('saves')}>Saves</button>
        <button onClick={() => openModal('settings')}>Settings</button>
      </nav>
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
        <div className="die">{result.die}</div>
        <div className="sum">
          <div>{result.die} {signed(result.bonus)} = <b>{result.total}</b> <span className="muted">against {result.target}</span></div>
          <div className={`grade ${result.success ? 'success' : 'failure'}`}>{GRADE_LABELS[result.grade]}</div>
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
    <div className="roll pending" data-testid="pending-roll">
      <RollHead roll={pending.preview} />
      {result && settled ? (
        <RollOutcome result={result} />
      ) : (
        <div className="body">
          <div className={`die${result ? ' rolling' : ''}`}>{result ? face : '?'}</div>
          {result ? <span className="muted">Rolling…</span> : (
            <>
              <button className="primary" onClick={rollNow}>Roll the die</button>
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
          <Token name={block.speaker.startsWith('A ') || block.speaker.startsWith('An ') ? '?' : block.speaker} actor={speaker} small />
          <div className="bubble">
            <span className="speaker">{block.speaker}</span>
            <Folded text={block.text} limit={70} lead={50} />
          </div>
        </div>
      )
    }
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

function ActionBar(props: { game: GameState; locked: boolean; text: string; setText: (text: string) => void; inputRef: React.RefObject<HTMLTextAreaElement | null> }) {
  const { game, locked, text, setText, inputRef } = props
  const act = useStore((state) => state.act)
  const choose = useStore((state) => state.choose)
  const reading = useStore((state) => state.status !== null && state.pendingRoll === null)
  const cancelTurn = useStore((state) => state.cancelTurn)
  const ai = useStore((state) => state.ai)
  const openModal = useStore((state) => state.openModal)
  const started = game.log.length > 0

  function send() {
    if (locked || !text.trim()) return
    void act(text)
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
            </div>
          </button>
        ))}
      </div>
      {game.combat ? <CombatBar game={game} locked={locked} /> : (
      <div className="choices" data-testid="choices">
        {game.choices.map((choice) => (
          <button key={choice.label} disabled={locked} onClick={() => void choose(choice)}>{choice.label}</button>
        ))}
        {game.choices.length === 0 && <span className="muted small">{locked ? '' : started ? 'Type what you do, or click something in the scene.' : ''}</span>}
      </div>
      )}
      <div className="say">
        <textarea
          ref={inputRef}
          aria-label="What do you do?"
          placeholder={game.combat ? 'In a fight: "throw the chair at him", "tell them to back off"… or use the map.' : ai === 'on' ? 'Do or ask anything… "Kick that guy\'s ass!", "Is the bartender lying?" Then press Enter.' : 'Type what you do: "what\'s your name?", "anything going on?", "buy noodles", "go to the Stopped Clock".'}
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

  if (!game) return null
  const locked = busy || error !== null || game.log.length === 0

  function say(prefix: string) {
    setText(prefix)
    inputRef.current?.focus()
  }

  return (
    <div className="game">
      <TopBar game={game} />
      <div className="main">
        <ScenePanel game={game} locked={locked} onSay={say} />
        <StoryPanel game={game} />
      </div>
      <ActionBar game={game} locked={locked} text={text} setText={setText} inputRef={inputRef} />

      {modal === 'sheet' && <SheetDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'inventory' && <InventoryDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'journal' && <JournalDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'agenda' && <AgendaDrawer game={game} onClose={() => openModal(null)} />}
      {modal === 'saves' && <SavesDrawer onClose={() => openModal(null)} inGame />}
      {modal === 'settings' && <SettingsDrawer onClose={() => openModal(null)} />}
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

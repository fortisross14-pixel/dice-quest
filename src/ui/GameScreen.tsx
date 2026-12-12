import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GRADE_LABELS } from '../engine/checks'
import { ATTITUDE_LABELS } from '../engine/rules'
import { formatClock, partyMembers, presentActors } from '../engine/state'
import type { Actor, CheckPreview, CheckResult, GameState, LogBlock } from '../engine/types'
import { formatUsd } from '../gm/pricing'
import { useShownGame, useStore } from '../store/store'
import { Dialog, Folded, Token, signed } from './common'
import { InventoryDrawer, JournalDrawer, SavesDrawer, SettingsDrawer, SheetDrawer } from './Panels'

// --- Context menu ------------------------------------------------------------

interface MenuItem {
  label: string
  run: () => void
}

interface MenuState {
  x: number
  y: number
  title: string
  sub: string
  items: MenuItem[]
}

function ContextMenu(props: { menu: MenuState; onClose: () => void }) {
  const { menu, onClose } = props
  useEffect(() => {
    const close = () => onClose()
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  const left = Math.min(menu.x, window.innerWidth - 280)
  const top = Math.min(menu.y, window.innerHeight - 60 - menu.items.length * 36)
  return (
    <div className="context-menu" style={{ left, top }} onMouseDown={(event) => event.stopPropagation()} role="menu">
      <div className="title">{menu.title}</div>
      {menu.sub && <div className="sub">{menu.sub}</div>}
      {menu.items.map((item) => (
        <button key={item.label} role="menuitem" onClick={() => { onClose(); item.run() }}>{item.label}</button>
      ))}
    </div>
  )
}

// --- Top bar -------------------------------------------------------------------

function TopBar(props: { game: GameState }) {
  const { game } = props
  const sessionUsd = useStore((state) => state.sessionUsd)
  const limit = useStore((state) => state.settings.sessionLimitUsd)
  const openModal = useStore((state) => state.openModal)
  const here = game.locations[game.currentLocationId]
  return (
    <div className="topbar">
      <div className="brand">Dice <span>Quest</span></div>
      <div className="stat"><b>{here.name}</b> · {here.district}</div>
      <div className="stat">{formatClock(game.clock)}</div>
      <div className="stat"><b>${game.party.money}</b></div>
      <div className="stat" title="Estimated cost of AI turns since you opened the page">
        {game.demo ? 'Demo · free' : <>Session <b>{formatUsd(sessionUsd)}</b> of {formatUsd(limit)}</>}
      </div>
      <nav>
        <button onClick={() => openModal('sheet')}>Character</button>
        <button onClick={() => openModal('inventory')}>Inventory</button>
        <button onClick={() => openModal('journal')}>Journal</button>
        <button onClick={() => openModal('saves')}>Saves</button>
        <button onClick={() => openModal('settings')}>Settings</button>
      </nav>
    </div>
  )
}

// --- Scene panel ---------------------------------------------------------------

function ScenePanel(props: { game: GameState; locked: boolean; onSay: (prefix: string) => void }) {
  const { game, locked, onSay } = props
  const act = useStore((state) => state.act)
  const travelTo = useStore((state) => state.travelTo)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const here = game.locations[game.currentLocationId]
  const people = presentActors(game)

  function open(event: React.MouseEvent, title: string, sub: string, items: MenuItem[]) {
    event.preventDefault()
    if (locked) return
    setMenu({ x: event.clientX, y: event.clientY, title, sub, items })
  }

  const personMenu = (actor: Actor): MenuItem[] => [
    { label: 'Talk', run: () => void act(`I talk to ${actor.name}.`) },
    { label: 'Examine', run: () => void act(`I take a careful look at ${actor.name}.`) },
    { label: 'Steal from', run: () => void act(`I try to lift something from ${actor.name} without being noticed.`) },
    { label: 'Attack', run: () => void act(`I attack ${actor.name}.`) },
    { label: 'Something else…', run: () => onSay(`To ${actor.name}: `) },
  ]
  const thingMenu = (name: string): MenuItem[] => [
    { label: 'Examine', run: () => void act(`I examine the ${name.toLowerCase()}.`) },
    { label: 'Use', run: () => void act(`I use the ${name.toLowerCase()}.`) },
    { label: 'Take', run: () => void act(`I try to take the ${name.toLowerCase()}.`) },
    { label: 'Something else…', run: () => onSay(`With the ${name.toLowerCase()}: `) },
  ]
  const exitMenu = (id: string, name: string): MenuItem[] => [
    { label: 'Go there', run: () => void travelTo(id) },
    { label: 'Look first', run: () => void act(`Before going, I look towards ${name} and check who and what is there.`) },
  ]

  return (
    <section className="scene" aria-label="Scene">
      <div className="where">{here.district}</div>
      <h1>{here.name}</h1>
      <p className="desc"><Folded text={here.description} limit={45} lead={32} /></p>

      <h2>People here</h2>
      <div className="tokens">
        {people.length === 0 && <span className="muted">Nobody else is here.</span>}
        {people.map((actor) => (
          <button
            key={actor.id}
            className="token-card"
            disabled={locked}
            onClick={(event) => open(event, actor.name, `${actor.role} · ${ATTITUDE_LABELS[actor.attitude]}`, personMenu(actor))}
            onContextMenu={(event) => open(event, actor.name, `${actor.role} · ${ATTITUDE_LABELS[actor.attitude]}`, personMenu(actor))}
          >
            <Token name={actor.name} attitude={actor.attitude} />
            <span className="name">{actor.name}</span>
            <span className="role">{actor.role}</span>
          </button>
        ))}
      </div>

      {here.objects.length > 0 && (
        <>
          <h2>Things here</h2>
          <div className="tokens">
            {here.objects.map((object) => (
              <button
                key={object.id}
                className="thing"
                disabled={locked}
                onClick={(event) => open(event, object.name, object.description, thingMenu(object.name))}
                onContextMenu={(event) => open(event, object.name, object.description, thingMenu(object.name))}
              >
                <div className="name">{object.name}</div>
                <div className="hint">{object.description}</div>
              </button>
            ))}
          </div>
        </>
      )}

      <h2>Ways out</h2>
      <div className="tokens">
        {here.exits.map((id) => {
          const place = game.locations[id]
          return (
            <button
              key={id}
              className="exit"
              disabled={locked}
              onClick={(event) => open(event, place.name, place.visited ? place.district : `${place.district} · not visited yet`, exitMenu(id, place.name))}
              onContextMenu={(event) => open(event, place.name, place.district, exitMenu(id, place.name))}
            >
              <span className="arrow">→</span> {place.name}
            </button>
          )
        })}
      </div>
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </section>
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
  switch (block.kind) {
    case 'player':
      return <div className="block player">{block.text}</div>
    case 'narration':
      return <div className="block narration"><Folded text={block.text} limit={130} lead={70} /></div>
    case 'system':
      return <div className="block system">{block.text}</div>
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

function StoryPanel(props: { game: GameState }) {
  const { game } = props
  const streaming = useStore((state) => state.streaming)
  const status = useStore((state) => state.status)
  const pendingRoll = useStore((state) => state.pendingRoll)
  const error = useStore((state) => state.error)
  const busy = useStore((state) => state.busy)
  const retry = useStore((state) => state.retry)
  const cancelTurn = useStore((state) => state.cancelTurn)
  const begin = useStore((state) => state.begin)
  const end = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [game.log.length, streaming, status, pendingRoll, error])

  return (
    <section className="story" aria-label="Story">
      <div className="story-log" data-testid="story-log">
        {game.log.map((block) => <Block key={block.id} block={block} />)}
        {streaming && <div className="block narration caret">{streaming}</div>}
        <PendingRollCard />
        {status && !streaming && !pendingRoll && <div className="thinking">{status}</div>}
        {error && (
          <div className="notice bad stack" role="alert">
            <div><b>{error.message}</b></div>
            {error.detail && <div className="small muted">{error.detail}</div>}
            <div className="row">
              <button className="primary" onClick={() => void retry()}>Try again</button>
              <button onClick={cancelTurn}>Cancel this turn</button>
            </div>
            <div className="small muted">Nothing has been lost. Dice already rolled this turn stay as they are.</div>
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
            <Token name={member.name} party small />
            <div>
              <div className="name">{member.name}</div>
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
      <div className="choices" data-testid="choices">
        {game.choices.map((choice) => (
          <button key={choice} disabled={locked} onClick={() => void act(choice)}>{choice}</button>
        ))}
        {game.choices.length === 0 && <span className="muted small">{locked ? '' : started ? 'Type what you do, or click something in the scene.' : ''}</span>}
      </div>
      <div className="say">
        <textarea
          ref={inputRef}
          aria-label="What do you do?"
          placeholder="Do anything… describe what you say or do, then press Enter."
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
        <button className="primary" disabled={locked || !text.trim()} onClick={send}>Do it</button>
      </div>
    </div>
  )
}

// --- Screen --------------------------------------------------------------------

export function GameScreen() {
  const game = useShownGame()
  const modal = useStore((state) => state.modal)
  const openModal = useStore((state) => state.openModal)
  const busy = useStore((state) => state.busy)
  const error = useStore((state) => state.error)
  const limitHit = useStore((state) => state.limitHit)
  const sessionUsd = useStore((state) => state.sessionUsd)
  const raiseLimit = useStore((state) => state.raiseLimit)
  const dismissLimit = useStore((state) => state.dismissLimit)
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
      {modal === 'saves' && <SavesDrawer onClose={() => openModal(null)} inGame />}
      {modal === 'settings' && <SettingsDrawer onClose={() => openModal(null)} />}

      {limitHit && (
        <Dialog title="Session spending limit reached">
          <p>
            This session has used about <b>{formatUsd(sessionUsd)}</b> of AI time, which is the limit you set.
            Your game is saved.
          </p>
          <div className="row">
            <button className="primary" onClick={() => void raiseLimit()}>Allow $2 more and continue</button>
            <button onClick={dismissLimit}>Stop here</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

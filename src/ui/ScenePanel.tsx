import { useEffect, useState } from 'react'
import { ATTITUDE_LABELS } from '../engine/rules'
import type { Actor, GameState, SceneObject } from '../engine/types'
import { useStore } from '../store/store'
import { travelMinutes } from './CityMap'
import { Folded } from './common'
import { Stage, isNight, type ScreenPoint } from './Stage'
import { formatDuration } from '../engine/state'
import { OUTDOOR_KINDS } from '../engine/prefabs'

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
  const top = Math.min(menu.y, window.innerHeight - 70 - menu.items.length * 36)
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

/** The left side of the game: where you are, and the map you walk around on. */
export function ScenePanel(props: { game: GameState; locked: boolean; onSay: (prefix: string) => void }) {
  const { game, locked, onSay } = props
  const doIntent = useStore((state) => state.doIntent)
  const travelTo = useStore((state) => state.travelTo)
  const approach = useStore((state) => state.approach)
  const openModal = useStore((state) => state.openModal)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const here = game.locations[game.currentLocationId]
  const night = isNight(game.clock.minute)

  function open(at: ScreenPoint, title: string, sub: string, items: MenuItem[]) {
    if (locked) return
    setMenu({ ...at, title, sub, items })
  }

  /** Walk over first, then do it. */
  const near = (target: { pos: Actor['pos'] }, run: () => void) => () => {
    if (target.pos) approach(target.pos)
    run()
  }

  function onPerson(at: ScreenPoint, actor: Actor) {
    open(at, actor.name, `${actor.role} · ${ATTITUDE_LABELS[actor.attitude]}`, [
      { label: 'Talk', run: near(actor, () => void doIntent({ kind: 'say', to: actor.id, tone: 'chat', line: '' }, `Talk to ${actor.name}`)) },
      { label: 'Examine', run: () => void doIntent({ kind: 'action', verb: 'examine', target: actor.id }, `Look at ${actor.name}`) },
      { label: 'Steal from', run: near(actor, () => void doIntent({ kind: 'action', verb: 'steal', target: actor.id }, `Steal from ${actor.name}`)) },
      { label: 'Attack', run: near(actor, () => void doIntent({ kind: 'action', verb: 'attack', target: actor.id }, `Attack ${actor.name}`)) },
      { label: 'Something else…', run: near(actor, () => onSay(`To ${actor.name}: `)) },
    ])
  }

  function onThing(at: ScreenPoint, object: SceneObject) {
    const name = object.name.toLowerCase()
    open(at, object.name, object.description, [
      { label: 'Examine', run: () => void doIntent({ kind: 'action', verb: 'examine', target: object.id }, `Look at the ${name}`) },
      { label: 'Search', run: near(object, () => void doIntent({ kind: 'action', verb: 'search', target: object.id }, `Search the ${name}`)) },
      { label: 'Take', run: near(object, () => void doIntent({ kind: 'action', verb: 'take', target: object.id }, `Take the ${name}`)) },
      { label: 'Something else…', run: near(object, () => onSay(`With the ${name}: `)) },
    ])
  }

  function onExit(at: ScreenPoint, exitIds: string[]) {
    const places = exitIds.map((id) => game.locations[id])
    const items: MenuItem[] = places.map((place) => ({
      label: `${places.length > 1 ? `Go to ${place.name}` : 'Go there'} · ${formatDuration(travelMinutes(game, place.id))}`,
      run: () => void travelTo(place.id),
    }))
    if (places.length === 1) {
      items.push({
        label: 'Look first',
        run: () => void doIntent({ kind: 'action', verb: 'examine', target: places[0].id }, `Look towards ${places[0].name}`),
      })
    }
    const first = places[0]
    open(
      at,
      places.length > 1 ? 'Ways out' : first.name,
      places.length > 1 ? '' : first.visited ? first.district : `${first.district} · not visited yet`,
      items,
    )
  }

  return (
    <section className="scene" aria-label="Scene">
      <header className="scene-head">
        <div>
          <div className="where">
            {here.district}
            {OUTDOOR_KINDS.has(here.kind) && <span> · {night ? 'night' : 'day'}</span>}
          </div>
          <h1>{here.name}</h1>
        </div>
        <p className="desc"><Folded text={here.description} limit={30} lead={22} /></p>
      </header>
      <div className="stage-wrap">
        <Stage
          game={game}
          locked={locked}
          onPerson={onPerson}
          onThing={onThing}
          onExit={onExit}
          onSelf={() => openModal('sheet')}
        />
      </div>
      <footer className="scene-foot">
        <span>Click the floor to walk. Click a person, a thing or a door to act.</span>
        <button className="link" onClick={() => openModal('map')}>Open the city map</button>
      </footer>
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </section>
  )
}

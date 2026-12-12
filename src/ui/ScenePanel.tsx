import { useEffect, useRef, useState } from 'react'
import type { ShopItem } from '../content/shops'
import { Icon } from './icons'
import { ATTITUDE_LABELS } from '../engine/rules'
import { DisplayName, refName } from '../engine/people'
import { sellersHere, shopHere } from '../play/world'
import { activitiesHere } from '../play/activities'
import { currentFighter, hitChance } from '../engine/combat'
import type { Actor, GameState, SceneObject } from '../engine/types'
import { useStore } from '../store/store'
import { travelMinutes } from './CityMap'
import { Folded, useModalFocus } from './common'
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

/** Objects that lead to things to do. */
const OBJECT_ACTIVITIES: [RegExp, string[]][] = [
  [/\bbed\b/i, ['sleep', 'nap']], [/kitchen|stove/i, ['cook']], [/sofa|tv\b/i, ['tv', 'read_home']],
  [/weights|treadmill/i, ['workout', 'trainer', 'yoga', 'parkour']], [/boxing ring|heavy bag/i, ['spar', 'boxing_class']],
  [/bookshel|book/i, ['study']], [/lecture|enrol/i, ['course']], [/screen|ticket desk/i, ['film']],
  [/dartboard|jukebox|pool table|quiz|bar counter/i, ['drink', 'regulars', 'card_tricks']], [/stage/i, ['dance', 'acting']],
  [/car on a ramp|tool wall/i, ['garage_help', 'driving_lesson']], [/front desk|wanted/i, ['range']], [/tea urn|notice board/i, ['volunteer', 'debate']],
]

/** What a stand or a shopkeeper sells: a sheet with prices, bought with one tap. */
function ShopSheet(props: { title: string; items: ShopItem[]; money: number; locked: boolean; onBuy: (name: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(props.onClose)
  close.current = props.onClose
  useModalFocus(ref, () => close.current())
  return (
    <div className="overlay center" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
      <div className="shop-sheet panel" role="dialog" aria-label={props.title} ref={ref} data-testid="shop">
        <header>
          <h2>{props.title}</h2>
          <span className="pill money"><Icon name="coin" size={16} /> ${props.money}</span>
          <button className="icon-button" aria-label="Close" onClick={props.onClose}><Icon name="close" /></button>
        </header>
        <div className="shop-items">
          {props.items.map((item) => (
            <div key={item.name} className="shop-item">
              <div className="grow">
                <b>{item.name}</b>
                <span>{item.description}{item.heal ? ` · +${item.heal} health` : ''}</span>
              </div>
              <button className="primary" disabled={props.locked || props.money < item.price} onClick={() => props.onBuy(item.name)} aria-label={`Buy ${item.name} for $${item.price}`}>
                ${item.price}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/** The left side of the game: where you are, and the map you walk around on. */
export function ScenePanel(props: { game: GameState; locked: boolean; onSay: (prefix: string, targetId?: string, label?: string) => void }) {
  const { game, locked, onSay } = props
  const doIntent = useStore((state) => state.doIntent)
  const combatAct = useStore((state) => state.combatAct)
  const graphics = useStore((state) => state.settings.graphics)
  const travelTo = useStore((state) => state.travelTo)
  const approach = useStore((state) => state.approach)
  const openModal = useStore((state) => state.openModal)
  const openPerson = useStore((state) => state.openPerson)
  const setTodoOpen = useStore((state) => state.setTodoOpen)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [shopOpen, setShopOpen] = useState<string | null>(null)
  const sellers = sellersHere(game)
  const shop = shopHere(game)
  const here = game.locations[game.currentLocationId]
  const night = isNight(game.clock.minute)

  function open(at: ScreenPoint, title: string, sub: string, items: MenuItem[]) {
    if (locked) return
    setMenu({ ...at, title, sub, items })
  }

  /** Walk over first, then do it. */
  const near = (target: { pos: Actor['pos'] }, run: () => void) => () => {
    if (target.pos && !game.combat) approach(target.pos)
    run()
  }

  function onPerson(at: ScreenPoint, actor: Actor) {
    const title = DisplayName(actor)
    const sub = `${actor.known === false ? 'Name unknown' : actor.role} · ${ATTITUDE_LABELS[actor.attitude]}`
    if (game.combat) {
      const fighter = currentFighter(game)
      const chance = hitChance(game, fighter && game.party.memberIds.includes(fighter.id) ? fighter : game.actors[game.playerId], actor)
      open(at, title, `${sub} · health ${actor.hp}/${actor.maxHp}`, [
        { label: `Attack · ${chance}% to hit`, run: () => void combatAct({ type: 'attack', target: actor.id }) },
        { label: 'Talk them down…', run: () => onSay(`To ${refName(actor)}: `, actor.id, refName(actor)) },
        { label: 'Examine', run: () => void doIntent({ kind: 'action', verb: 'examine', target: actor.id }, `Look at ${refName(actor)}`) },
      ])
      return
    }
    const name = refName(actor)
    const sells = sellers.staffIds.includes(actor.id) && shop.length > 0
    open(at, title, sub, [
      ...(sells ? [{ label: 'Buy…', run: () => setShopOpen(`${DisplayName(actor)} sells`) }] : []),
      ...(actor.known === false ? [{ label: 'Ask their name', run: near(actor, () => void doIntent({ kind: 'say', to: actor.id, tone: 'ask', line: 'What\'s your name?', asksName: true }, `Ask ${name} their name`)) }] : []),
      { label: 'Talk', run: near(actor, () => { onSay(`To ${name}: `, actor.id, name); void doIntent({ kind: 'say', to: actor.id, tone: 'chat', line: '' }, `Talk to ${name}`) }) },
      { label: 'Examine', run: () => void doIntent({ kind: 'action', verb: 'examine', target: actor.id }, `Look at ${name}`) },
      { label: 'Steal from', run: near(actor, () => void doIntent({ kind: 'action', verb: 'steal', target: actor.id }, `Steal from ${name}`)) },
      { label: 'Attack', run: near(actor, () => void doIntent({ kind: 'action', verb: 'attack', target: actor.id }, `Attack ${name}`)) },
      { label: 'Something else…', run: near(actor, () => onSay(`To ${name}: `, actor.id, name)) },
      ...(actor.persona ? [{ label: actor.known === false ? 'What you know so far' : 'Their page', run: () => openPerson(actor.id, 'scene') }] : []),
    ])
  }

  function onThing(at: ScreenPoint, object: SceneObject) {
    const name = object.name.toLowerCase()
    // Things to do with this object (a bed, the weights, the shelves): straight to the list.
    const uses = !game.combat && OBJECT_ACTIVITIES.some(([pattern, ids]) => pattern.test(object.name) && activitiesHere(game).some((entry) => ids.includes(entry.activity.id)))
    const stand = sellers.standId === object.id && shop.length > 0 && !game.combat
    open(at, object.name, object.description, [
      ...(uses ? [{ label: 'Things to do here…', run: near(object, () => setTodoOpen(true)) }] : []),
      ...(stand ? [
        { label: 'Buy…', run: near(object, () => setShopOpen(object.name)) },
        { label: 'Steal something (risky)', run: near(object, () => void doIntent({ kind: 'action', verb: 'steal', target: object.id }, `Steal from the ${name}`)) },
      ] : []),
      { label: 'Examine', run: () => void doIntent({ kind: 'action', verb: 'examine', target: object.id }, `Look at the ${name}`) },
      { label: 'Search', run: near(object, () => void doIntent({ kind: 'action', verb: 'search', target: object.id }, `Search the ${name}`)) },
      { label: 'Take', run: near(object, () => void doIntent({ kind: 'action', verb: 'take', target: object.id }, `Take the ${name}`)) },
      { label: 'Something else…', run: near(object, () => onSay(`With the ${name}: `, object.id, `the ${name}`)) },
    ])
  }

  function onExit(at: ScreenPoint, exitIds: string[]) {
    if (game.combat) {
      open(at, 'Way out', 'Get next to the door, then run.', [{ label: 'Run for it', run: () => void combatAct({ type: 'flee' }) }])
      return
    }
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
      {shopOpen && shop.length > 0 && (
        <ShopSheet
          title={shopOpen}
          items={shop}
          money={game.party.money}
          locked={locked}
          onBuy={(name) => { setShopOpen(null); void doIntent({ kind: 'action', verb: 'buy', item: name }, `Buy the ${name.toLowerCase()}`) }}
          onClose={() => setShopOpen(null)}
        />
      )}
      <div className="stage-wrap">
        <Stage
          game={game}
          locked={locked}
          threeD={graphics === '3d'}
          onPerson={onPerson}
          onThing={onThing}
          onExit={onExit}
          onSelf={() => openModal('sheet')}
        />
      </div>
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </section>
  )
}

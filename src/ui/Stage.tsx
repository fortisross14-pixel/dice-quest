import { createContext, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { CityScene, HEAD_RISE, SQUASH, canDraw3d, type PersonView } from '../stage3d/scene'
import { lookFor } from '../stage3d/people'
import { canStop, findPath, isWalkable, key, parseMap, samePoint, type Tile } from '../engine/map'
import { OUTDOOR_KINDS } from '../engine/prefabs'
import { partyMembers, presentActors } from '../engine/state'
import { DisplayName, displayName } from '../engine/people'
import { SPEED, isPartyTurn, reachable } from '../engine/combat'
import type { Actor, GameState, Point, SceneObject } from '../engine/types'
import { useStore } from '../store/store'
import { initials } from './common'
import { Icon } from './icons'

const STEP_MS = 85

const WARM_KINDS = new Set(['bar', 'apartment', 'shop'])

function themeOf(kind: string): string {
  if (OUTDOOR_KINDS.has(kind)) return 'outdoor'
  return WARM_KINDS.has(kind) ? 'warm' : 'cool'
}

export function isNight(minute: number): boolean {
  return minute >= 20 * 60 || minute < 6 * 60
}

function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** How much the 3D view squashes the ground: 1 on the flat map. */
const Squash = createContext(1)

/** Keep text and marks upright when the ground is squashed for the 3D view. */
function Upright(props: { x: number; y: number; children: ReactNode }) {
  const squash = useContext(Squash)
  if (squash === 1) return <>{props.children}</>
  return <g transform={`translate(${props.x} ${props.y}) scale(1 ${1 / squash}) translate(${-props.x} ${-props.y})`}>{props.children}</g>
}

let webgl: boolean | null = null

/** A map label: readable on any tile, and kept inside the drawing. */
function Label(props: { x: number; y: number; text: string; bounds: Bounds; className?: string; size?: number }) {
  const size = props.size ?? 0.3
  const half = (props.text.length * size * 0.56) / 2
  const x = Math.min(Math.max(props.x, props.bounds.minX + half), props.bounds.maxX - half)
  return (
    <Upright x={x} y={props.y}>
      <text className={`map-label ${props.className ?? ''}`} x={x} y={props.y} fontSize={size} textAnchor="middle">
        {props.text}
      </text>
    </Upright>
  )
}

interface TileProps {
  tile: Tile
  x: number
  y: number
  outdoor: boolean
  park: boolean
  /** Round tables instead of crates. */
  round: boolean
  /** A fixture standing in the road. */
  onRoad: boolean
  /** For a wall: there is open ground just south of it, so its face shows. */
  face: boolean
  /** For a road: draw a kerb on the top or bottom edge, or the centre line below. */
  kerbTop: boolean
  kerbBottom: boolean
  centre: boolean
}

function TileShape(props: TileProps) {
  const { tile, x, y } = props
  const ground = <rect className="t-floor" x={x} y={y} width={1} height={1} />
  switch (tile) {
    case 'void':
      return null
    case 'wall':
      return (
        <>
          <rect className="t-wall" x={x} y={y} width={1.01} height={1.01} />
          {props.face && <rect className="t-wall-face" x={x} y={y + 0.62} width={1.01} height={0.39} />}
        </>
      )
    case 'road':
      return (
        <>
          <rect className="t-road" x={x} y={y} width={1.01} height={1.01} />
          {props.kerbTop && <rect className="t-kerb" x={x} y={y} width={1.01} height={0.07} />}
          {props.kerbBottom && <rect className="t-kerb" x={x} y={y + 0.93} width={1.01} height={0.07} />}
          {props.centre && <rect className="t-lane" x={x + 0.2} y={y + 0.97} width={0.6} height={0.06} />}
        </>
      )
    case 'grass':
      return <rect className="t-grass" x={x} y={y} width={1.01} height={1.01} />
    case 'water':
      return <rect className="t-water" x={x} y={y} width={1.01} height={1.01} />
    case 'counter':
      return <>{ground}<rect className="t-counter" x={x} y={y + 0.2} width={1.01} height={0.6} /></>
    case 'block':
      return props.round
        ? <>{ground}<circle className="t-block" cx={x + 0.5} cy={y + 0.5} r={0.4} /></>
        : <>{ground}<rect className="t-block" x={x + 0.07} y={y + 0.07} width={0.86} height={0.86} rx={0.12} /></>
    case 'pillar':
      return (
        <>
          {props.park ? <rect className="t-grass" x={x} y={y} width={1.01} height={1.01} /> : ground}
          <circle className={props.outdoor ? 't-tree' : 't-pillar'} cx={x + 0.5} cy={y + 0.5} r={0.36} />
        </>
      )
    case 'fixture':
      if (props.onRoad) return <rect className="t-road" x={x} y={y} width={1.01} height={1.01} />
      return <>{props.park ? <rect className="t-grass" x={x} y={y} width={1.01} height={1.01} /> : ground}</>
    default:
      return ground
  }
}

/** Where on the screen something was pressed, for placing its menu. */
export interface ScreenPoint {
  x: number
  y: number
}

export interface StageProps {
  game: GameState
  locked: boolean
  /** Draw the place in 3D, with the map's marks on top. */
  threeD?: boolean
  onPerson(at: ScreenPoint, actor: Actor): void
  onThing(at: ScreenPoint, object: SceneObject): void
  onExit(at: ScreenPoint, exitIds: string[]): void
  onSelf(): void
}

/** Mouse and keyboard handlers for something on the map that opens a menu. */
function press(run: (at: ScreenPoint) => void) {
  return {
    onClick(event: MouseEvent) {
      event.stopPropagation()
      run({ x: event.clientX, y: event.clientY })
    },
    onContextMenu(event: MouseEvent) {
      event.preventDefault()
      event.stopPropagation()
      run({ x: event.clientX, y: event.clientY })
    },
    onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      const box = event.currentTarget.getBoundingClientRect()
      run({ x: box.right, y: box.top })
    },
  }
}

/** The top-down map of the current location: tiles, things, doors and people. */
export function Stage(props: StageProps) {
  const { game, locked } = props
  const moveTo = useStore((state) => state.moveTo)
  const combatAct = useStore((state) => state.combatAct)
  const walk = useStore((state) => state.walk)
  const [hover, setHover] = useState<Point | null>(null)
  const [step, setStep] = useState<{ id: number; index: number } | null>(null)
  if (webgl === null) webgl = props.threeD ? canDraw3d() : null
  const three = !!props.threeD && !!webgl
  const squash = three ? SQUASH : 1
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<CityScene | null>(null)
  const [failed, setFailed] = useState(false)

  const here = game.locations[game.currentLocationId]
  const map = parseMap(here.map.rows)
  const theme = themeOf(here.kind)
  const outdoor = theme === 'outdoor'
  const park = here.kind === 'park'
  const player = game.actors[game.playerId]

  // Play a walk one tile at a time.
  useEffect(() => {
    if (!walk) return
    setStep({ id: walk.id, index: 0 })
    let index = 0
    const timer = setInterval(() => {
      index += 1
      if (index >= walk.path.length - 1) {
        clearInterval(timer)
        setStep(null)
      } else {
        setStep({ id: walk.id, index })
      }
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [walk])

  const full = useMemo<Bounds>(() => {
    const box = { minX: map.width, minY: map.height, maxX: 0, maxY: 0 }
    map.tiles.forEach((row, y) => row.forEach((tile, x) => {
      if (tile === 'void') return
      box.minX = Math.min(box.minX, x)
      box.minY = Math.min(box.minY, y)
      box.maxX = Math.max(box.maxX, x + 1)
      box.maxY = Math.max(box.maxY, y + 1)
    }))
    return { minX: box.minX - 0.9, minY: box.minY - 0.9, maxX: box.maxX + 0.9, maxY: box.maxY + 0.9 }
  }, [map])


  const shownPos = (actor: Actor): Point | null => {
    if (walk && step && step.id === walk.id && walk.actorId === actor.id) return walk.path[step.index] ?? actor.pos
    return actor.pos
  }

  /** What a tile looks like: a door in use is open ground, an unused one is wall. */
  const shownTile = (point: Point): Tile => {
    const tile = map.tiles[point.y]?.[point.x] ?? 'void'
    if (tile !== 'door') return tile
    return isWalkable(here, point) ? 'floor' : park ? 'grass' : 'wall'
  }

  /** Road, or something standing in the road such as a parked van. */
  const roadLike = (point: Point): boolean => {
    const tile = shownTile(point)
    if (tile === 'road') return true
    return tile === 'fixture' && shownTile({ x: point.x - 1, y: point.y }) === 'road' && shownTile({ x: point.x + 1, y: point.y }) === 'road'
  }

  const combat = game.combat
  // On a narrow screen the map is a close-up that follows the party, with a
  // dead zone so it only moves when they near its edge. "Whole map" shows all.
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 })
  const [whole, setWhole] = useState(false)
  const centre = useRef<{ x: number; y: number } | null>(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(36)
  const gesture = useRef<{ x: number; y: number; d: number; pan: { x: number; y: number }; zoom: number } | null>(null)
  // Tiles are kept at least this big on screen (touch targets); a smaller box shows a close-up.
  const squashNow = props.threeD ? SQUASH : 1
  const fullW = full.maxX - full.minX
  const fullH = full.maxY - full.minY
  const fitTile = boxSize.w > 0 ? Math.min(boxSize.w / fullW, boxSize.h / (fullH * squashNow)) : 99
  const narrowBox = boxSize.w > 0 && fitTile < 30
  const closeUp = narrowBox && !whole
  const followed = (combat && isPartyTurn(game) ? game.actors[combat.order[combat.turn]] : player)
  const followPos = (followed && shownPos(followed)) ?? player.pos
  let bounds = full
  if (closeUp && followPos) {
    // Always centred on whoever moves, so the edges of a place are as easy to
    // reach as its middle. Two fingers drag the view away; pinching zooms.
    const width = boxSize.w / zoom
    const height = boxSize.h / (zoom * squashNow)
    const cx = followPos.x + 0.5 + pan.x
    const cy = followPos.y + 0.5 + pan.y
    centre.current = { x: cx, y: cy }
    bounds = { minX: cx - width / 2, maxX: cx + width / 2, minY: cy - height / 2, maxY: cy + height / 2 }
  } else {
    centre.current = null
  }
  const restKey = followed?.pos ? key(followed.pos) : ''
  useEffect(() => {
    setPan((value) => (value.x || value.y ? { x: 0, y: 0 } : value))
  }, [restKey])
  const panned = closeUp && (Math.abs(pan.x) > 0.3 || Math.abs(pan.y) > 0.3)

  /** With a mouse: drag the map to look around (a click still walks), the wheel zooms. */
  const drag = useRef<{ x: number; y: number; pan: { x: number; y: number }; moved: boolean } | null>(null)
  const mouse = closeUp ? {
    onPointerDown(event: React.PointerEvent) {
      if (event.pointerType !== 'mouse' || event.button !== 0) return
      drag.current = { x: event.clientX, y: event.clientY, pan, moved: false }
    },
    onPointerMove(event: React.PointerEvent) {
      const start = drag.current
      if (!start || event.pointerType !== 'mouse') return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (!start.moved && Math.hypot(dx, dy) < 6) return
      start.moved = true
      setPan({ x: start.pan.x - dx / zoom, y: start.pan.y - dy / (zoom * squashNow) })
    },
    onPointerUp() {
      // A drag is not a click: swallow the click that follows it.
      if (drag.current?.moved) {
        const swallow = (event: Event) => { event.stopPropagation(); event.preventDefault() }
        window.addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50)
      }
      drag.current = null
    },
    onWheel(event: React.WheelEvent) {
      setZoom((value) => Math.min(60, Math.max(18, value * (event.deltaY > 0 ? 0.9 : 1.1))))
    },
  } : {}

  /** Two fingers: drag to look around, pinch to zoom. One finger still taps as usual. */
  const touch = closeUp ? {
    onTouchStart(event: React.TouchEvent) {
      if (event.touches.length !== 2) return
      const [a, b] = [event.touches[0], event.touches[1]]
      gesture.current = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), pan, zoom }
    },
    onTouchMove(event: React.TouchEvent) {
      const start = gesture.current
      if (!start || event.touches.length !== 2) return
      const [a, b] = [event.touches[0], event.touches[1]]
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      const nextZoom = Math.min(60, Math.max(20, start.zoom * (d / Math.max(1, start.d))))
      const mx = (a.clientX + b.clientX) / 2
      const my = (a.clientY + b.clientY) / 2
      setZoom(nextZoom)
      setPan({ x: start.pan.x - (mx - start.x) / nextZoom, y: start.pan.y - (my - start.y) / (nextZoom * squashNow) })
    },
    onTouchEnd(event: React.TouchEvent) {
      if (event.touches.length < 2) gesture.current = null
    },
  } : {}

  const myTurn = !!combat && isPartyTurn(game) && !locked
  const mover = myTurn && combat ? game.actors[combat.order[combat.turn]] : player
  const reach = useMemo(
    () => (myTurn && combat ? reachable(game, mover.id, SPEED - combat.moved) : new Map<string, { point: Point; cost: number; path: Point[] }>()),
    [myTurn, combat, game, mover.id],
  )
  const canWalkTo = (point: Point) => combat ? reach.has(key(point)) : !locked && !!player.pos && canStop(game, here, point, player.id)
  const preview = hover && canWalkTo(hover) && !samePoint(hover, mover.pos)
    ? (combat ? reach.get(key(hover))?.path ?? null : findPath(here, mover.pos!, hover))
    : null
  const acting = combat ? combat.order[combat.turn] : null

  // Exits that share a door are offered together.
  const doors = new Map<string, { point: Point; ids: string[] }>()
  for (const id of here.exits) {
    const point = here.map.exits[id]
    if (!point || !game.locations[id]) continue
    const entry = doors.get(key(point)) ?? { point, ids: [] }
    entry.ids.push(id)
    doors.set(key(point), entry)
  }

  const people = presentActors(game).filter((actor) => actor.pos)
  const party = partyMembers(game).filter((member) => member.pos)

  const show3d = three && !failed

  // The 3D scene: made once, then fed the place, the time and where people stand.
  useEffect(() => {
    if (!three || failed || !canvasRef.current) return
    let scene: CityScene
    try {
      scene = new CityScene(canvasRef.current)
    } catch {
      setFailed(true)
      return
    }
    sceneRef.current = scene
    return () => {
      scene.dispose()
      sceneRef.current = null
    }
  }, [three, failed])

  const views: PersonView[] = []
  if (show3d) {
    const fighting = new Set(combat?.order ?? [])
    const playerPos = shownPos(player)
    for (const actor of [...people, ...party]) {
      const pos = shownPos(actor)!
      const npc = !party.includes(actor)
      views.push({
        id: actor.id,
        look: lookFor(actor),
        x: pos.x,
        y: pos.y,
        downed: actor.conditions.includes('downed'),
        guard: fighting.has(actor.id),
        ...(npc && playerPos ? { faceX: playerPos.x, faceY: playerPos.y } : {}),
      })
    }
  }
  const viewsKey = JSON.stringify(views.map((view) => [view.id, view.x, view.y, view.downed, view.guard, view.faceX, view.faceY]))

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    const lots = Object.entries(here.map.exits).flatMap(([id, point]) => {
      const building = game.locations[id]?.building
      return building ? [{ x: point.x, y: point.y, name: game.locations[id].name, type: building.type }] : []
    })
    scene.setPlace(here, here.exits.join(','), lots)
    scene.setTime(game.clock.minute)
  })
  useEffect(() => {
    sceneRef.current?.setPeople(views)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewsKey, show3d])
  // Watch the box's size: it decides the close-up, and the 3D camera follows it.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const measure = () => setBoxSize((size) => (size.w === box.clientWidth && size.h === box.clientHeight ? size : { w: box.clientWidth, h: box.clientHeight }))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  const viewKey = `${bounds.minX},${bounds.minY},${bounds.maxX},${bounds.maxY}`
  useEffect(() => {
    const box = boxRef.current
    if (!show3d || !box) return
    sceneRef.current?.setView(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, box.clientWidth, box.clientHeight)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show3d, viewKey, boxSize])

  // Feedback on hits: a number rising from whoever was hurt, and a short shake
  // when it was one of the party (not with reduced motion).
  const motion = useStore((state) => state.settings.motion)
  const lastHp = useRef(new Map<string, number>())
  const [floats, setFloats] = useState<{ key: number; x: number; y: number; text: string; good: boolean }[]>([])
  const [shake, setShake] = useState(0)
  const hpKey = Object.values(game.actors).map((actor) => `${actor.id}:${actor.hp}`).join(',')
  useEffect(() => {
    const seen = lastHp.current
    const added: typeof floats = []
    let partyHit = false
    for (const actor of Object.values(game.actors)) {
      const before = seen.get(actor.id)
      seen.set(actor.id, actor.hp)
      if (before === undefined || actor.hp === before || actor.locationId !== game.currentLocationId || !actor.pos) continue
      const change = actor.hp - before
      added.push({ key: Math.random(), x: actor.pos.x + 0.5, y: actor.pos.y + 0.5, text: change > 0 ? `+${change}` : `${change}`, good: change > 0 })
      if (change < 0 && game.party.memberIds.includes(actor.id)) partyHit = true
    }
    if (added.length) {
      setFloats((list) => [...list, ...added])
      const keys = new Set(added.map((entry) => entry.key))
      setTimeout(() => setFloats((list) => list.filter((entry) => !keys.has(entry.key))), 1300)
    }
    const reduced = motion === 'reduced' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (partyHit && !reduced) setShake((n) => n + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hpKey])

  return (
    <div className={`stage-box${shake ? ` shake-${shake % 2}` : ''}${closeUp ? ' close-up' : ''}`} ref={boxRef} {...touch} {...mouse}>
    {panned && (
      <button className="map-recentre" onClick={() => setPan({ x: 0, y: 0 })} aria-label="Back to you" title="Back to you">
        <Icon name="person" size={18} />
      </button>
    )}
    {narrowBox && (
      <button className="map-zoom" onClick={() => setWhole(!whole)} aria-label={whole ? 'Close-up' : 'Whole map'} title={whole ? 'Close-up' : 'Whole map'}>
        <Icon name={whole ? 'expand' : 'shrink'} size={18} />
      </button>
    )}
    {show3d && <canvas className="stage-3d" ref={canvasRef} data-testid="stage-3d" aria-hidden="true" />}
    <svg
      className={`stage ${theme}${show3d ? ' three' : ''}`}
      viewBox={`${bounds.minX} ${bounds.minY * squash} ${bounds.maxX - bounds.minX} ${(bounds.maxY - bounds.minY) * squash}`}
      onMouseLeave={() => setHover(null)}
      data-testid="stage"
      data-location={here.id}
      data-view={show3d ? '3d' : 'flat'}
      role="group"
      aria-label={`Map of ${here.name}`}
    >
    <Squash.Provider value={show3d ? SQUASH : 1}>
    <g transform={show3d ? `scale(1 ${SQUASH})` : undefined}>
      {!show3d && <g className={outdoor && isNight(game.clock.minute) ? 'tiles night' : 'tiles'}>
        {map.tiles.map((row, y) => row.map((_, x) => {
          const point = { x, y }
          const tile = shownTile(point)
          const below = shownTile({ x, y: y + 1 })
          const above = shownTile({ x, y: y - 1 })
          let roadsAbove = 0
          let roadsBelow = 0
          if (tile === 'road') {
            for (let up = y; roadLike({ x, y: up }); up--) roadsAbove += 1
            for (let down = y + 1; roadLike({ x, y: down }); down++) roadsBelow += 1
          }
          return (
            <TileShape
              key={key(point)} tile={tile} x={x} y={y} outdoor={outdoor} park={park}
              round={here.kind === 'bar'}
              onRoad={tile !== 'road' && roadLike(point)}
              face={tile === 'wall' && below !== 'wall' && below !== 'void'}
              kerbTop={tile === 'road' && above !== 'road' && above !== 'void'}
              kerbBottom={tile === 'road' && below !== 'road' && below !== 'void'}
              centre={tile === 'road' && roadsAbove === roadsBelow}
            />
          )
        }))}
      </g>}

      {/* Walkable tiles take the clicks that move the player. */}
      <g>
        {map.tiles.map((row, y) => row.map((_, x) => {
          const point = { x, y }
          if (!isWalkable(here, point)) return null
          return (
            <rect
              key={key(point)}
              className={`t-hit${canWalkTo(point) ? ' walk' : ''}${combat && reach.has(key(point)) ? ' reach' : ''}`}
              data-tile={key(point)}
              x={x} y={y} width={1} height={1}
              onMouseEnter={() => setHover(point)}
              onClick={() => {
                // Walking puts the keyboard away on a phone.
                ;(document.activeElement as HTMLElement | null)?.blur?.()
                if (canWalkTo(point)) void (combat ? combatAct({ type: 'move', to: point }) : moveTo(point))
              }}
            />
          )
        }))}
      </g>

      {preview && (
        <g className="path">
          {preview.slice(0, -1).map((point) => <circle key={key(point)} cx={point.x + 0.5} cy={point.y + 0.5} r={0.08} />)}
          <circle className="end" cx={hover!.x + 0.5} cy={hover!.y + 0.5} r={0.34} />
        </g>
      )}

      {/* Unused fixtures are plain furniture; used ones are the things you can click. */}
      <g>
        {!show3d && map.fixtures.map((point) => {
          if (here.objects.some((object) => samePoint(object.pos, point))) return null
          return <rect key={key(point)} className="t-block dull" x={point.x + 0.1} y={point.y + 0.1} width={0.8} height={0.8} rx={0.12} />
        })}
        {here.objects.map((object) => {
          if (!object.pos) return null
          const { x, y } = object.pos
          const fixed = map.tiles[y]?.[x] === 'fixture'
          const open = press((at) => props.onThing(at, object))
          return (
            <g
              key={object.id}
              className={`thing-mark${locked ? ' locked' : ''}`}
              role="button"
              tabIndex={locked ? -1 : 0}
              aria-label={object.name}
              aria-disabled={locked}
              {...open}
            >
              <title>{object.description || object.name}</title>
              {fixed
                ? <rect x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.14} />
                : <rect x={x + 0.26} y={y + 0.26} width={0.48} height={0.48} rx={0.08} transform={`rotate(45 ${x + 0.5} ${y + 0.5})`} />}
              {!show3d && <text className="glyph" x={x + 0.5} y={y + 0.62} fontSize={0.36} textAnchor="middle">{object.name[0]?.toUpperCase()}</text>}
              <Label x={x + 0.5} y={y + 1.26} text={shorten(object.name, 20)} bounds={bounds} />
            </g>
          )
        })}
      </g>

      <g>
        {[...doors.values()].map(({ point, ids }) => {
          const inward = [{ x: 0, y: 1 }, { x: 0, y: -1 }, { x: 1, y: 0 }, { x: -1, y: 0 }]
            .find((dir) => {
              const next = { x: point.x + dir.x, y: point.y + dir.y }
              return isWalkable(here, next) && map.tiles[next.y]?.[next.x] !== 'door'
            }) ?? { x: 0, y: 1 }
          const out = { x: -inward.x, y: -inward.y }
          const cx = point.x + 0.5
          const cy = point.y + 0.5
          const angle = out.y === -1 ? 0 : out.x === 1 ? 90 : out.y === 1 ? 180 : 270
          const first = game.locations[ids[0]].name
          const name = ids.length > 1 ? `${shorten(first, 16)} +${ids.length - 1}` : shorten(first, 24)
          const open = press((at) => props.onExit(at, ids))
          return (
            <g
              key={key(point)}
              className={`door-mark${locked ? ' locked' : ''}`}
              role="button"
              tabIndex={locked ? -1 : 0}
              aria-label={`Way out: ${ids.map((id) => game.locations[id].name).join(', ')}`}
              aria-disabled={locked}
              {...open}
            >
              <rect x={point.x + 0.04} y={point.y + 0.04} width={0.92} height={0.92} rx={0.1} />
              <path d="M0 -0.26 L0.22 0.1 L-0.22 0.1 Z" transform={`translate(${cx} ${cy})${show3d ? ` scale(1 ${1 / SQUASH})` : ''} rotate(${angle})`} />
              {show3d && ids.every((id) => game.locations[id]?.building) ? null : out.x === 0
                ? <Label x={cx} y={cy + out.y * 0.78 + 0.1} text={name} bounds={bounds} className="door" />
                : (
                  <text
                    className="map-label door" fontSize={0.3} textAnchor="middle"
                    transform={`translate(${cx + out.x * 0.72} ${cy})${show3d ? ` scale(1 ${1 / SQUASH})` : ''} rotate(${out.x === 1 ? 90 : -90})`}
                  >
                    {name}
                  </text>
                )}
            </g>
          )
        })}
      </g>

      <g>
        {people.map((actor) => {
          const pos = shownPos(actor)!
          const open = press((at) => props.onPerson(at, actor))
          return (
            <g
              key={actor.id}
              className={`tok att-${actor.attitude}${locked ? ' locked' : ''}${combat?.enemies.includes(actor.id) ? ' enemy' : ''}${acting === actor.id ? ' acting' : ''}${actor.conditions.includes('downed') ? ' downed' : ''}`}
              style={{ transform: `translate(${pos.x + 0.5}px, ${pos.y + 0.5}px)` }}
              role="button"
              tabIndex={locked ? -1 : 0}
              aria-label={DisplayName(actor)}
              aria-disabled={locked}
              data-pos={key(actor.pos!)}
              {...open}
            >
              <title>{actor.known === false ? DisplayName(actor) : `${actor.name}, ${actor.role}`}{combat?.order.includes(actor.id) ? ` · health ${actor.hp}/${actor.maxHp}` : ''}</title>
              <circle r={0.4} />
              {show3d && <rect className="body-hit" x={-0.34} y={-HEAD_RISE - 0.2} width={0.68} height={HEAD_RISE + 0.5} />}
              {!show3d && <text className="glyph" y={0.11} fontSize={0.32} textAnchor="middle">{actor.known === false ? '?' : initials(actor.name)}</text>}
              <Upright x={0} y={show3d ? -HEAD_RISE : 0}>
                <text className="map-label" y={show3d ? -HEAD_RISE - 0.22 : 0.74} fontSize={0.3} textAnchor="middle">{combat?.enemies.includes(actor.id) ? '⚔ ' : actor.attitude <= -2 ? '⚠ ' : ''}{shorten(actor.known === false ? displayName(actor).replace(/^(a|an) /i, '') : actor.name, 18)}</text>
                {combat?.order.includes(actor.id) && <rect className="hpbar" x={-0.4} y={show3d ? -HEAD_RISE - 0.14 : -0.62} width={0.8 * Math.max(0, actor.hp) / actor.maxHp} height={0.09} />}
              </Upright>
            </g>
          )
        })}
        {party.map((member) => {
          const pos = shownPos(member)!
          return (
            <g
              key={member.id}
              className={`tok party${acting === member.id ? ' acting' : ''}`}
              style={{ transform: `translate(${pos.x + 0.5}px, ${pos.y + 0.5}px)` }}
              role="button"
              tabIndex={0}
              aria-label={member.id === game.playerId ? `${member.name} (you)` : `${member.name} (with you)`}
              data-testid={member.id === game.playerId ? 'player-token' : 'companion-token'}
              data-pos={key(member.pos!)}
              {...press(() => props.onSelf())}
            >
              <title>{member.id === game.playerId ? `${member.name} (you)` : `${member.name}, with you`}</title>
              <circle className="halo" r={0.47} />
              <circle r={0.4} />
              {show3d && <rect className="body-hit" x={-0.34} y={-HEAD_RISE - 0.2} width={0.68} height={HEAD_RISE + 0.5} />}
              {!show3d && <text className="glyph" y={0.11} fontSize={0.32} textAnchor="middle">{initials(member.name)}</text>}
              <Upright x={0} y={show3d ? -HEAD_RISE : 0}>
                {member.id !== game.playerId && <text className="map-label" y={show3d ? -HEAD_RISE - 0.22 : 0.74} fontSize={0.3} textAnchor="middle">{shorten(member.name.split(' ')[0], 14)}</text>}
                {combat && <rect className="hpbar mine" x={-0.4} y={show3d ? -HEAD_RISE - 0.14 : -0.62} width={0.8 * Math.max(0, member.hp) / member.maxHp} height={0.09} />}
              </Upright>
            </g>
          )
        })}
      </g>
      <g className="floats" aria-hidden="true">
        {floats.map((entry) => (
          <Upright key={entry.key} x={entry.x} y={entry.y - (show3d ? HEAD_RISE : 0.5)}>
            <text className={`float-number${entry.good ? ' good' : ''}`} x={entry.x} y={entry.y - (show3d ? HEAD_RISE : 0.5)} fontSize={0.5} textAnchor="middle">{entry.text}</text>
          </Upright>
        ))}
      </g>
    </g>
    </Squash.Provider>
    </svg>
    </div>
  )
}

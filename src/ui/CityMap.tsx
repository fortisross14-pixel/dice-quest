import { useEffect, useState } from 'react'
import { DISTRICTS } from '../content/setting'
import { BUILDING_TYPES } from '../content/city'
import { LOT_DOORS, playerHomes } from '../engine/city'
import { formatDuration, knownPlaces } from '../engine/state'
import type { GameState } from '../engine/types'

// Saint Corvin as its street grid: two rows of six streets, two to a district,
// each a crossroads with its eight buildings. Buildings you know are filled in.
const COL_X = (col: number) => 70 + col * 100
const ROW_Y = (row: number) => 120 + row * 170
const LOT_OFFSETS = [-38, -21, 21, 38]

export function travelMinutes(game: GameState, locationId: string): number {
  const here = game.locations[game.currentLocationId]
  return here.exits.includes(locationId) || game.locations[locationId].district === here.district ? 10 : 30
}

/** The city map: pick a district, then a place you know in it. */
export function CityMap(props: { game: GameState; locked: boolean; onTravel: (locationId: string) => void; onClose: () => void }) {
  const { game, locked, onTravel, onClose } = props
  const here = game.locations[game.currentLocationId]
  const [selected, setSelected] = useState(here.district)
  const places = knownPlaces(game)
  const homes = playerHomes(game)
  for (const id of Object.keys(game.owned ?? {})) homes.add(id)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const inDistrict = places
    .filter((place) => place.district === selected)
    .filter((place) => !place.floorOf)
    .sort((a, b) => Number(homes.has(b.id)) - Number(homes.has(a.id)) || Number(!!b.rental) - Number(!!a.rental) || Number(!!b.grid) - Number(!!a.grid) || a.name.localeCompare(b.name))
  const summary = DISTRICTS.find((district) => district.name === selected)?.summary ?? ''

  return (
    <div className="overlay center" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="citymap" role="dialog" aria-label="City map">
        <header>
          <h2>Saint Corvin</h2>
          <span className="muted small">Pick a district, then a place you know there.</span>
          <button onClick={onClose}>Close</button>
        </header>
        <div className="citymap-body">
          <svg viewBox="0 0 640 440" aria-label="Streets of Saint Corvin">
            <rect className="sea" x="0" y="0" width="640" height="440" />
            <rect className="land" x="8" y="22" width="624" height="370" rx="18" />
            {game.districts.map((name) => {
              const streets = Object.values(game.locations).filter((location) => location.grid && location.district === name)
              if (!streets.length) return null
              const cols = streets.map((street) => street.grid!.col)
              const row = streets[0].grid!.row
              const x = COL_X(Math.min(...cols)) - 48
              const width = (Math.max(...cols) - Math.min(...cols)) * 100 + 96
              const count = places.filter((place) => place.district === name).length
              const current = name === here.district
              return (
                <g
                  key={name}
                  className={`district${name === selected ? ' selected' : ''}${current ? ' current' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${name}, ${count} known ${count === 1 ? 'place' : 'places'}`}
                  aria-pressed={name === selected}
                  onClick={() => setSelected(name)}
                  onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && setSelected(name)}
                >
                  <rect x={x} y={ROW_Y(row) - 78} width={width} height={156} rx={12} />
                  <text className="name" x={x + width / 2} y={ROW_Y(row) - 56} textAnchor="middle">{name}</text>
                  <text className="count" x={x + width / 2} y={ROW_Y(row) + 70} textAnchor="middle">
                    {current ? 'You are here' : `${count} known ${count === 1 ? 'place' : 'places'}`}
                  </text>
                </g>
              )
            })}
            {/* Roads: along each row, and across between the rows. */}
            {[0, 1].map((row) => <line key={`r${row}`} className="road" x1={30} y1={ROW_Y(row)} x2={610} y2={ROW_Y(row)} />)}
            {[0, 1, 2, 3, 4, 5].map((col) => <line key={`c${col}`} className="road" x1={COL_X(col)} y1={40} x2={COL_X(col)} y2={380} />)}
            {Object.values(game.locations).filter((location) => location.grid).map((street) => {
              const cx = COL_X(street.grid!.col)
              const cy = ROW_Y(street.grid!.row)
              const lots = LOT_DOORS.map((letter) => Object.entries(street.map.exits).find(([id, point]) => game.locations[id]?.building && street.map.rows[point.y]?.[point.x] === letter)?.[0])
              return (
                <g key={street.id} className={`street-node${street.id === here.id || game.locations[here.id].building?.street === street.id ? ' here' : ''}`}>
                  {lots.map((id, index) => {
                    if (!id) return null
                    const place = game.locations[id]
                    const known = places.some((entry) => entry.id === id)
                    const type = BUILDING_TYPES.find((entry) => entry.id === place.building!.type)
                    const north = index < 4
                    const home = homes.has(id)
                    const toLet = !!place.rental && !home
                    const lx = cx + LOT_OFFSETS[index % 4] - 7
                    const ly = north ? cy - 30 : cy + 10
                    return (
                      <g key={id}>
                        <rect
                          className={`lot${known ? ' known' : ''}${id === here.id ? ' here' : ''}${home ? ' home' : ''}${toLet ? ' to-let' : ''}`}
                          x={lx} y={ly} width={14} height={20} rx={2}
                          style={known && !home ? { fill: `#${(type?.colour ?? 0x8a8a8a).toString(16).padStart(6, '0')}` } : undefined}
                        >
                          <title>{game.owned?.[id]?.letOut ? `Yours, let to a tenant: ${place.name}` : game.owned?.[id] ? `Your home (owned): ${place.name}` : home ? `Your home: ${place.name}` : toLet ? `To let: ${place.name}, $${place.rental!.weekly} a week` : known ? `${place.name} (${type?.sign ?? place.kind})` : 'A building you have not been into'}</title>
                        </rect>
                        {home && <text className="home-mark" x={lx + 7} y={ly + 15} textAnchor="middle">⌂</text>}
                        {toLet && <text className="let-mark" x={lx + 7} y={ly + 15} textAnchor="middle">$</text>}
                      </g>
                    )
                  })}
                  <circle className="junction" cx={cx} cy={cy} r={5} />
                  <text className="street-name" x={cx} y={cy + 44} textAnchor="middle">{street.name}</text>
                </g>
              )
            })}
            <text className="sea-label" x="320" y="420" textAnchor="middle">Corvin Sound</text>
            <g className="legend" transform="translate(470 420)">
              <rect className="lot home" x={0} y={-12} width={11} height={15} rx={2} />
              <text className="home-mark" x={5.5} y={0} textAnchor="middle" fontSize={10}>⌂</text>
              <text className="legend-text" x={18} y={0}>Your home</text>
              <rect className="lot to-let" x={86} y={-12} width={11} height={15} rx={2} />
              <text className="let-mark" x={91.5} y={0} textAnchor="middle" fontSize={10}>$</text>
              <text className="legend-text" x={104} y={0}>To let</text>
            </g>
          </svg>

          <div className="citymap-side">
            <div>
              <h3>{selected}</h3>
              <p className="muted">{summary}</p>
            </div>
            <div className="places">
              {inDistrict.map((place) => {
                const isHere = place.id === here.id
                return (
                  <div key={place.id} className="place">
                    <div className="grow">
                      <div className="name">{homes.has(place.id) ? <>⌂ {place.name}</> : place.name}</div>
                      <div className="small muted kind">{place.rental && !homes.has(place.id) ? `To let · $${place.rental.weekly} a week · ` : ''}{place.grid ? 'Street' : `${BUILDING_TYPES.find((type) => type.id === place.building?.type)?.sign ?? place.kind.replace('_', ' ')}${place.building ? ` · ${game.locations[place.building.street]?.name ?? ''}` : ''}${place.visited ? '' : ' · not visited yet'}`}</div>
                    </div>
                    {isHere
                      ? <span className="muted small">You are here</span>
                      : (
                        <button className="primary" disabled={locked} onClick={() => onTravel(place.id)} aria-label={`Go to ${place.name}`}>
                          Go · {formatDuration(travelMinutes(game, place.id))}
                        </button>
                      )}
                  </div>
                )
              })}
            </div>
            <p className="small muted">Every street is on the map. Buildings join it once you have been inside, or once you know someone who lives or works there.</p>
          </div>
        </div>
      </div>
    </div>
  )
}

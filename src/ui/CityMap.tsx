import { useEffect, useState } from 'react'
import { DISTRICTS } from '../content/setting'
import { formatDuration, knownPlaces } from '../engine/state'
import type { GameState } from '../engine/types'

// A schematic of Saint Corvin. Shapes are drawn by hand; only names are data.
const SHAPES: Record<string, { points: string; label: [number, number] }> = {
  'The Narrows': { points: '30,50 215,35 230,195 45,205', label: [130, 118] },
  'Meridian Hill': { points: '215,35 420,45 425,190 230,195', label: [322, 112] },
  'Glasshouse': { points: '420,45 610,60 605,200 425,190', label: [515, 122] },
  'Lantern Row': { points: '45,205 230,195 250,335 60,330', label: [146, 262] },
  'Ropewalk': { points: '230,195 425,190 435,345 250,335', label: [335, 264] },
  'Saltmarsh Flats': { points: '425,190 605,200 615,330 435,345', label: [520, 264] },
}

const TRAM = '130,138 322,132 515,142 520,284 335,284 146,282 130,138'

export function travelMinutes(game: GameState, locationId: string): number {
  const here = game.locations[game.currentLocationId]
  return game.locations[locationId].district === here.district ? 10 : 30
}

/** The city map: pick a district, then a place you know in it. */
export function CityMap(props: { game: GameState; locked: boolean; onTravel: (locationId: string) => void; onClose: () => void }) {
  const { game, locked, onTravel, onClose } = props
  const here = game.locations[game.currentLocationId]
  const [selected, setSelected] = useState(here.district)
  const places = knownPlaces(game)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const inDistrict = places
    .filter((place) => place.district === selected)
    .sort((a, b) => Number(b.hub) - Number(a.hub) || a.name.localeCompare(b.name))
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
          <svg viewBox="0 0 640 440" aria-label="Districts of Saint Corvin">
            <rect className="sea" x="0" y="0" width="640" height="440" />
            <polygon className="land" points="14,36 222,18 626,44 632,338 436,360 250,350 52,346 28,212" />
            <line className="pier" x1="566" y1="334" x2="590" y2="404" />
            <rect className="pier-end" x="581" y="398" width="18" height="14" />
            <polyline className="tram" points={TRAM} />
            {game.districts.map((name) => {
              const shape = SHAPES[name]
              if (!shape) return null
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
                >
                  <polygon points={shape.points} />
                  <text className="name" x={shape.label[0]} y={shape.label[1]} textAnchor="middle">{name}</text>
                  <text className="count" x={shape.label[0]} y={shape.label[1] + 20} textAnchor="middle">
                    {current ? 'You are here' : `${count} known ${count === 1 ? 'place' : 'places'}`}
                  </text>
                </g>
              )
            })}
            <text className="sea-label" x="330" y="412" textAnchor="middle">Corvin Sound</text>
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
                      <div className="name">{place.name}</div>
                      <div className="small muted kind">{place.visited ? place.kind.replace('_', ' ') : 'Not visited yet'}</div>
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
            <p className="small muted">Places you discover in the story are added here. Arriving somewhere is a game-master turn.</p>
          </div>
        </div>
      </div>
    </div>
  )
}

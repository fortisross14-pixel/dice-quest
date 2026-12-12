import { useState } from 'react'
import { shortWhen } from '../engine/calendar'
import { approvalLabel, approvalOf } from '../engine/party'
import { DisplayName, ageText, relOf } from '../engine/people'
import { ATTITUDE_LABELS } from '../engine/rules'
import type { Actor, GameState, Relations } from '../engine/types'
import { Token } from './common'

const METERS: { key: keyof Relations; label: string }[] = [
  { key: 'personal', label: 'Personal' },
  { key: 'business', label: 'Business' },
  { key: 'romantic', label: 'Romantic' },
]

function Meter(props: { label: string; value: number }) {
  return (
    <div className="meter">
      <span>{props.label}</span>
      <div className="meter-track"><i style={{ width: `${props.value}%` }} /></div>
      <b>{props.value}</b>
    </div>
  )
}

function Fact(props: { label: string; value?: string | null }) {
  return (
    <div className="fact">
      <span>{props.label}</span>
      <b className={props.value ? '' : 'unknown'}>{props.value || '?'}</b>
    </div>
  )
}

/** Everything the party knows about one person. */
function Dossier(props: { game: GameState; actor: Actor }) {
  const { game, actor } = props
  const persona = actor.persona
  const profile = persona?.profile
  const known = persona?.known
  const rel = relOf(actor)
  const name = (id: string) => {
    const other = game.actors[id]
    return other ? DisplayName(other) : 'Someone'
  }
  const offers = Object.values(game.offers).filter((offer) => offer.giverId === actor.id && offer.status !== 'hidden')
  return (
    <div className="dossier">
      <header>
        <Token name={actor.known === false ? '?' : actor.name} attitude={actor.attitude} />
        <div>
          <h3>{DisplayName(actor)}</h3>
          <div className="sub">
            {actor.known === false ? 'Name unknown' : actor.role}
            {game.party.memberIds.includes(actor.id) ? ` · with you, ${approvalLabel(approvalOf(actor))}` : ` · ${ATTITUDE_LABELS[actor.attitude]}`}
            {persona?.partner ? ' · your partner' : ''}
          </div>
        </div>
      </header>

      <div className="meters">
        {METERS.map((meter) => <Meter key={meter.key} label={meter.label} value={rel[meter.key]} />)}
      </div>

      {profile && (
        <div className="facts">
          <Fact label="Gender" value={profile.gender === 'nonbinary' ? 'non-binary' : profile.gender} />
          <Fact label="Age" value={ageText(profile.age)} />
          <Fact label="Job" value={known?.job ? profile.job : null} />
          <Fact label="Lives" value={known?.residence ? profile.residence : null} />
          <Fact label="With strangers" value={known?.social || (persona?.talks ?? 0) >= 2 ? profile.social : null} />
          <Fact label="Into" value={known?.orientation ? { straight: 'the opposite sex', gay: 'the same sex', bi: 'anyone', ace: 'nobody, romantically' }[profile.orientation] : null} />
          <Fact label="What you've learned" value={known?.traits.length ? known.traits.join(', ') : null} />
        </div>
      )}

      {persona?.secretKnown && <div className="notice">You've heard: {persona.secret}</div>}

      <h4>Dealings</h4>
      <div className="timeline">
        {(persona?.history ?? []).length === 0 && offers.length === 0 && <div className="muted small">Nothing yet.</div>}
        {(persona?.history ?? []).map((entry, index) => (
          <div key={index}><span className="day">Day {entry.day}</span>{entry.text}</div>
        ))}
        {offers.filter((offer) => offer.day !== undefined && offer.status === 'accepted').map((offer) => (
          <div key={offer.id} className="upcoming"><span className="day">{shortWhen({ day: offer.day!, slot: offer.slot! })}</span>{offer.summary}, ${offer.reward}</div>
        ))}
      </div>

      <h4>Hearsay</h4>
      <div className="timeline">
        {(persona?.hearsay ?? []).length === 0 && <div className="muted small">Nobody has told you anything about them yet.</div>}
        {(persona?.hearsay ?? []).map((entry, index) => (
          <div key={index}><span className="day">{name(entry.from)}</span>{entry.text}</div>
        ))}
      </div>
    </div>
  )
}

/** The journal's people page: everyone met, and a file on whoever is picked. */
export function PeoplePage(props: { game: GameState }) {
  const { game } = props
  const people = Object.values(game.actors)
    .filter((actor) => actor.kind !== 'player' && actor.met && !/^(Dock guard|Second guard|Officer )/.test(actor.name))
    .sort((a, b) => relOf(b).personal - relOf(a).personal)
  const [picked, setPicked] = useState<string | null>(people[0]?.id ?? null)
  const actor = picked ? game.actors[picked] : undefined
  if (people.length === 0) return <div className="muted">Nobody yet. Talk to people to get to know them.</div>
  return (
    <div className="people-page">
      <div className="people-list">
        {people.map((person) => (
          <button key={person.id} className={person.id === picked ? 'on' : ''} onClick={() => setPicked(person.id)}>
            <Token name={person.known === false ? '?' : person.name} attitude={person.attitude} small />
            <span>{DisplayName(person)}</span>
          </button>
        ))}
      </div>
      {actor && <Dossier game={game} actor={actor} />}
    </div>
  )
}

import { Icon } from './icons'
import { useStore } from '../store/store'
import { shortWhen } from '../engine/calendar'
import { approvalLabel, approvalOf } from '../engine/party'
import { DisplayName, ageText, relOf } from '../engine/people'
import { ATTITUDE_LABELS } from '../engine/rules'
import type { Actor, GameState, Relations } from '../engine/types'
import { Drawer, Token } from './common'

const METERS: { key: keyof Relations; label: string }[] = [
  { key: 'personal', label: 'Friendship' },
  { key: 'business', label: 'Business' },
  { key: 'romantic', label: 'Romance' },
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
        <Token name={actor.known === false ? '?' : actor.name} attitude={actor.attitude} actor={actor} />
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
/** Everyone you have met, one row each; a row opens their page. */
export function PeopleList(props: { game: GameState }) {
  const { game } = props
  const openPerson = useStore((state) => state.openPerson)
  const people = Object.values(game.actors)
    .filter((actor) => actor.kind !== 'player' && actor.met && !/^(Dock guard|Second guard|Officer )/.test(actor.name))
    .sort((a, b) => Number(b.locationId === game.currentLocationId) - Number(a.locationId === game.currentLocationId) || relOf(b).personal - relOf(a).personal)
  if (people.length === 0) return <div className="muted">Nobody yet. Talk to people to get to know them.</div>
  return (
    <div className="people-rows" role="list">
      {people.map((person) => {
        const rel = relOf(person)
        const job = person.persona?.known?.job && person.persona.profile ? person.persona.profile.job : person.known === false ? 'Name unknown' : person.role
        return (
          <button key={person.id} role="listitem" className="person-row" onClick={() => openPerson(person.id, 'list')}>
            <Token name={person.known === false ? '?' : person.name} attitude={person.attitude} actor={person} small />
            <span className="grow">
              <b>{DisplayName(person)}</b>
              <span className="sub">{job}{person.locationId === game.currentLocationId ? ' · here' : ''}</span>
            </span>
            <span className="mini-meters" aria-label={`Friendship ${Math.round(rel.personal)}`}>
              <i style={{ width: `${rel.personal}%` }} />
            </span>
            <Icon name="back" size={16} className="chevron" />
          </button>
        )
      })}
    </div>
  )
}

/** The people list as its own screen. */
export function PeopleDrawer(props: { game: GameState; onClose: () => void }) {
  return (
    <Drawer title="People" onClose={props.onClose}>
      <PeopleList game={props.game} />
    </Drawer>
  )
}

/** One person's page, with a way back to where it was opened. */
export function PersonDrawer(props: { game: GameState }) {
  const view = useStore((state) => state.personView)
  const closePerson = useStore((state) => state.closePerson)
  const openModal = useStore((state) => state.openModal)
  const actor = view ? props.game.actors[view.id] : undefined
  if (!view || !actor) return null
  const backLabel = view.from === 'list' ? 'People' : view.from === 'chat' ? 'Story' : 'Map'
  return (
    <Drawer title={DisplayName(actor)} onClose={() => { closePerson(); openModal(null) }} onBack={closePerson} backLabel={backLabel}>
      <Dossier game={props.game} actor={actor} />
    </Drawer>
  )
}

/** The journal's storylines page: what the party has heard is going on in town. */
export function StorylinesPage(props: { game: GameState }) {
  const { game } = props
  const stories = Object.values(game.storylines ?? {}).filter((story) => story.known)
  const active = stories.filter((story) => story.status === 'active')
  const over = stories.filter((story) => story.status === 'over')
  const unknown = Object.values(game.storylines ?? {}).filter((story) => !story.known && story.status === 'active').length
  const progressText = (story: (typeof stories)[number]) => {
    if (story.kind === 'wedding') return story.progress.calledOff ? 'It may not happen.' : story.progress.invited ? 'You are invited.' : 'You are not invited.'
    if (story.kind === 'election') {
      const side = story.progress.side
      if (!side) return 'You are not on either side.'
      const candidate = game.actors[side > 0 ? story.roles.candidateA : story.roles.candidateB]
      const ours = Object.entries(story.progress).filter(([key, value]) => key.startsWith('v_') && value === side).length
      return story.sides ? `You are backing '${story.sides[side > 0 ? 0 : 1]}' with ${candidate.name}. ${ours} voters on your side.` : `You are campaigning for ${candidate.name}. ${ours} voters on your side.`
    }
    if (story.kind === 'feud') {
      const calm = [story.roles.rivalA, story.roles.rivalB].filter((id) => story.progress[`calm_${id}`]).length
      return calm === 2 ? 'You have talked them both down.' : `${calm} of 2 talked down.`
    }
    if (story.kind === 'missing') {
      return story.progress.located ? `You think you know where to look: ${game.locations[story.placeId]?.name}.` : 'Ask around: two people who saw something will point you to the right place.'
    }
    if (story.kind === 'eviction') return `$${Math.min(story.progress.invested ?? 0, story.progress.target ?? 0)} of $${story.progress.target} raised.`
    if (story.kind === 'festival') return story.progress.attended ? 'You went.' : 'Anyone can go.'
    if (story.kind === 'crime') {
      const found = Object.keys(story.progress).filter((key) => key.startsWith('clue_')).length
      return `${found} witness${found === 1 ? '' : 'es'} talked to you. ${found >= 2 ? 'Enough to accuse someone.' : 'You need two to accuse anyone.'}`
    }
    return story.progress.invested ? `You put in $${story.progress.invested}.` : story.odds !== undefined ? 'You have not bet anything.' : 'You have not put any money in.'
  }
  return (
    <div className="stack">
      {active.length === 0 && <div className="muted">You haven't heard about anything going on yet. Ask people what's happening in town.</div>}
      {active.map((story) => (
        <div key={story.id} className="story-card">
          <div className="story-head"><b>{story.title}</b><span>{shortWhen(story)}{story.kind !== 'missing' ? ` · ${game.locations[story.placeId]?.name}` : ''}</span></div>
          <p>{story.summary}</p>
          <div className="small accent">{progressText(story)}</div>
          <div className="timeline">{story.notes.map((entry, index) => <div key={index}><span className="day">Day {entry.day}</span>{entry.text}</div>)}</div>
        </div>
      ))}
      {unknown > 0 && <div className="small muted">There is more going on in town that you haven't heard about. People talk, if they trust you.</div>}
      {over.length > 0 && (
        <div className="section">
          <h3>Over</h3>
          {over.map((story) => <div key={story.id} className="list-row"><div><b>{story.title}</b><div className="sub">{story.outcome}</div></div></div>)}
        </div>
      )}
    </div>
  )
}

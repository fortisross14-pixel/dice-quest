import { useState } from 'react'
import { SLOTS, now, sameSlot, weekday, weekdayIndex, type Slot } from '../engine/calendar'
import type { GameState } from '../engine/types'
import { useStore } from '../store/store'
import { Drawer } from './common'

interface Entry {
  key: string
  title: string
  place?: string
  kind: string
  status: string
  noteId?: string
}

/** What is planned for each slot of the coming week: jobs, shifts, events, and the player's own notes. */
export function AgendaDrawer(props: { game: GameState; onClose: () => void }) {
  const { game } = props
  const addNote = useStore((state) => state.addNote)
  const removeNote = useStore((state) => state.removeNote)
  const current = now(game)
  const days = Array.from({ length: 7 }, (_, index) => current.day + index)
  const [noteDay, setNoteDay] = useState(current.day)
  const [noteSlot, setNoteSlot] = useState<Slot>('evening')
  const [noteText, setNoteText] = useState('')

  function entriesFor(day: number, slot: Slot): Entry[] {
    const entries: Entry[] = game.agenda
      .filter((entry) => entry.day === day && entry.slot === slot && entry.status !== 'cancelled')
      .map((entry) => ({
        key: entry.id, title: entry.title, place: entry.placeId ? game.locations[entry.placeId]?.name : undefined,
        kind: entry.kind, status: entry.status, noteId: entry.kind === 'note' ? entry.id : undefined,
      }))
    for (const job of Object.values(game.jobs ?? {})) {
      if (job.slot === slot && job.days.includes(weekdayIndex(day)) && day >= job.hiredDay && !entries.some((entry) => entry.title === job.title)) {
        const status = job.worked.includes(day) ? 'done' : job.missed.includes(day) ? 'missed' : 'planned'
        entries.push({ key: `${job.id}_${day}`, title: job.title, place: game.locations[job.placeId]?.name, kind: 'shift', status })
      }
    }
    for (const story of Object.values(game.storylines ?? {})) {
      if (story.known && story.status === 'active' && story.day === day && story.slot === slot) {
        entries.push({ key: story.id, title: story.title, place: game.locations[story.placeId]?.name, kind: 'event', status: 'planned' })
      }
    }
    return entries
  }

  return (
    <Drawer title="Agenda" onClose={props.onClose}>
      <div className="agenda">
        {days.map((day) => (
          <div key={day} className={`agenda-day${day === current.day ? ' today' : ''}`}>
            <div className="agenda-date"><b>{weekday(day)}</b><span>Day {day}</span></div>
            <div className="agenda-slots">
              {SLOTS.map((slot) => {
                const entries = entriesFor(day, slot)
                const isNow = sameSlot(current, { day, slot })
                return (
                  <div key={slot} className={`agenda-slot${isNow ? ' now' : ''}${entries.length ? ' busy' : ''}`}>
                    <span className="slot-name">{slot}{isNow ? ' · now' : ''}</span>
                    {entries.map((entry) => (
                      <div key={entry.key} className={`agenda-entry ${entry.kind} ${entry.status}`}>
                        <b>{entry.title}</b>
                        {entry.place && <span>{entry.place}</span>}
                        {entry.status !== 'planned' && <em>{entry.status}</em>}
                        {entry.noteId && <button className="link small" onClick={() => removeNote(entry.noteId!)}>remove</button>}
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="section stack">
        <h3>Add your own note</h3>
        <div className="row">
          <select value={noteDay} onChange={(event) => setNoteDay(Number(event.target.value))}>
            {days.map((day) => <option key={day} value={day}>{weekday(day)} (day {day})</option>)}
          </select>
          <select value={noteSlot} onChange={(event) => setNoteSlot(event.target.value as Slot)}>
            {SLOTS.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
          </select>
        </div>
        <div className="row">
          <input type="text" placeholder="e.g. Visit the market, call the cousin" maxLength={80} value={noteText} onChange={(event) => setNoteText(event.target.value)} />
          <button className="primary" disabled={!noteText.trim()} onClick={() => { addNote(noteDay, noteSlot, noteText); setNoteText('') }}>Add</button>
        </div>
      </div>
    </Drawer>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import type { Actor } from '../engine/types'
import { lookFor } from '../stage3d/people'
import { portraitOf } from '../stage3d/portrait'
import { useStore } from '../store/store'

export function initials(name: string): string {
  const words = name.trim().split(/\s+/)
  return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase()
}

export function Token(props: { name: string; attitude?: number; party?: boolean; small?: boolean; actor?: Actor }) {
  const tone = props.party ? 'party' : `att-${props.attitude ?? 0}`
  const graphics = useStore((state) => state.settings.graphics)
  const picture = props.actor && graphics === '3d' ? portraitOf(lookFor(props.actor)) : null
  if (picture) return <div className={`token portrait ${tone}${props.small ? ' small' : ''}`} aria-hidden><img src={picture} alt="" /></div>
  return <div className={`token ${tone}${props.small ? ' small' : ''}`} aria-hidden>{initials(props.name)}</div>
}

export function signed(value: number): string {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`
}

export function Drawer(props: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && props.onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
      <aside className="drawer" role="dialog" aria-label={props.title}>
        <header>
          <h2>{props.title}</h2>
          <button onClick={props.onClose}>Close</button>
        </header>
        <div className="content">{props.children}</div>
      </aside>
    </div>
  )
}

export function Dialog(props: { title: string; children: ReactNode }) {
  return (
    <div className="overlay center">
      <div className="dialog" role="dialog" aria-label={props.title}>
        <h2>{props.title}</h2>
        {props.children}
      </div>
    </div>
  )
}

/** Shows long text folded to a short lead, with the rest one click away. */
export function Folded(props: { text: string; limit: number; lead: number }) {
  const [open, setOpen] = useState(false)
  const words = props.text.split(/\s+/)
  if (words.length <= props.limit) return <>{props.text}</>
  return (
    <>
      {open ? props.text : `${words.slice(0, props.lead).join(' ')}… `}
      <button className="link" style={{ fontFamily: 'var(--sans)', fontSize: 14, marginLeft: 6 }} onClick={() => setOpen(!open)}>
        {open ? 'Less' : 'More'}
      </button>
    </>
  )
}

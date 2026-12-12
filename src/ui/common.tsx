import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icons'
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

/**
 * Keeps keyboard focus inside a modal: focuses its first control on open, wraps
 * Tab at the ends, closes on Escape, and gives focus back to where it was.
 */
export function useModalFocus(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const box = ref.current
    const focusable = () => [...(box?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])]
    focusable()[0]?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !box) return
      const items = focusable()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      } else if (!box.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

export function Drawer(props: { title: string; onClose: () => void; children: ReactNode; onBack?: () => void; backLabel?: string }) {
  const ref = useRef<HTMLElement>(null)
  const close = useRef(props.onClose)
  close.current = props.onClose
  useModalFocus(ref, () => close.current())
  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
      <aside className="drawer panel" role="dialog" aria-modal="true" aria-label={props.title} ref={ref}>
        <header>
          {props.onBack && <button className="back-button" onClick={props.onBack}><Icon name="back" size={18} /> {props.backLabel ?? 'Back'}</button>}
          <h2>{props.title}</h2>
          <button className="icon-button" onClick={props.onClose} aria-label="Close" title="Close (Esc)"><Icon name="close" /></button>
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

import { useRef } from 'react'
import type { Activity } from '../content/activities'
import { NEED_NAMES, readingFun, skillProgress, type NeedId } from '../engine/needs'
import { SKILLS } from '../engine/rules'
import type { GameState, SkillId } from '../engine/types'
import { activitiesHere } from '../play/activities'
import { useModalFocus } from './common'
import { Icon } from './icons'

function duration(minutes: number): string {
  if (!minutes) return 'until morning'
  return minutes % 60 ? `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h ` : ''}${minutes % 60} min` : `${minutes / 60} h`
}

function effectsText(game: GameState, activity: Activity): string {
  const player = game.actors[game.playerId]
  const needs: Partial<Record<NeedId, number>> = { ...activity.needs }
  if (activity.reading) needs.fun = (needs.fun ?? 0) + readingFun(player, activity.reading)
  if (activity.sleep) return 'Energy full, health back'
  return (Object.entries(needs) as [NeedId, number][]).filter(([, value]) => value).map(([need, value]) => `${NEED_NAMES[need]} ${value > 0 ? '+' : '−'}${Math.abs(value)}`).join(' · ')
}

/** What you can do here: needs, fun and training, with what each costs and gives. */
export function ActivitySheet(props: { game: GameState; locked: boolean; onDo: (activity: Activity, skill?: SkillId) => void; onClose: () => void }) {
  const { game } = props
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(props.onClose)
  close.current = props.onClose
  useModalFocus(ref, () => close.current())
  const player = game.actors[game.playerId]
  const list = activitiesHere(game)
  return (
    <div className="overlay center" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
      <div className="shop-sheet activity-sheet panel" role="dialog" aria-label="Things to do here" ref={ref}>
        <header>
          <h2>Things to do here</h2>
          <span className="pill money"><Icon name="coin" size={16} /> ${game.party.money}</span>
          <button className="icon-button" aria-label="Close" onClick={props.onClose}><Icon name="close" /></button>
        </header>
        <div className="shop-items">
          {list.map(({ activity, blocked }) => (
            <div key={activity.id} className={`shop-item activity${blocked ? ' blocked' : ''}`}>
              <div className="grow">
                <b>{activity.label}</b>
                <span>{activity.hint}</span>
                <span className="meta">{activity.cost ? `$${activity.cost}` : 'Free'} · {duration(activity.minutes)}{effectsText(game, activity) ? ` · ${effectsText(game, activity)}` : ''}</span>
                {blocked && <span className="why">{blocked}</span>}
                {activity.skills && !blocked && (
                  <div className="skill-picks">
                    {activity.skills.map((skill) => {
                      const progress = skillProgress(player, skill)
                      return (
                        <button key={skill} disabled={props.locked} onClick={() => props.onDo(activity, skill)} aria-label={`${activity.label}: ${SKILLS[skill].name}`}>
                          {SKILLS[skill].name} <small>+{activity.points} · {progress.rank === 'expert' ? 'expert' : `${progress.points}/${progress.next}`}</small>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              {!activity.skills && (
                <button className="primary" disabled={props.locked || !!blocked} onClick={() => props.onDo(activity)} aria-label={activity.label}>Do it</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

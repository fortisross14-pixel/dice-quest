// Authored story moments. Each checks whether an intent touches it and, if so,
// plays it out instead of the ordinary rules.

import type { Intent } from '../engine/intent'
import type { SkillId } from '../engine/rules'
import { addItem } from '../engine/state'
import type { Play } from './play'
import { spec } from './resolve'

const MARA = 'npc_mara_voss'

function mentionsEnvelope(intent: Intent): boolean {
  if (intent.kind !== 'action') return false
  return /envelope/i.test(`${intent.item ?? ''} ${intent.target ?? ''} ${intent.summary ?? ''}`)
}

/** Plays a beat if this intent triggers one. Returns true if it did. */
export async function runBeat(play: Play, actorId: string, intent: Intent): Promise<boolean> {
  // The envelope behind the bar: Mara hands it over only to someone she believes.
  if (intent.kind === 'say' && intent.to === MARA && !play.flag('envelope_given') && play.state.currentLocationId === 'loc_stopped_clock') {
    const tone = intent.tone
    const skill: SkillId = tone === 'lie' ? 'deception' : tone === 'threaten' ? 'intimidation' : tone === 'persuade' ? 'persuasion' : 'empathy'
    const refused = play.flag('envelope_refused')
    play.speech('Mara Voss', refused ? '"You again. Try me with the truth this time."' : '"Depends who\'s asking."')
    play.narrate(refused ? 'She folds her arms and waits.' : 'She sets the glass down. She is deciding whether you are the one she was told to expect.')
    const result = await play.check(spec(actorId, skill, tone === 'threaten' || refused ? 'hard' : 'moderate', 'Convince Mara the envelope is yours', MARA))
    if (result.success) {
      play.speech('Mara Voss', '"You\'re who it\'s for, all right."')
      play.narrate('She slides a brown envelope across the bar, something small and heavy inside. Behind you a stool scrapes: the man in the football scarf is suddenly very interested in his phone.')
      play.tool('give_item', { name: 'Brown envelope', description: 'Unmarked, sealed, with something small and heavy inside.', quantity: 1 })
      play.tool('set_attitude', { actor: MARA, change: tone === 'threaten' ? 'worse' : 'better', reason: 'The envelope' })
      play.tool('update_quest', { quest: 'The Envelope', action: 'start', note: 'Mara gave you the envelope that was left at the Stopped Clock.' })
      play.setFlag('envelope_given')
    } else {
      play.speech('Mara Voss', '"Maybe come back when you can say who sent you."')
      play.narrate('The envelope stays under the till. The man in the football scarf has watched the whole exchange, and he is smiling into his beer.')
      play.tool('set_attitude', { actor: MARA, change: 'worse', reason: 'Pushed too early' })
      play.tool('record_fact', { subject: 'Desmond Pike', fact: 'Pike saw Mara refuse to hand over the envelope.' })
      play.setFlag('envelope_refused')
    }
    return true
  }

  // Opening the envelope.
  const hasEnvelope = play.state.party.inventory.some((item) => item.name === 'Brown envelope')
  if (hasEnvelope && intent.kind === 'action' && mentionsEnvelope(intent) && ['use', 'examine', 'search', 'improvise'].includes(intent.verb)) {
    play.narrate('Inside: a cheap wristwatch, stopped at 3:07, and a folded note in small, careful handwriting. "It runs backwards when one is coming. Don\'t let them have it. T.W."')
    play.update((draft) => {
      draft.party.inventory = draft.party.inventory.filter((item) => item.name !== 'Brown envelope')
      addItem(draft.party.inventory, 'Stopped wristwatch', 'Stopped at 3:07. The note says it runs backwards when "one" is coming.', 1)
      addItem(draft.party.inventory, 'Note from T.W.', '"It runs backwards when one is coming. Don\'t let them have it. T.W."', 1)
    })
    play.tool('update_quest', { quest: 'The Envelope', action: 'advance', note: 'Inside: a watch stopped at 3:07 and a note from someone signing as T.W.' })
    play.tool('record_fact', { subject: 'T.W.', fact: 'T.W. left the player a watch stopped at 3:07 and a warning not to let "them" have it.' })
    play.setFlag('envelope_opened')
    return true
  }
  return false
}

/** Things that happen on their own after a turn. */
export function afterTurn(play: Play): void {
  if (play.flag('envelope_given') && !play.flag('stutter') && play.state.currentLocationId === 'loc_stopped_clock') {
    if (!play.flag('stutter_wait')) {
      play.setFlag('stutter_wait')
      return
    }
    play.narrate('For a heartbeat the room hangs: the rain stops mid-air against the glass, the jukebox holds one note, nobody breathes. Then everything lurches on.')
    play.speech('Old Anselm', '"There. You felt that one too."')
    play.tool('record_fact', { subject: 'Saint Corvin', fact: 'A stutter froze the Stopped Clock for a second, and Old Anselm noticed the player felt it.' })
    play.tool('advance_time', { minutes: 5 })
    play.setFlag('stutter')
  }
}

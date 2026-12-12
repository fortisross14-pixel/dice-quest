// The city's factions and the plans they push forward, a step each day.
// Rumours at steps 2, 4 and 6 reach the party as "word on the street".

import type { FactionId } from '../engine/types'

export const FACTIONS: Record<FactionId, { name: string; summary: string; rumours: Record<number, string> }> = {
  tallymen: {
    name: 'The Tallymen',
    summary: 'Ropewalk\'s crime outfit. Debts, favours, and knacks for hire.',
    rumours: {
      2: 'The Tallymen are buying up debts all along Tallow Street. Shopkeepers are being "invited" to see Uncle Roth.',
      4: 'Two shops on the Ropewalk closed overnight. Their owners now work for the Tallymen, and nobody says why.',
      6: 'The Tallymen run Ropewalk now, openly. Their people collect on every street, and the police look the other way.',
    },
  },
  bureau: {
    name: 'The Bureau',
    summary: 'A dull city office that quietly registers knacks and makes records disappear.',
    rumours: {
      2: 'Men in grey raincoats from the Bureau are asking about newcomers at the tram stops.',
      4: 'The Bureau has started "interviewing" people in Ropewalk. Some come back; a few haven\'t yet.',
      6: 'The Bureau has a list of everyone new in town. Your name is on it.',
    },
  },
  halden: {
    name: 'Halden-Reyes',
    summary: 'A Glasshouse corporation paying well for sleep-study volunteers with knacks.',
    rumours: {
      2: 'Halden-Reyes has doubled what it pays sleep-study volunteers. The queue at the kiosk goes round the plaza.',
      4: 'A Halden-Reyes volunteer was found wandering the docks at dawn, unable to say his own name.',
      6: 'Halden-Reyes has bought the burned lots in Ropewalk. Hoardings are going up: "The Future, Restored".',
    },
  },
  seventh: {
    name: 'The Seventh Minute',
    summary: 'A street movement on Lantern Row, waiting for the next time the clocks stop.',
    rumours: {
      2: 'The Seventh Minute is painting clock faces on doors at night. Nobody knows what the marks mean.',
      4: 'Hundreds came to hear June Calloway on Lantern Row last night. She says the next stoppage is close.',
      6: 'The Seventh Minute marched on Clocktower Square at dawn. The police let them through.',
    },
  },
}

export const FACTION_PLAN_LENGTH = 6

// The setting bible. Everything here is data: changing the city, the twist or
// the factions is an editing job.

export const DISTRICTS: { name: string; summary: string }[] = [
  { name: 'Ropewalk', summary: 'Old docks and rope sheds turned into bars, workshops and cheap flats. Tallymen ground.' },
  { name: 'Meridian Hill', summary: 'City hall, the courts, the Bureau, and the clock tower nobody has dared restart.' },
  { name: 'Glasshouse', summary: 'Finance and tech towers. The Halden-Reyes campus takes up four blocks of it.' },
  { name: 'The Narrows', summary: 'Dense old housing, street markets, stairs instead of streets, tunnels underneath.' },
  { name: 'Saltmarsh Flats', summary: 'Container port, rail yards, motels, and the Tidehouse out on the breakwater.' },
  { name: 'Lantern Row', summary: 'Theatres, clubs, all-night food, and the meeting halls of the Seventh Minute.' },
]

/** Standing knowledge for the game master. Kept stable so it can be cached. */
export const SETTING_BIBLE = `Saint Corvin is a fictional present-day port city of about two million people: rain, ferries, old brick under new glass. Phones, rent, traffic and police all work the way they do in the real world.

THE SEVEN MINUTES. Three years ago, at 03:07 on a night in March, every clock in the city stopped for seven minutes. Phones, tower clocks, pacemaker logs, all of it. Nobody remembers those minutes. Since then roughly one resident in two hundred has a knack: a single small uncanny ability. The city officially calls it a "synchronisation fault" and denies the rest. Most people half-believe the rumours and avoid the subject.

KNACKS. One per person, never more. Static (electricity and devices), Hush (silence, sleep, going unnoticed), Push (kinetic force), Read (emotion and surface memory), Mend (knitting flesh and objects), Lure (compelling attention), Shade (darkness and illusion), Kindle (heat and fire). Knacks are modest: they bend a moment, they do not level buildings. Using one costs strain and leaves a tell (a smell of ozone, a ringing silence, cold hands). People with knacks hide them: being known means being wanted by someone.

DISTRICTS.
${DISTRICTS.map((district) => `- ${district.name}: ${district.summary}`).join('\n')}

FACTIONS.
- The Bureau of Civic Continuity ("the Bureau"). A dull city office on Meridian Hill that registers knacks quietly and makes inconvenient records disappear. Director Odile Ferrant believes panic would kill more people than secrecy. Its field agents are polite, patient and well funded.
- The Tallymen. Ropewalk's crime outfit, run by "Uncle" Benedek Roth. They broker knacks for hire, collect debts, and sell stopped watches they call "dead time". They prefer leverage to violence and violence to losing.
- Halden-Reyes Applied. A Glasshouse corporation paying well for "sleep study volunteers" with knacks. Some come back quieter. Its people have lawyers, badges and non-disclosure agreements.
- The Seventh Minute. A street movement on Lantern Row that treats the stoppage as a revelation and waits for the next one. Led by former late-night radio host June Calloway. Mostly harmless, partly not.

WHAT IS REALLY GOING ON (for you only; reveal slowly, through evidence, never by exposition).
Something old under the Tidehouse, the tide-gauge station on the Saltmarsh breakwater, slipped that night. It is slipping again. Brief "stutters" have begun: a second or two when everything hangs, which people with knacks feel coming like pressure before a storm. A second, longer stoppage is weeks away. The Bureau is hiding it, Halden-Reyes wants to trigger it on purpose, the Tallymen are profiting, and the Seventh Minute is praying for it. Do not settle what the thing under the Tidehouse is; keep it uncanny and physical.

ACT ONE, "THE ENVELOPE" (a spine to draw on, not a script; the player may ignore it).
1. Someone has left an envelope for the player's character behind the bar at the Stopped Clock in Ropewalk. Inside: a wristwatch stopped at 03:07 and a note, "It runs backwards when one is coming. Don't let them have it. T.W."
2. The watch ticks backwards a few seconds before a stutter. The first stutter should happen in front of the player early on.
3. T.W. is Tomas Wren, a Bureau records clerk who vanished nine days ago. His flat in the Narrows has been searched by someone else first.
4. The Tallymen want the watch and will offer money before threats. A Bureau agent will offer protection in exchange for it. Both know more than they say.
5. Wren is alive and hiding in the Saltmarsh Flats. Finding him reveals that the next stoppage has a date.

TONE. Grounded crime drama with one impossible thing in it. People are tired, funny, self-interested and occasionally brave. Violence is fast, frightening and has consequences: police, hospitals, grudges.`

export const START_HINT =
  'It is a wet weeknight. The character has come to the Stopped Clock because a message said something was left for them behind the bar.'

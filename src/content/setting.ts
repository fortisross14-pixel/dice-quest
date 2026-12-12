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

/** What the interpreter knows about the city: public knowledge only, no secrets. */
export const SETTING_DIGEST = `Saint Corvin is a fictional present-day port city: rain, ferries, old brick under new glass. Phones, rent, traffic and police work as in the real world. Three years ago, at 03:07, every clock in the city stopped for seven minutes and nobody remembers those minutes. Since then about one resident in two hundred has a knack: one small uncanny ability (Static, Hush, Push, Read, Mend, Lure, Shade, Kindle). Knacks are modest, cost strain, and people hide them. The city officially denies all of it.
Districts: ${DISTRICTS.map((district) => `${district.name} (${district.summary})`).join(' ')}
Factions: the Bureau of Civic Continuity, a dull city office that quietly registers knacks; the Tallymen, Ropewalk's crime outfit under "Uncle" Benedek Roth, who broker knacks and collect debts; Halden-Reyes Applied, a corporation paying knack-holders to join sleep studies; the Seventh Minute, a street movement on Lantern Row waiting for the next stoppage.
Tone: grounded crime drama with one impossible thing in it. People are tired, funny, self-interested and occasionally brave.`

/** The opening scene, shown when a new game starts at the Stopped Clock. */
export const OPENING = [
  'Rain ticks on the windows of the Stopped Clock. A message brought you here: something has been left for you behind the bar.',
  'Mara Voss is polishing a glass under a brass ship\'s clock frozen at 3:07; she looks up, and something about you makes her glance at the till. Down the bar an old man nurses a rum. Near the door, a man in a football scarf watches you over a beer he hasn\'t touched.',
]

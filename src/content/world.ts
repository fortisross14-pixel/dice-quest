import type { CharacterSheet } from '../engine/character'
import type { WorldContent } from '../engine/state'
import { DISTRICTS } from './setting'

export const WORLD: WorldContent = {
  districts: DISTRICTS.map((district) => district.name),
  startLocationId: 'loc_stopped_clock',
  locations: [
    {
      id: 'loc_stopped_clock',
      name: 'The Stopped Clock',
      district: 'Ropewalk',
      kind: 'bar',
      description:
        'A narrow dockside bar with a brass ship\'s clock over the till, its hands fixed at 3:07. The owner says it was like that when she bought the place. Nobody believes her.',
      exits: ['loc_tallow_street', 'loc_ropewalk_alley'],
      objects: [
        { name: 'Brass clock', description: 'A ship\'s clock above the till, stopped at 3:07.' },
        { name: 'Jukebox', description: 'A real one, with real records. Half the buttons stick.' },
        { name: 'Corkboard', description: 'Gig posters over missing-person flyers, three layers deep.' },
        { name: 'Back door', description: 'Past the toilets, propped open with a beer crate. Leads to the alley.' },
      ],
    },
    {
      id: 'loc_tallow_street',
      name: 'Tallow Street',
      district: 'Ropewalk',
      kind: 'street',
      description:
        'Cobbles, tram wires and rain. A laundromat, a shuttered chandlery, a noodle counter still open. The harbour is two blocks down and you can smell it.',
      exits: ['loc_stopped_clock', 'loc_home', 'loc_ropewalk_alley'],
      objects: [
        { name: 'Noodle counter', description: 'Four stools, one cook, steam on the window. Open late.' },
        { name: 'Parked van', description: 'A grey panel van with no markings and its engine ticking as it cools.' },
        { name: 'Tram stop', description: 'A shelter with a route map and a clock that is four minutes slow.' },
      ],
    },
    {
      id: 'loc_ropewalk_alley',
      name: 'Alley behind the Clock',
      district: 'Ropewalk',
      kind: 'alley',
      description:
        'Bins, kegs, a fire escape, one working light. It runs from the bar\'s back door out to Tallow Street.',
      exits: ['loc_stopped_clock', 'loc_tallow_street'],
      objects: [
        { name: 'Fire escape', description: 'Rusted but solid. The ladder is pulled up out of reach.' },
        { name: 'Keg stack', description: 'Empty kegs waiting for collection, stacked shoulder high.' },
      ],
    },
    {
      id: 'loc_home',
      name: 'Your place',
      district: 'Ropewalk',
      kind: 'apartment',
      description:
        'A rented room above the laundromat on Tallow Street. Warm floor, thin walls, a window onto the tram wires. It is yours as long as the rent is.',
      exits: ['loc_tallow_street'],
      objects: [
        { name: 'Bed', description: 'Good enough for a full night\'s rest.' },
        { name: 'Window', description: 'Looks down on Tallow Street and the front of the Stopped Clock.' },
      ],
    },
  ],
  npcs: [
    {
      id: 'npc_mara_voss',
      name: 'Mara Voss',
      role: 'owner of the Stopped Clock',
      description: 'Fifties, rolled sleeves, reading glasses on a cord. Misses nothing and comments on half of it.',
      wants: 'A quiet bar and no Tallymen trouble. She is holding an envelope for the player and wants it gone.',
      tier: 'capable',
      strengths: ['insight', 'charm'],
      trained: ['empathy', 'streetwise', 'composure', 'persuasion'],
      knack: null,
      attitude: 1,
      locationId: 'loc_stopped_clock',
    },
    {
      id: 'npc_desmond_pike',
      name: 'Desmond Pike',
      role: 'Tallymen runner',
      description: 'Late twenties, football scarf, one beer he has not touched in an hour. Sits where he can see the door.',
      wants: 'To see who collects the envelope and tell Uncle Roth. He would rather not get hurt doing it.',
      tier: 'capable',
      strengths: ['reflex', 'insight'],
      trained: ['stealth', 'streetwise', 'brawl', 'perception'],
      knack: null,
      attitude: -1,
      locationId: 'loc_stopped_clock',
    },
    {
      id: 'npc_old_anselm',
      name: 'Old Anselm',
      role: 'retired harbour pilot',
      description: 'Eighty if he is a day, pea coat, a rum he makes last. Tells the same story to anyone who sits down.',
      wants: 'Someone to believe what he saw from the pilot boat on the night the clocks stopped.',
      tier: 'minor',
      strengths: ['insight'],
      trained: ['perception'],
      knack: null,
      attitude: 0,
      locationId: 'loc_stopped_clock',
    },
  ],
}

export interface Premade {
  tagline: string
  sheet: CharacterSheet
}

export const PREMADES: Premade[] = [
  {
    tagline: 'Fixes people. Knack: Mend.',
    sheet: {
      name: 'Dani Okafor',
      concept: 'burned-out paramedic',
      description:
        'You have worked night shifts on a Saint Corvin ambulance for eleven years. You can close a wound with your hands now, and you have told nobody.',
      attributes: { grit: 3, insight: 2, wits: 1, reflex: 1, charm: 0, brawn: -1 },
      trained: ['medicine', 'endurance', 'composure', 'empathy', 'driving'],
      knack: 'mend',
      talents: ['field_medic'],
      gear: ['Trauma kit', 'Phone', 'Hospital lanyard', 'Flashlight'],
      hook: 'Tomas Wren was your patient the night the clocks stopped. Last week he called you from a number that no longer exists.',
    },
  },
  {
    tagline: 'Talks his way in and out. No knack.',
    sheet: {
      name: 'Leo Marsh',
      concept: 'small-time con artist',
      description:
        'You sell things you do not own to people who should know better. You have no knack at all, which in this city is starting to feel like a disadvantage.',
      attributes: { charm: 3, reflex: 2, insight: 1, wits: 1, grit: 0, brawn: -1 },
      trained: ['deception', 'persuasion', 'sleight_of_hand', 'streetwise', 'stealth', 'empathy'],
      knack: null,
      talents: ['silver_tongue', 'street_smart', 'steady_hands'],
      gear: ['Burner phone', 'Marked cards', 'Fake press pass', 'Lockpicks'],
      hook: 'You owe the Tallymen four thousand dollars, and Uncle Roth has said a favour could clear it.',
    },
  },
  {
    tagline: 'Sees what others miss. Knack: Static.',
    sheet: {
      name: 'Ines Varga',
      concept: 'ex-cop turned night courier',
      description:
        'You left the force after filing a report about the Seven Minutes that nobody would sign. Now you ride packages across the city at night, and electronics misbehave when you are angry.',
      attributes: { reflex: 3, wits: 2, grit: 1, insight: 1, brawn: 0, charm: -1 },
      trained: ['driving', 'firearms', 'investigation', 'perception', 'tech'],
      knack: 'static',
      talents: ['sharp_eyes'],
      gear: ['Motorbike keys', 'Courier bag', 'Phone', 'Pepper spray', 'Empty badge wallet'],
      hook: 'The message that sent you to the Stopped Clock was signed with your old badge number.',
    },
  },
]

// The town's possible storylines. Each one rides on a kind, the rules it is
// played by: a party you need an invitation to, a gathering, a vote, a crime
// to solve, someone or something to find, money to put in, a quarrel to calm,
// money to raise. Each new game runs a handful at once; when one ends, another
// begins, and any of them can come round again.
//
// Fill-ins: {A} {B} for the two people at the heart of it (couple, candidates,
// rivals), {victim} {culprit} {owner} {missing} {relative} {tenant} {host},
// {when} for the day and slot, {place} for where, {target} for money needed.

import type { Storyline } from '../engine/types'

export interface StoryTemplate {
  id: string
  kind: Storyline['kind']
  title: string
  summary: string
  /** What someone at the heart of it says when they tell the party. */
  inside: string
  /** What anyone else says. */
  outside: string
  /** How it ends well, and badly (for a vote: the first side wins, the second side wins). */
  good: string
  bad: string
  /** Where it comes to a head: a place id, or "home" for the home of the person at its heart. */
  place?: string
  slot?: Storyline['slot']
  /** Days from now until it comes to a head. */
  days?: [number, number]
  /** For a vote: what each side stands for, shown instead of the candidates' names. */
  sides?: [string, string]
  /** For something to find: it is a pet or a thing, not a person. */
  thing?: string
  /** What going along is like, if not the usual for its kind. */
  attend?: string
  /** For money in: the chance it pays off (0 to 1). */
  odds?: number
}

export const STORY_TEMPLATES: StoryTemplate[] = [
  // --- Invitations ------------------------------------------------------------
  {
    id: 'wedding', kind: 'wedding', title: '{A} and {B}\'s wedding', place: 'loc_neon_mile', slot: 'afternoon', days: [8, 12],
    summary: '{A} and {B} are getting married {when}, at the hall on the Neon Mile. Half of Ropewalk is invited.',
    inside: '"I\'m getting married! {when}, at the hall on the Neon Mile. Can you believe it?"',
    outside: '"Haven\'t you heard? {A} and {B} are getting married, {when}. Whole street\'s going. Well, whoever\'s invited."',
    good: '{A} and {B} are married.', bad: 'The wedding of {A} and {B} was called off. Everyone has a theory about why.',
  },
  {
    id: 'birthday', kind: 'wedding', attend: 'Balloons, a cake shaped like a clock, and a sing-song that goes badly wrong in the best way. (+3 health)', title: '{A}\'s fortieth', place: 'loc_stopped_clock', slot: 'evening', days: [4, 7],
    summary: '{A} is throwing a big birthday party at the Stopped Clock {when}, with {B} organising. Friends only.',
    inside: '"It\'s my birthday {when}. Big one. Stopped Clock, the back room. Friends only, though."',
    outside: '"{A}\'s having a birthday party {when}. {B}\'s organising it. Invitation only, apparently."',
    good: '{A}\'s birthday party ran until the bar threw everyone out.', bad: '{A}\'s birthday party was cancelled at the last minute after a row with {B}.',
  },
  {
    id: 'wake', kind: 'wedding', attend: 'Old photographs, older whisky, and stories about a man you never met that make you wish you had.', title: 'The wake for {A}\'s father', place: 'loc_stopped_clock', slot: 'afternoon', days: [3, 5],
    summary: '{A}\'s father died last week. There is a wake {when} at the Stopped Clock. {B} is helping with it.',
    inside: '"My father\'s wake is {when}. You don\'t have to come. But you could."',
    outside: '"{A} lost their father. The wake\'s {when}. Family and friends."',
    good: 'The wake for {A}\'s father was full of old stories and older whisky.', bad: 'The wake for {A}\'s father was a small, quiet affair.',
  },
  // --- Gatherings -------------------------------------------------------------
  {
    id: 'street_party', kind: 'festival', title: 'The Lantern Row street party', place: 'loc_neon_mile', slot: 'evening', days: [3, 6],
    summary: '{host} is throwing a street party on the Neon Mile {when}: food stalls, music, everybody out. A good place to meet people.',
    inside: '"I\'m throwing a street party on the Neon Mile {when}. Come. Bring people."',
    outside: '"There\'s a street party on the Neon Mile {when}. Everyone\'ll be there. You should come."',
    good: 'The Lantern Row street party went on until three in the morning.', bad: 'The Lantern Row street party was rained off.',
  },
  {
    id: 'gallery', kind: 'festival', attend: 'White walls, loud paintings, warm wine. You nod thoughtfully at a canvas that may be upside down, and talk to everyone. (+2 health)', title: '{host}\'s gallery opening', place: 'loc_halden_plaza', slot: 'evening', days: [4, 8],
    summary: '{host} has paintings up in a pop-up gallery on Halden Plaza. The opening is {when}. Free wine, rich people, terrible canapés.',
    inside: '"My paintings are going up on Halden Plaza. Opening {when}. Free wine. Please come, I\'ll know nobody."',
    outside: '"{host} has an exhibition opening {when} on Halden Plaza. Free wine, if you like that sort of thing."',
    good: '{host}\'s opening sold three paintings and a lot of wine.', bad: 'Nobody came to {host}\'s opening.',
  },
  {
    id: 'market_day', kind: 'festival', attend: 'The stairs are solid with stalls and people. You eat three things you can\'t name and haggle over a fourth. (+2 health)', title: 'Market day on the stairs', place: 'loc_stair_market', slot: 'morning', days: [2, 5],
    summary: 'The big monthly market fills the Stair Market {when}. {host} runs it. Everybody in the Narrows turns up.',
    inside: '"Big market day {when}. I run the thing. Come and see the chaos."',
    outside: '"Market day\'s {when} on the stairs. Best place to meet half the Narrows."',
    good: 'Market day on the stairs was packed from dawn.', bad: 'Market day was thin this month.',
  },
  // --- Votes ------------------------------------------------------------------
  {
    id: 'election', kind: 'election', title: 'The Ropewalk council election', place: 'loc_clocktower_square', slot: 'morning', days: [10, 14],
    summary: '{A} is defending the Ropewalk council seat against {B}. The vote is {when}, on Clocktower Square.',
    inside: '"I\'m running for council. The vote\'s {when}. I could use every friend I can get."',
    outside: '"There\'s a council election {when}: {A} against {B}."',
    good: '{A} kept the council seat.', bad: '{B} won the council seat.',
  },
  {
    id: 'strike', kind: 'election', title: 'The strike vote at the port', place: 'loc_gate_nine', slot: 'morning', days: [5, 8],
    sides: ['strike', 'keep working'],
    summary: 'Port workers vote {when} at Gate Nine on whether to strike. {A} wants a strike; {B} says it will cost everyone their jobs.',
    inside: '"The strike vote is {when}. Talk to people. Every vote matters."',
    outside: '"There\'s a strike vote at the port {when}. {A} wants it, {B} doesn\'t. Everybody has an opinion."',
    good: 'The port voted to strike. Gate Nine is closed.', bad: 'The port voted to keep working. {A} is furious.',
  },
  // --- Crimes -----------------------------------------------------------------
  {
    id: 'assault', kind: 'crime', title: 'Who attacked {victim}?', slot: 'evening', days: [6, 6], place: 'loc_clocktower_square',
    summary: '{victim} was beaten and robbed two nights ago on the way home. The police have no suspect. The case goes cold after {when}.',
    inside: '"Somebody jumped me two nights ago. Took everything I had on me. The police wrote it down and that\'s the last I heard."',
    outside: '"You heard about {victim}? Beaten and robbed, two nights ago. People think they know who. Nobody\'s saying."',
    good: 'Solved.', bad: 'The attack on {victim} went unsolved. The police have closed the file.',
  },
  {
    id: 'burglary', kind: 'crime', title: 'The break-in at {victim}\'s', slot: 'evening', days: [5, 7], place: 'loc_clocktower_square',
    summary: 'Someone broke into {victim}\'s place and took the savings tin. No sign of forced entry. The police will drop it after {when}.',
    inside: '"Somebody got into my place and took every penny I\'d saved. They had a key, or they knew the lock."',
    outside: '"{victim} got burgled. Savings, gone. And whoever did it knew the place."',
    good: 'Solved.', bad: 'Nobody was ever charged for the break-in at {victim}\'s.',
  },
  {
    id: 'stolen_van', kind: 'crime', title: 'Who took {victim}\'s van?', slot: 'evening', days: [4, 6], place: 'loc_clocktower_square',
    summary: '{victim}\'s van, and everything in it, vanished from Tallow Street. Without it, no work. The trail goes cold after {when}.',
    inside: '"My van. My whole living. Gone from outside my door, and nobody saw a thing, apparently."',
    outside: '"Somebody nicked {victim}\'s van. In broad daylight, on Tallow Street."',
    good: 'Solved.', bad: '{victim}\'s van was never found.',
  },
  // --- Finding someone or something -------------------------------------------
  {
    id: 'missing', kind: 'missing', title: 'Where is {missing}?', slot: 'evening', days: [5, 5],
    summary: '{missing} hasn\'t been seen for three days. {relative} is frantic. If nobody finds them by {when}, people will stop looking.',
    inside: '"{missing} has been gone three days. No calls, nothing. Please, if you hear anything."',
    outside: '"You heard {missing}\'s gone missing? Three days now. The police won\'t even look."',
    good: 'You found {missing}.', bad: '{missing} turned up on their own, thin and silent, and won\'t say where they were.',
  },
  {
    id: 'lost_dog', kind: 'missing', title: '{relative}\'s lost dog', slot: 'evening', days: [4, 6], thing: 'a scruffy grey dog called Biscuit',
    summary: '{relative}\'s dog, Biscuit, slipped the lead two days ago. There are hand-drawn posters on every lamp post. After {when}, {relative} will give up hope.',
    inside: '"Biscuit. Grey, scruffy, one ear up. Two days gone. Have you seen him? Anyone?"',
    outside: '"{relative}\'s lost their dog. Posters everywhere. Breaks your heart."',
    good: 'You found Biscuit.', bad: 'Biscuit came home on his own, filthy and pleased with himself.',
  },
  // --- Money in ---------------------------------------------------------------
  {
    id: 'venture', kind: 'business', title: '{owner}\'s new venture', place: 'home', slot: 'afternoon', days: [5, 5],
    summary: '{owner} wants to open a second place before the rents go up, and is looking for partners. Money in by {when} gets a share.',
    inside: '"I\'m opening a second place, before the rents go up. I need partners. Money in by {when}, and you get a share."',
    outside: '"{owner}\'s looking for people to put money into a new place. Brave, in this town."',
    good: '{owner}\'s new place opened, and it is busy.', bad: '{owner}\'s new place never opened. The money is gone.',
  },
  {
    id: 'fight_night', kind: 'business', odds: 0.5, title: 'Fight night at Gate Nine', place: 'loc_gate_nine', slot: 'night', days: [3, 6],
    summary: 'There\'s an unlicensed boxing night in a warehouse at Gate Nine {when}. {owner} is taking bets. Win, and you double your money.',
    inside: '"Fight night, {when}, Gate Nine. I\'m taking bets. Double or nothing."',
    outside: '"There\'s a fight night at the port {when}. {owner}\'s running the book. People lose their shirts."',
    good: 'Your fighter won at Gate Nine.', bad: 'Your fighter went down in the second round.',
  },
  {
    id: 'card_game', kind: 'business', odds: 0.45, title: 'The big game at the Stopped Clock', place: 'loc_stopped_clock', slot: 'night', days: [2, 5],
    summary: '{owner} runs a card game in the back room of the Stopped Clock {when}. High stakes. Put your money on the table.',
    inside: '"Back room, {when}. Cards. Bring money you can afford to lose. Or can\'t, I don\'t judge."',
    outside: '"{owner}\'s got a big card game going {when}. Back room of the Clock."',
    good: 'You walked out of the card game with twice what you brought.', bad: 'The card game cleaned you out.',
  },
  // --- Quarrels ---------------------------------------------------------------
  {
    id: 'feud', kind: 'feud', title: '{A} and {B}\'s feud', place: 'loc_stopped_clock', slot: 'night', days: [4, 6],
    summary: '{A} and {B} have hated each other since an argument over money. People say it will come to blows {when}, outside the Stopped Clock, unless somebody calms them both down.',
    inside: '"{B}? If I see that face again I won\'t be responsible."',
    outside: '"{A} and {B} are going to kill each other. Everyone says {when}, outside the Stopped Clock."',
    good: '{A} and {B} shook hands outside the Stopped Clock. Nobody quite believes it.', bad: '{A} and {B} came to blows outside the Stopped Clock. {B} ended up in hospital.',
  },
  {
    id: 'neighbours', kind: 'feud', title: 'The noise war', place: 'loc_stair_market', slot: 'evening', days: [3, 5],
    summary: '{A} and {B} live wall to wall and have been at war over noise for months. It is going to boil over {when}, on the stairs, in front of everyone.',
    inside: '"Every night. Every single night, that racket from {B}\'s place. I\'ve had enough."',
    outside: '"{A} and {B} are at it again over the noise. Somebody\'s going to call the police, or worse."',
    good: '{A} and {B} agreed on quiet hours. The stairs are peaceful, for now.', bad: '{A} and {B} had a screaming match on the stairs. The police were called.',
  },
  // --- Money to raise ---------------------------------------------------------
  {
    id: 'eviction', kind: 'eviction', title: '{tenant}\'s eviction', place: 'home', slot: 'afternoon', days: [6, 6],
    summary: '{tenant} is three months behind on rent, and the new landlord wants them out by {when}. They need ${target} to stay.',
    inside: '"They\'re throwing me out {when}. I need ${target} or I\'m on the street."',
    outside: '"{tenant}\'s getting evicted {when}. New landlord. Same story all over Ropewalk."',
    good: '{tenant} paid the landlord and kept their home.', bad: '{tenant} was evicted. They are sleeping at the Breakwater Motel for now.',
  },
  {
    id: 'hospital_bills', kind: 'eviction', title: 'Money for {tenant}\'s operation', place: 'home', slot: 'afternoon', days: [5, 7],
    summary: '{tenant}\'s mother needs an operation the insurance won\'t cover. Without ${target} by {when}, she goes to the bottom of the list.',
    inside: '"My mother needs an operation. ${target}, by {when}. I\'ve sold everything I can sell."',
    outside: '"{tenant}\'s trying to raise money for their mother\'s operation. People are chipping in what they can."',
    good: '{tenant} raised the money. The operation is booked.', bad: '{tenant} couldn\'t raise the money in time.',
  },
]

export function templatesOf(kind: Storyline['kind']): StoryTemplate[] {
  return STORY_TEMPLATES.filter((template) => template.kind === kind)
}

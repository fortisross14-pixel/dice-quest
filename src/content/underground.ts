// The city after dark: fights for money, cards, street races, runs for the
// Tallymen, break-ins, and night work at doors and gates that can turn into a
// fight. The illegal ones need someone to vouch for you: a criminal who likes
// you, or trained Streetwise. They raise heat; getting caught is worse.

import type { Activity } from './activities'

/** What happens, worked out in play/underground.ts. */
export type Special = 'pit' | 'bout' | 'poker' | 'race' | 'courier' | 'burglary' | 'door' | 'security' | 'debt'

export interface NightActivity extends Activity {
  special: Special
  /** Hours it runs: from, to (past midnight allowed). */
  hours: [number, number]
  /** Weekdays it runs (0 = Monday); all if left out. */
  days?: number[]
  /** Needs someone to vouch for you. */
  vouch?: boolean
  /** Against the law: heat if it goes wrong, sometimes even when it goes right. */
  illegal?: boolean
  /** The prize, the pay or the stake. */
  money: number
}

export const NIGHT_ACTIVITIES: NightActivity[] = [
  {
    id: 'pit_fight', label: 'Fight in the pit', hint: 'An underground bare-knuckle fight in the warehouse. Win and take the purse; lose and they carry you out.',
    at: { types: ['warehouse'] }, cost: 0, minutes: 30, special: 'pit', hours: [22, 3], days: [3, 4, 5], vouch: true, illegal: true, money: 200,
    words: /\b(fight in the pit|pit fight|fight club|underground fight)\b/, done: '',
  },
  {
    id: 'boxing_bout', label: 'Saturday boxing tournament', hint: 'Gloves, a referee and a crowd. $20 to enter, $250 to the winner.',
    at: { types: ['gym'] }, cost: 20, minutes: 30, special: 'bout', hours: [14, 18], days: [5], money: 250,
    words: /\b(boxing (tournament|bout|match)|enter the tournament)\b/, done: '',
  },
  {
    id: 'poker', label: 'Cards in the back room', hint: 'Poker for real money with people who do this for a living. $50 buy-in.',
    at: { types: ['club', 'bar'] }, cost: 50, minutes: 120, special: 'poker', hours: [22, 4], vouch: true, illegal: true, money: 50,
    words: /\b(poker|play cards|card game|back room)\b/, done: '',
  },
  {
    id: 'street_race', label: 'Street race', hint: 'A borrowed car, the port road and a stopwatch. $50 in, the pot to the winner.',
    at: { places: ['loc_gate_nine', 'loc_brine_road'] }, cost: 50, minutes: 45, special: 'race', hours: [23, 4], days: [4, 5], vouch: true, illegal: true, money: 200,
    words: /\b(street race|race (cars|for money)|drag race)\b/, done: '',
  },
  {
    id: 'courier', label: 'Run a package across town', hint: 'A parcel you don\'t open, a door on the other side of the city. $150, cash.',
    at: { types: ['bar', 'pub'] }, cost: 0, minutes: 90, special: 'courier', hours: [21, 2], vouch: true, illegal: true, money: 150,
    words: /\b(run a (package|parcel)|courier|deliver (a|the) package)\b/, done: '',
  },
  {
    id: 'debt', label: 'Collect a debt for the Tallymen', hint: 'Somebody owes. Make them pay, one way or another. $120.',
    at: { places: ['loc_stopped_clock', 'loc_ropewalk_alley'] }, cost: 0, minutes: 60, special: 'debt', hours: [20, 2], vouch: true, illegal: true, money: 120,
    words: /\b(collect (a|the) debt|lean on someone)\b/, done: '',
  },
  {
    id: 'burglary', label: 'Break into a house', hint: 'A dark window on Corvin Park, an owner away. Rich pickings, if nobody wakes.',
    at: { places: ['loc_corvin_park'] }, cost: 0, minutes: 60, special: 'burglary', hours: [1, 5], vouch: true, illegal: true, money: 400,
    words: /\b(break in|burgl|rob (a|the) house)\b/, done: '',
  },
  {
    id: 'door_shift', label: 'Work a shift on the door', hint: 'Four hours on the club door. $80, and trouble now and then.',
    at: { types: ['club'] }, cost: 0, minutes: 240, special: 'door', hours: [21, 1], money: 80,
    words: /\b(work the door|door shift|bouncer)\b/, done: '',
  },
  {
    id: 'security_shift', label: 'Night security shift', hint: 'Six hours walking the yard with a torch. $90, and thieves now and then.',
    at: { types: ['warehouse'] }, cost: 0, minutes: 360, special: 'security', hours: [20, 0], money: 90,
    words: /\b(security shift|night watch|guard the yard)\b/, done: '',
  },
]

/** Names for opponents and the people you meet after dark. */
export const FIGHTER_NAMES = ['Big Lou', 'The Ferryman', 'Mags Reilly', 'Tommy Two-Fists', 'Ox', 'Little Dimitri', 'Saint Agnes', 'Hammer Hale', 'The Quiet Dutchman', 'Red Ivo']

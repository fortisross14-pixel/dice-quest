// What companions say when they react to what the party does.

import type { PartyEvent } from '../engine/party'

export const LIKES: Partial<Record<PartyEvent, string[]>> = {
  violence: ['"About time somebody did that."', '"Now we\'re talking."'],
  theft: ['"Smooth. Didn\'t even see your hands move."', '"Finders keepers."'],
  crime_job: ['"Easy money. Told you this town pays."', '"Nice work. People will hear about that."'],
  honest_job: ['"Good honest work. Feels better than it pays, doesn\'t it?"', '"You did right by them."'],
  lie: ['"Ha. Even I believed you."'],
  threat: ['"Sometimes people need to be told."'],
  kindness: ['"That was decent of you."', '"You didn\'t have to do that. Good."'],
  refused_crime: ['"Smart. That kind of money always costs more than it pays."'],
  ran_away: ['"Live to fight another day. No shame in it."'],
  won_fight: ['"Did you see that? Did you SEE that?"', '"Remind me never to cross you."'],
}

export const DISLIKES: Partial<Record<PartyEvent, string[]>> = {
  violence: ['"Was that really necessary?"', '"Put your hands down. People are watching."'],
  theft: ['"Put it back. I mean it."', '"I didn\'t sign up to rob people."'],
  crime_job: ['"I can\'t be part of this. Not again."', '"You know what that was. Don\'t pretend you don\'t."'],
  honest_job: ['"All that sweat for sixty dollars? You\'re wasting yourself."'],
  lie: ['"You lie that easily to everyone, or just strangers?"'],
  threat: ['"You didn\'t have to scare them like that."'],
  kindness: ['"Charity. Very nice. Doesn\'t pay the rent."'],
  refused_crime: ['"You just walked away from real money."', '"Scared? Thought you had more nerve."'],
  ran_away: ['"We ran. Great. Very brave."'],
  won_fight: ['"Is this who you are now?"'],
}

export const JOIN_LINES = ['"Why not. Things were getting dull around here anyway."', '"All right. But I go home when I say I go home."', '"Count me in. Don\'t make me regret it."']
export const REFUSE_LINES: Record<string, string> = {
  'they don\'t like you enough yet': '"I barely know you. Ask me again when I do."',
  'you have barely talked': '"We\'ve said, what, two words? Buy me a drink first."',
  'they left you once already': '"Not again. I know how that ends."',
  'your party is full': '"You\'ve got enough people trailing after you."',
}
export const LEAVE_LINE = '"I\'m done. Find someone else to drag along."'
export const DISMISS_LINE = '"Fine. You know where to find me."'

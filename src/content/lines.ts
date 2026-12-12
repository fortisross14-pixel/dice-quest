// Story text. The engine decides what happens; these lines say it.
// Fill-ins: {actor} {target} {thing} {place} {item} {damage}.
// Each entry has variants; one is picked per use.

export type Outcome = 'success' | 'failure' | 'critical_success' | 'critical_failure' | 'auto'

type Lines = Partial<Record<Outcome, string[]>>

export const ACTION_LINES: Record<string, Lines> = {
  attack: {
    critical_success: [
      '{actor} catches {target} clean. {target} folds around the blow.',
      'One hit, perfectly placed. {target} goes down hard.',
    ],
    success: [
      '{actor} drives a fist into {target}. It lands.',
      '{target} is a half-second slow, and {actor} makes them pay for it.',
      'A short, ugly exchange, and {actor} comes out ahead.',
    ],
    failure: [
      '{target} sees it coming, slips it, and hits back.',
      '{actor} swings wide. {target} does not.',
    ],
    critical_failure: [
      '{actor} overcommits and ends up eating the counter-punch.',
    ],
  },
  shove: {
    success: ['{actor} shoves {target} back. They stumble and lose their footing.'],
    failure: ['{target} plants their feet. The shove goes nowhere.'],
  },
  grapple: {
    success: ['{actor} gets hold of {target} and keeps it.'],
    failure: ['{target} twists free before the grip closes.'],
  },
  steal: {
    success: ['A brush of the shoulder, an apology, and {item} is in {actor}\'s pocket.'],
    failure: ['{target} feels the hand and turns. "Hey!"'],
    critical_failure: ['{target} grabs {actor}\'s wrist, mid-lift, in front of everyone.'],
  },
  sneak: {
    success: ['{actor} moves through {place} without anyone looking twice.', 'Quiet steps, the right shadows. Nobody notices.'],
    failure: ['A creaking board, a turned head. Someone has noticed {actor}.'],
  },
  hide: {
    success: ['{actor} finds a spot out of sight and stays still.'],
    failure: ['There is nowhere good to hide, and it shows.'],
  },
  search: {
    success: ['{actor} goes over it carefully. {detail}'],
    failure: ['{actor} looks, but nothing stands out. Maybe there is nothing to find.'],
    auto: ['{detail}'],
  },
  take: {
    success: ['{actor} takes the {thing}. Nobody stops them.'],
    failure: ['A hand closes on {actor}\'s arm. "That\'s not yours."'],
    auto: ['{actor} takes the {thing}.'],
  },
  use: {
    success: ['It works.'],
    failure: ['It doesn\'t go the way {actor} wanted.'],
    auto: ['{actor} uses the {thing}. Nothing much happens.'],
  },
  give: {
    auto: ['{actor} hands {item} to {target}.'],
  },
  improvise: {
    critical_success: ['It works better than it had any right to.'],
    success: ['It works.'],
    failure: ['It doesn\'t come off.', 'Close, but no.'],
    critical_failure: ['It goes badly wrong.'],
  },
  wait: {
    auto: ['Time passes. {place} goes on around {actor}.'],
  },
}

/** What people say when spoken to, by how they feel about the party. Used when no AI reply is available. */
export const GREETINGS: Record<number, string[]> = {
  [-2]: ['"Get away from me."', '"We\'re done talking."'],
  [-1]: ['"What do you want?"', '"Make it quick."'],
  0: ['"Yeah?"', '"Can I help you?"'],
  1: ['"Good to see you. What\'s up?"', '"Hey. What can I do for you?"'],
  2: ['"Anything for you. What do you need?"'],
}

export const TONE_RESULTS: Record<string, { success: string[]; failure: string[] }> = {
  persuade: {
    success: ['{target} thinks it over, and comes round.'],
    failure: ['{target} is not convinced.'],
  },
  lie: {
    success: ['{target} buys it.'],
    failure: ['{target} doesn\'t believe a word of it.'],
  },
  threaten: {
    success: ['{target} backs down.'],
    failure: ['{target} squares up instead of backing down.'],
  },
}

export const ATTACK_AFTERMATH = {
  flees: ['{target} has had enough and bolts for the door.'],
  downed: ['{target} hits the floor and stays there.'],
  witnesses: ['The room has gone quiet. People are staring.'],
}

export const NOTHING_TO_SEE = 'Nothing out of the ordinary.'

export const UNKNOWN_ANSWER = '{actor} doesn\'t know. Someone here might.'

/** Picks one variant, the same way every time for the same seed. */
export function pick(lines: readonly string[] | undefined, seed: number): string {
  if (!lines || lines.length === 0) return ''
  return lines[Math.abs(seed) % lines.length]
}

export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')
}

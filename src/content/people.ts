import type { GameState } from '../engine/types'

/** What named people say when spoken to and no AI reply is available. */
export const NPC_LINES: Record<string, { text: string; when?: (state: GameState) => boolean }[]> = {
  npc_mara_voss: [
    { text: '"Drink, or are you just here for the weather?"' },
    { text: '"I hold envelopes, I pour drinks, I don\'t ask. Works for everyone."', when: (state) => !!state.flags.envelope_given },
  ],
  npc_desmond_pike: [
    { text: '"Just having a quiet drink, friend. Free country."' },
    { text: '"Nice envelope. Uncle Roth would love to see what\'s in it. No pressure."', when: (state) => !!state.flags.envelope_given },
  ],
  npc_old_anselm: [
    { text: '"The night the clocks stopped, I was on the pilot boat. The light out on the breakwater went dark and the sea went flat as glass. Seven minutes. Nobody believes me."' },
    { text: '"You felt that one too. They\'re coming closer together now."', when: (state) => !!state.flags.stutter },
  ],
  npc_noor_halabi: [
    { text: '"Flat white? The Bureau lot drink theirs black and never tip. Three years I\'ve been watching that door."' },
  ],
  npc_gideon_pryce: [
    { text: '"Volunteers use the side entrance. Everyone else needs a pass. You don\'t have a pass."' },
  ],
  npc_bao_tran: [
    { text: '"Screen, battery or something you don\'t want to talk about? Burners are under the counter."' },
  ],
  npc_rosalind_achebe: [
    { text: '"Twenty years on this gate. You want to know what goes out to that breakwater at three in the morning? Read my log. Nobody else does."' },
  ],
  npc_felix_okonjo: [
    { text: '"It\'s happening again, you know. The Seventh Minute. Come inside and hear it from June herself."' },
  ],
}

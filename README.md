# Dice Quest

A single-player role-playing game set in a modern city with a supernatural
twist. An AI game master answers anything you try; code keeps the rules, the
dice and the facts honest. Played in the browser on a laptop.

**Play it:** https://fortisross14-pixel.github.io/dice-quest/

- "Try the free demo" plays a short scripted scene with no key and no cost.
- "New game" needs your own Claude API key. It stays in your browser.

## Where the build is

| Step | What it adds | Status |
|---|---|---|
| 0 | Published page, key entry, a reply from the game master | Built |
| 1 | Character creation, one scene with free text, dice, saving, cost meter | Built |
| 2 | 2D maps, click-to-move, city travel | Next |
| 3 | Turn-based combat | Planned |
| 4 | Companions | Planned |
| 5 | Journal depth, factions, heat, level-ups | Planned |
| 6 | Act 1 content and polish | Planned |

Until step 2, the left side of the screen lists the people, things and exits of
the current place instead of drawing a map.

## Documents

- [Requirements](docs/requirements.md): what the game must do, in plain language.
- [Technical design](docs/design.md): how it is built.

## For developers

```
npm install
npm run dev        # local server
npm test           # rules, game-master loop, Claude client, saves
npm run e2e        # browser tests; no API key or spending involved
npm run build
```

Every push to `main` runs the tests and publishes to GitHub Pages.

Layout: `src/engine` (rules, no dependencies on the rest), `src/gm` (game
master: prompt, tools, turn loop, Claude client, scripted demo), `src/content`
(setting and world data), `src/store` (state and saves), `src/ui` (screens).

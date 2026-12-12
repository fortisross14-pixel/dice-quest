# Dice Quest

A single-player role-playing game set in a modern city with a supernatural
twist. Type anything you want to try: a small AI interprets it into a game
action or answers your question in a line, and code runs the rules, the dice,
the fights and the story. Played on a laptop.

**Where it's going:** the game is moving to a Claude artifact on claude.ai, using
your Claude subscription: no API key, no extra cost (step S below, see the
documents). Until that's done, the current version is still at
https://fortisross14-pixel.github.io/dice-quest/ and needs an API key for
"New game"; "Try the free demo" is free.

## Where the build is

| Step | What it adds | Status |
|---|---|---|
| 0 | Published page, key entry, a reply from the game master | Built |
| 1 | Character creation, one scene with free text, dice, saving, cost meter | Built |
| 2 | 2D maps, click-to-move, city travel | Built |
| S | Switch to a Claude artifact: AI interprets, code narrates, no key | Next |
| 3 | Turn-based combat | Planned |
| 4 | Companions | Planned |
| 5 | Journal depth, factions, heat, level-ups | Planned |
| 6 | Act 1 content and polish | Planned |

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

Layout: `src/engine` (rules, maps and movement; no dependencies on the rest), `src/gm` (game
master: prompt, tools, turn loop, Claude client, scripted demo), `src/content`
(setting and world data), `src/store` (state and saves), `src/ui` (screens).

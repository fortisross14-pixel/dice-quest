# Dice Quest

A single-player role-playing game set in a modern city with a supernatural
twist. You arrive as a stranger in a town whose people, secrets and jobs are
written fresh every game. Type anything you want to try: a small AI interprets it into a game
action or answers your question in a line, and code runs the rules, the dice,
the fights and the story. Played on a laptop.

**Play it:** https://claude.ai/artifact/YLZmfB7N7BbUTyUFQcB9LW (a Claude artifact, private
to its owner). Claude reads what you type, on your own Claude plan: no API key, no
extra cost. Saves are kept in your Claude account.

A copy also runs at https://fortisross14-pixel.github.io/dice-quest/ with the AI off:
typed lines are read by keywords and saves stay in that browser.

## Where the build is

| Step | What it adds | Status |
|---|---|---|
| 0 | Published page, a first reply | Built |
| 1 | Character creation, one scene with free text, dice, saving | Built |
| 2 | 2D maps, click-to-move, city travel | Built |
| S | Switch to a Claude artifact: AI interprets, code narrates, no key | Built |
| T | A new town every game: arrive as a stranger, learn names, gossip, gigs and honest work | Built |
| 3 | Turn-based combat | Built |
| 4 | Companions | Built |
| 5 | Journal, factions, heat and police, levels, shops | Built |
| L | Living town: calendar and agenda, real profiles, relationship meters, files on people, storylines, asks as rolls, steady jobs, romance | Built |
| 6 | Art pass (low poly) and polish | Next |

## Documents

- [Requirements](docs/requirements.md): what the game must do, in plain language.
- [Technical design](docs/design.md): how it is built.

## For developers

```
npm install
npm run dev        # local server (AI off: no artifact runtime here)
npm test           # rules, intents, interpreters, turns, saves
npm run e2e        # browser tests, with and without a stand-in for the artifact runtime
npm run build      # dist/ is what gets published
```

Every push to `main` runs the tests and publishes to GitHub Pages. The Claude
artifact is republished from `dist/` by Claude after each change (GitHub Actions
cannot publish artifacts); the artifact declares `sample`, `db`, `user`,
`downloads` and `ui`.

Layout: `src/engine` (rules, maps, intents; no dependencies on the rest),
`src/interp` (Claude and keyword interpreters, the scene digest), `src/play`
(turns, resolving intents, story beats, suggested actions), `src/content`
(setting, world, story lines), `src/platform` (the artifact runtime),
`src/store` (state and saves), `src/ui` (screens).

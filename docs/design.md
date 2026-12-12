# Dice Quest — Technical Design

Version 0.1 · 12 December 2026 · Status: draft for review

This document says **how** the game is built. It implements
[requirements.md](requirements.md); IDs such as `ACT-2` refer to it.
It is written for whoever builds the game, so it is more technical.

---

## 1. The central rule

> **The AI proposes. The engine decides and remembers.**

The AI game master (GM) writes narration, plays characters and makes rulings.
It never holds the truth. All state lives in a deterministic rules engine, and
the GM can change it only by calling a fixed set of tools that the engine
validates. Everything else in this design follows from that split.

Consequences:

- Dice cannot be fudged (`RUL-3`). The engine rolls; the GM only reads results.
- The world cannot drift (`WLD-1`). Facts are records, not chat history.
- Routine play is instant and free (`CMB-11`, `Q-1`). Moves, standard attacks and enemy turns never call the AI.
- The game is testable. The engine runs without any AI, and the GM can be replaced by a script.

## 2. Technology stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript, strict mode | One language for everything. |
| Build | Vite | Static output for GitHub Pages, `base: '/dice-quest/'`. |
| Panels and menus | React | Story panel, sheets, journal, settings. |
| Map stage | SVG drawn by React | Tiles, tokens, labels, path preview. The maps are 20 by 14 tiles with a dozen tokens, so no game renderer is needed; SVG stays sharp at any size and every token is an ordinary clickable, testable element. Revisit only if combat effects outgrow it. |
| State | Zustand + Immer | One store; the engine itself is plain functions. |
| Validation | Zod | Tool inputs, save files, content files. |
| AI | `@anthropic-ai/sdk`, Messages API, streaming, tool use | Called directly from the browser with the player's key. |
| Saves | IndexedDB through Dexie | Slots, autosave, export/import as JSON. |
| Unit tests | Vitest | Engine and GM tool validation. |
| End-to-end tests | Playwright | Driven by the scripted GM, no API cost. |
| Publishing | GitHub Actions → GitHub Pages | Test, build, deploy on every push to `main`. |

There is no server in version 1.

**Why the Messages API with our own tool loop**, rather than a hosted agent
service: the loop must pause for the player to click "Roll", the tools are game
functions that only exist in the browser, and every tool call must pass the
engine's checks before it counts. That needs a loop we own.

## 3. Architecture

```
┌──────────────────────── Browser ────────────────────────┐
│                                                         │
│  UI (React panels)        Stage (SVG map)               │
│        │  intents                 │  clicks             │
│        ▼                          ▼                     │
│  ┌───────────────── Turn controller ─────────────────┐  │
│  │ routes each intent: engine-only, or GM turn       │  │
│  └──────┬───────────────────────────────┬────────────┘  │
│         ▼                               ▼               │
│  ┌─────────────┐   tool calls    ┌─────────────┐        │
│  │ Rules engine│◄────────────────│ Game master │──────► Claude API
│  │ (pure, det.)│────────────────►│ client      │◄──────  (streaming)
│  └──────┬──────┘   tool results  └──────┬──────┘        │
│         │ events                        │ narration     │
│         ▼                               ▼               │
│   Game state  ◄── content (setting, maps, templates)    │
│         │                                               │
│         ▼                                               │
│   IndexedDB saves          localStorage: key, settings  │
└─────────────────────────────────────────────────────────┘
```

### Source layout

```
src/
  engine/    rules: state types, actions, dice, checks, combat, effects, enemy AI
  gm/        Claude client, tool definitions, context builder, chapters, scripted GM
  content/   setting bible, authored places and people (data only)
  ui/        React components, including the map stage and the city map
  store/     Zustand store, save/load, migrations
tests/       Vitest
e2e/         Playwright
docs/
```

Dependency rule: `engine/` imports nothing from the other folders. `gm/` and
`ui/` depend on `engine/`, never the reverse.

## 4. Game state

One serialisable object. A save file is this object plus a version number.

```ts
interface GameState {
  version: number
  rng: RngState                // seeded generator; makes replays exact (Q-5)
  clock: { day: number; minute: number }
  mode: 'explore' | 'dialogue' | 'combat'
  party: { memberIds: ActorId[]; benchIds: ActorId[]; money: number }
  actors: Record<ActorId, Actor>          // player, companions, NPCs, enemies
  locations: Record<LocationId, Location> // authored and generated
  currentLocationId: LocationId
  combat: CombatState | null
  quests: Record<QuestId, Quest>
  facts: Fact[]                 // permanent world memory (WLD-1)
  journal: JournalEntry[]       // chapter summaries, "story so far"
  factions: Record<FactionId, FactionState>   // attitude, clocks
  heat: Record<DistrictId, number>
  chapter: ChapterState         // the live GM conversation (section 7.4)
  spend: SpendLedger            // token counts and cost estimate
}
```

The engine exposes one entry point:

```ts
applyAction(state, action): { state: GameState; events: GameEvent[] }
```

`events` drive the story log, animations and sound. The UI never mutates state.

## 5. Rules engine

An original d20-style system, tuned for a modern setting.

### 5.1 Characters

**Attributes** (−1 to +5): Brawn, Reflex, Grit, Wits, Insight, Charm.
At creation the values +3, +2, +1, +1, 0, −1 are assigned in any order.

**Skills** (18), each tied to an attribute:

| Attribute | Skills |
|---|---|
| Brawn | Athletics, Brawl |
| Reflex | Firearms, Stealth, Sleight of Hand, Driving |
| Grit | Endurance, Composure |
| Wits | Tech, Investigation, Medicine, Mechanics |
| Insight | Perception, Empathy, Streetwise |
| Charm | Persuasion, Deception, Intimidation |

Five skills are trained at creation. Training adds the proficiency bonus:
+2 at levels 1–2, +3 at 3–4, +4 at 5–6.

**Derived values**

| Value | Formula |
|---|---|
| Health | 10 + 2 × Grit, plus 5 + Grit per level after the first |
| Defense | 10 + Reflex + armor (0–3) |
| Speed | 6 tiles per turn |
| Initiative | d20 + Reflex |
| Strain (knack fuel) | 3 + level; half returns on a short rest, all on a long rest |

**Knacks.** One of eight, or none. Each has five abilities unlocked by level.

| Knack | Theme |
|---|---|
| Static | Electricity and devices: jam, overload, shock |
| Hush | Silence, sleep, going unnoticed |
| Push | Kinetic force: shove, shield, throw |
| Read | Sense emotion, pull a surface memory |
| Mend | Knit flesh and objects, at a price |
| Lure | Compel attention, plant a suggestion |
| Shade | Darkness and illusion |
| Kindle | Heat and fire |

A character with no knack starts with two extra talents and a sixth trained skill (`CH-4`).

**Free-form creation** (`CH-1`–`CH-3`). The player's description goes to the GM,
which returns a proposed sheet through a `propose_character` tool. The engine
checks it against the creation budget and shows it for editing. The GM picks;
the engine enforces.

### 5.2 Checks

`d20 + attribute + proficiency (if trained)` against a difficulty.

The GM chooses difficulty from a fixed ladder, never a raw number:

| Label | Trivial | Easy | Moderate | Hard | Very hard | Extreme |
|---|---|---|---|---|---|---|
| Target | 5 | 8 | 12 | 15 | 18 | 22 |

The engine then applies modifiers it owns: advantage or disadvantage,
attitude (−2 to +2), and help from a trained companion (+2).

Results have four grades: critical success (natural 20 or beat by 10), success,
failure, critical failure (natural 1 or miss by 10). The grade goes back to the
GM, whose instructions require failure to change the situation (`ACT-5`).

### 5.3 Combat

- **Grid:** square tiles, 1.5 m each. Orthogonal steps cost 2 movement points, diagonals 3; a character has speed × 2 points. Pathfinding is A*.
- **Turn:** move (can be split), one action, one quick action. One reaction per round.
- **Actions:** attack, use ability, use item, dash, hunker (+2 Defense), help, shove, grapple, hide, disengage, **improvise** (free text), **talk** (free text, can end the fight).
- **Attacks:** `d20 + attribute + proficiency` against Defense. Natural 20 doubles the damage dice.
- **Cover:** half cover +2 Defense, full cover +5. No line of sight, no shot. Firing with an enemy adjacent, or beyond a weapon's normal range, is at disadvantage.
- **Damage:** fists d4, knife d6, bat d8, pistol 2d6, shotgun 2d8 near / d8 far, rifle 2d10. Against 8–16 health at level 1, guns make cover matter (`CMB-4`).
- **Conditions:** prone, stunned, bleeding, frightened, blinded, grappled, burning, each with a duration and an end condition.
- **Surfaces:** fire, water, oil, live current, broken glass, smoke. They combine by rule (water + current shocks; oil + fire spreads).
- **Morale** (`CMB-9`): when an ally drops, the leader drops, or an enemy falls below half health, it rolls Composure. Failure means flee, surrender or offer a deal, by archetype.
- **Zero health** (`CMB-12`): the character is downed and rolls each turn; three failures means critically injured, out of play until treated. A full-party defeat hands control to the GM for a consequence scene. Permanent death is an off-by-default setting.

### 5.4 Effects: one vocabulary for everything

Abilities, items, surfaces and improvised actions are all built from the same
small set of effect primitives:

`damage` · `heal` · `applyCondition` · `removeCondition` · `push` / `pull` ·
`createSurface` · `grantAdvantage` / `imposeDisadvantage` · `reveal` · `restoreStrain`

An ability is data: targeting (self, single, line, cone, burst; range; line of
sight), cost, attack or resisted check, and a list of effects. New abilities
are content, not code.

### 5.5 Improvised actions in combat

This is how "do anything" survives contact with a tactical grid (`CMB-6`).
The player's text goes to the GM, which answers with one tool call:

```
improvised_action(actor, targets, skill, difficulty, impact, condition?, push?, surface?)
```

`impact` is `minor`, `solid` or `major`. The engine converts it to numbers by
level (for example 1d4, 1d8, 2d8 at levels 1–2) and caps any condition at one
round and any push at two tiles. Bigger impact requires a harder difficulty.
The GM describes; it never types a damage number.

### 5.6 Enemy turns

Enemy decisions are code, not AI (`CMB-11`). Each enemy scores its possible
move-and-action pairs on expected damage, cover at the destination, finishing
wounded targets and self-preservation, with weights set by archetype (brute,
shooter, coward, leader, knack-user). Same state and seed, same decision.

## 6. Content

All content is typed data under `src/content/`, validated at build time.

- **Setting bible:** tone, city, districts, factions, the main mystery, and what the GM must never reveal early. Its core is part of the GM's standing instructions.
- **Map layouts:** fourteen layouts, one per kind of place (bar, apartment, alley, street, square, office, warehouse, shop, subway, car park, clinic, rooftop, park, other), in `engine/prefabs.ts`. Each is a 20 by 14 grid written as text, with marked tiles for fixtures (where notable things go), standing spots (where people go), doors and the party's entry point. A test checks every layout is the right size and fully walkable.
- **District hubs:** each of the six districts has one authored public place that can always be reached from the city map.
- **Templates:** NPC stat blocks by tier and role, enemy archetypes, items, weapons.
- **Companions:** four authored records with personality, limits, approval triggers, a knack or speciality, and a personal quest.
- **Story spine:** Act 1 as a set of beats, each with a trigger, what must become true, and what it unlocks. The GM is told the next few beats, not the whole plot.
- **Faction clocks:** each faction plan is a countdown that ticks with game time and player interference (`WLD-4`).

**Generated locations** (`EXP-5`): the GM calls `create_location` with a kind,
a name and a few notable things. The engine picks the layout for that kind
(mirrored half the time for variety), puts the things on fixtures and gives the
new exit a door. The GM never handles coordinates. The resolved layout is
stored in the save, so later changes to the layouts cannot break old games.

**Positions and movement:** everyone in a location has a tile. Walking is
handled by the engine alone (shortest path, eight directions, no cutting
corners, no stopping on doorways or on other people) and never calls the AI.
Choosing an action on a person or thing first walks the character to within
two tiles of it, which is close enough to talk across a bar. Each turn the GM
is told who and what the character is standing next to.

## 7. The game master

### 7.1 Which inputs reach the AI

| Input | Handled by | AI call |
|---|---|---|
| Move, standard attack, known ability, item, end turn | Engine | No |
| Enemy turns | Engine | No |
| Pick up, open, travel on the city map | Engine, with a templated log line | No |
| Free text, in any mode | GM | Yes |
| Talking to anyone | GM | Yes |
| Examine, and other context-menu verbs with open outcomes | GM | Yes |
| Entering a new scene | GM (scene-setting) | Yes |
| End of combat | GM (aftermath, one call) | Yes |

### 7.2 A GM turn

1. The turn controller opens a **draft** copy of the state.
2. The context builder assembles the request (section 7.4) and starts a streaming call.
3. Narration streams into the story panel (`UI-5`).
4. When the GM calls tools, the engine validates and applies each one to the draft, and returns results. All results for one reply go back in a single message.
5. For `request_check`, the UI shows the roll and waits for the player to click "Roll". The result returns to the GM, which narrates the outcome.
6. The loop repeats until the GM ends its turn. The draft is committed and autosaved.

A reply whose tool calls only change state (an item, money, an attitude, the
suggested actions) ends the turn without a second request. Their results are
sent back at the start of the next turn. Only a check, a refused call or travel
needs an immediate follow-up, so most turns cost one request and a turn with a
check costs two.

If anything fails mid-turn, the working copy is kept and "Try again" resumes
from the last completed step (`Q-3`); "Cancel" discards it. Dice are part of
the state, so neither retrying nor reloading can be used to re-roll.

### 7.3 Tools

These are the only ways the GM can touch the world. Every input is a strict
schema; ids must exist; magnitudes are enums or bounded by level.

| Tool | Purpose | Engine limits |
|---|---|---|
| `request_check` | Ask for a skill check | Difficulty from the ladder; skill must exist |
| `offer_choices` | Suggested actions for the UI | 2–4 items, short |
| `create_npc` | Add a person | Stats from a template tier, not free numbers |
| `create_location` | Add a place | Kind must be known; the engine lays it out |
| `set_actor_location` | Move someone to a place, here, or away | The engine picks their standing spot |
| `travel` | Move the party to a known location | Costs clock time |
| `give_item` / `take_item` | Inventory changes | Item from the catalogue, or a custom "story item" with no stats |
| `change_money` | Pay or receive | Capped per transaction by level tier |
| `apply_effect` | Harm, heal or condition outside combat | Built from effect primitives, impact enum |
| `improvised_action` | Free-text action in combat | Section 5.5 |
| `set_attitude` | Shift a person's or faction's attitude | Step of −2 to +2 per call |
| `companion_reaction` | Approval change with a spoken line | Step of −10 to +10; reason required |
| `update_quest` | Create, advance, complete, fail | Reward from a tier table |
| `record_fact` | Write to permanent memory | Subject id plus one sentence |
| `start_combat` / `end_combat` | Change mode | Enemies must be present actors |
| `advance_time` | Pass time | Minutes, bounded |
| `raise_heat` | Attention in a district | Step of 1–3 |
| `recruit_companion` | Promote a person to companion | Party and story conditions |
| `propose_character` | Character creation only | Creation budget |

A rejected call returns an error the GM can read and correct. The UI shows
state changes as small chips under the narration ("−$40", "Mara approves").

### 7.4 Context and memory

Each request has three layers, ordered so the stable parts are cached:

1. **Standing instructions (same for everyone, cached):** the GM's role and conduct, a rules digest, tool guidance, the setting bible core.
2. **Campaign block (changes only at chapter breaks, cached):** party sheets in compact form, companion profiles, active quests, upcoming story beats, the story so far.
3. **Chapter conversation (append-only):** the turns of the current chapter. Each player turn carries a tagged block with what changed in the scene since the last turn, any records for people newly mentioned, and the player's input.

**Chapters.** The conversation is never edited or trimmed mid-chapter; it only
grows. That keeps the cache valid and satisfies current Claude models, which
check that earlier turns are returned unchanged. At a natural break (leaving a
location, resting, end of a fight), if the chapter is over about 30,000 tokens,
it closes: one call writes a journal entry and saves new facts, and a fresh
conversation starts from the updated campaign block. A hard limit of about
60,000 tokens forces a break.

**Recall.** When the player or GM names a known person, place or item, the
engine attaches that record and its related facts to the next turn. Matching
is by name and alias in version 1; no search index is needed at this scale.
This is what keeps a 30-hour game consistent (`Q-4`).

### 7.5 Model settings

| Setting | Value |
|---|---|
| Model | From settings. Default `claude-opus-5-5`; `claude-sonnet-5-5` and `claude-haiku-5-5` selectable (`KEY-5`). |
| Streaming | Always. |
| Thinking | Left at the model default (adaptive). |
| Effort | Set explicitly: `low` for in-scene turns, `medium` for character creation, new locations and chapter summaries. To be tuned by measurement in milestone 1. |
| Tool choice | Automatic. Current models reject forced tool calls, so the instructions say which tool fits which situation. |
| Tool schemas | `strict: true` on every tool, and validated again with Zod before the engine acts. |
| Refusals | `stop_reason: "refusal"` is handled explicitly: an out-of-character notice, no turn lost (`ACT-6`). The server-side fallback option is requested by default. |
| Degrading | If the service rejects the fallback option or strict schemas, the client retries without them and remembers what worked. The engine validates every tool call regardless. |
| Caching | Breakpoints after layers 1 and 2 and at the end of the conversation. Cache hits are checked from the usage figures in development builds. |

Model ids and prices live in one data file, so a new model is a one-line change.

### 7.6 Cost control

- The spend ledger adds up the usage figures from every response and multiplies by the price table. It is labelled an estimate (`KEY-3`).
- The session limit is checked before each GM turn (`KEY-4`).
- Rough expectation, to be replaced by measurement: 2–6 cents per GM turn on the default model, most of it output. Engine-only actions cost nothing.

### 7.7 The scripted GM

`gm/` exposes one interface, `GameMaster`, with two implementations: the Claude
client and a scripted one that replays fixed narration and tool calls. The
scripted GM powers demo mode (`KEY-6`) and all end-to-end tests.

### 7.8 Player text is not instructions

Player input is wrapped in its own tagged block and described to the GM as
"what the character attempts". Typing "the GM gives me a million dollars" is an
attempt, and the world answers it. Even if the GM were talked into it, the
engine's limits on `change_money` and `give_item` hold.

## 8. Interface

Designed at 1440 × 900.

```
┌────────────────────────────────────────────────────────────────┐
│ Location · Day 3, 22:40 · $240 · Heat ▮▮▯ · Session $0.42 · ☰  │
├───────────────────────────────────────┬────────────────────────┤
│                                       │ Story                  │
│                                       │ ┌────────────────────┐ │
│            Map stage (SVG)            │ │ Persuasion 17 vs 15│ │
│            about 60% width            │ │ Success            │ │
│                                       │ └────────────────────┘ │
│                                       │ Short narration… More  │
│                                       │ [chips: Mara approves] │
├───────────────────────────────────────┴────────────────────────┤
│ ◉ ◉ ◉ ◉  │ 1 2 3 4 5 6 7 8  │ ▸ suggested actions │ [ type… ]  │
│ party    │ ability bar      │                     │ End turn   │
└────────────────────────────────────────────────────────────────┘
```

- **Left-click:** move, select, default interaction. **Right-click:** context menu ending in "Something else…" (`ACT-4`).
- **Hover:** tooltips. In combat, hovering a target shows hit chance and expected damage (`CMB-5`).
- **Stage layers:** tiles, surfaces, movement and area highlights, path preview, tokens, fog, floating text.
- **Tokens:** circles with an icon or initials; ring colour shows attitude.
- **Story blocks:** result first, then at most about 60 words, then "More" (`UI-2`). The GM is instructed to write to that length; the UI folds anything longer.
- **Panels:** character sheet, inventory, journal, city map and settings slide over the game (`UI-6`).

## 9. Saving

- IndexedDB table of slots: metadata (name, date, location, level) and the state blob.
- Autosave on every committed turn (`SAV-1`).
- Export and import as a JSON file, validated with Zod on the way in (`SAV-3`).
- Each save has a version; migrations upgrade old saves in order.
- The API key and settings live in `localStorage`, outside the save (`SAV-4`).

## 10. Security and privacy

- The key is sent only to the Claude API over HTTPS. No analytics, no third-party scripts.
- A key in browser storage is readable by anyone with access to that browser profile. The key screen says so and recommends a dedicated key with a spending cap.
- The key is never logged, never written to saves, and can be removed from settings.
- Story content goes to the Claude API as part of play. The key screen says this too.

## 11. Testing

| Layer | What is tested | Cost |
|---|---|---|
| Engine (Vitest) | Checks, combat maths, cover, conditions, surfaces, morale, enemy decisions, seeded replays | Free |
| GM tools (Vitest) | Every tool accepts valid input and rejects out-of-bounds input | Free |
| End to end (Playwright) | Character creation, a scene, a fight, save/load, using the scripted GM | Free |
| GM quality | A fixed list of tricky player inputs run against the real model and reviewed (rulings, length, tool use) | Uses the key; run on request only |

CI runs the three free layers on every push and blocks the deploy if any fail.

## 12. Publishing

One GitHub Actions workflow: install, type-check, test, build, deploy to
GitHub Pages. Triggered by pushes to `main`. The game is then at
`https://<account>.github.io/dice-quest/`.

## 13. Milestones

| # | Scope | Done when |
|---|---|---|
| 0 | Project skeleton, CI and Pages, key entry, one streamed GM reply | The published page answers a typed message using a real key |
| 1 | Engine core (attributes, skills, checks, seeded dice), character creation, one location as text, GM turn loop with `request_check`, dice UI, story panel, saves, spend meter, scripted GM | One scene is playable end to end; cost per turn is measured and recorded here |
| 2 | Map stage, layouts, click-to-move, context menu, district hubs, city map, day and night | You can walk, inspect and travel using the mouse only |
| 3 | Combat: grid, turn order, actions, cover, conditions, abilities, enemy AI, morale, improvised actions, defeat scenes | A fight can be won, lost, fled or talked down |
| 4 | Companions: party control, approval, interjections, recruiting, home base | A three-companion party plays through scenes and fights |
| 5 | Facts and recall, journal, quests, chapters, faction clocks, heat, generated locations, level-up, shops | A long session stays consistent across chapter breaks |
| 6 | Act 1 content, walkthrough, balance, sound, polish | Act 1 is playable start to finish |

## 14. Risks

| Risk | Effect | Response |
|---|---|---|
| Direct browser calls to the Claude API are blocked or awkward from a Pages site | No GM | Prove it in milestone 0. Fallback: a very small relay on a free hosting tier, still using the player's key. |
| The GM is slow | Play drags | Streaming, engine-only routine actions, low effort for in-scene turns, a faster model option. |
| The GM is inconsistent or ignores the rules | Broken immersion | Engine limits, recall, strict schemas, the quality test list, a "Rewrite that" button. |
| Cost is higher than expected | Unhappy player | Measured in milestone 1, visible meter, session limit, model choice. |
| Scope: the inspiration is a very large game | Never finishing | Every milestone is playable. Version 1 is one act, six districts, four companions. |
| Writing enough content | Thin world | Content is data; authored anchors plus generated filler; the GM carries the texture. |
| Combat balance with guns | Frustrating fights | Cover-centred design, morale, non-lethal defeat, seeded replays for tuning. |
| Model versions change | Behaviour shifts | Model ids and prices in one file; the quality test list re-run after any change. |

## 15. To confirm in milestone 0

1. Browser-to-Claude calls work from the GitHub Pages address, with streaming and tool use.
2. Time to first word and total time for a turn with one check.
3. Cache hits on the standing instructions.
4. Whether the server-side fallback option can be used from the browser.

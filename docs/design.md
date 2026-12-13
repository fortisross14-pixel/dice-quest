# Dice Quest — Technical Design

Version 0.2 · 12 December 2026 · Status: draft for review

This document says **how** the game is built. It implements
[requirements.md](requirements.md); IDs such as `ACT-2` refer to it.
It is written for whoever builds the game, so it is more technical.

Changed in 0.2: the game is published as a Claude artifact and asks Claude
through the artifact's `sample` capability, on the player's subscription. The
AI is reduced from game master to **interpreter**: it turns typed text into
structured intents and writes short answers. Narration is templated. There is
no API key, no cost ledger and no long-running AI conversation.

---

## 1. The central rule

> **The AI interprets. The engine decides, narrates and remembers.**

The AI reads one line of player text plus a short scene digest, and returns a
small JSON intent: an action the rules know, a question with a short answer,
something said to a person, or "unclear" with options. It never holds the
truth and never changes state. The rules engine validates the intent, rolls
dice, applies effects and picks the story text from authored templates.

Consequences:

- Dice cannot be fudged (`RUL-3`). The engine rolls; the AI only suggests a skill and a difficulty.
- The world cannot drift (`WLD-1`). Facts are records, not chat history.
- Routine play is instant and uses no AI (`CMB-11`, `Q-1`, `AI-2`).
- AI requests are small and stateless, so a long evening uses little of the player's allowance (`AI-3`, `Q-7`).
- The game works without AI (`AI-5`): a keyword interpreter produces the same intents.
- The game is testable. The engine runs without any AI, and the interpreter can be replaced by a script.

## 2. Technology stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript, strict mode | One language for everything. |
| Build | Vite | Static output with `base: './'`, so every file loads by relative path inside the artifact. Everything is bundled; the artifact's security policy blocks other hosts. |
| Panels and menus | React | Story panel, sheets, journal, settings. |
| Map stage | three.js (3D) under an SVG layer drawn by React | The place is drawn in low-poly 3D (section 8a). The SVG layer on top holds every clickable thing (tiles, people, things, doors), labels and the path preview, so clicks and tests work the same in both views. With no WebGL, or with "Flat map" chosen in Settings, the SVG draws the whole map as before. |
| 3D models | Blender (bpy), run as a script | `scripts/models/build_people.py` builds the body-part library `src/assets/people.json`; the method follows the owner's game The Pale Lamps. |
| State | Zustand + Immer | One store; the engine itself is plain functions. |
| Validation | Zod | Intents, save files, content files. |
| AI | Artifact capability `sample` | `claude.use("sample")`; `sample.json` for structured intents; `modelTier: "quick"` by default. |
| Saves | Artifact capabilities `db` + `user` | Private per-person documents under `data/users/<id>/`. |
| Export | Artifact capability `downloads`; file input for import | `SAV-4`. |
| Full-screen game UI | Artifact capability `ui: { claims: "all" }` | Hides the platform's Share/Comment row. |
| Unit tests | Vitest | Engine, intent validation, keyword interpreter. |
| End-to-end tests | Playwright | Against the built page with the scripted interpreter and an in-memory save store. |
| Publishing | GitHub Actions for tests and build; Claude publishes `dist/` to the artifact | Section 12. |

There is no server and no API key.

Every capability is optional at runtime: `claude.use(name)` can resolve to
`null`. The game starts without waiting for any of them and lights features up
when they resolve (`AI-5`).

## 3. Architecture

```
┌──────────────────── Artifact page (claude.ai) ────────────────────┐
│                                                                   │
│  UI (React panels)          Stage (SVG map)                       │
│        │ typed text / clicks        │ clicks                      │
│        ▼                            ▼                             │
│  ┌──────────────────── Turn controller ───────────────────────┐   │
│  │ clicks → engine actions;  text → interpreter → intent      │   │
│  └──────┬─────────────────────────────────┬───────────────────┘   │
│         │                                 ▼                       │
│         │                    ┌──────────────────────┐             │
│         │                    │ Interpreter          │             │
│         │                    │  Claude (sample) ────┼──► Claude   │
│         │                    │  Keyword (offline)   │  (quick tier)│
│         │                    │  Scripted (tests)    │             │
│         │                    └──────────┬───────────┘             │
│         ▼          validated intent     │                         │
│  ┌──────────────┐◄──────────────────────┘                         │
│  │ Rules engine │──► events ──► Story text (templates) ──► UI     │
│  │ (pure, det.) │                                                 │
│  └──────┬───────┘                                                 │
│         ▼                                                         │
│   Game state ◄── content (setting, maps, templates, story text)   │
│         │                                                         │
│         ▼                                                         │
│   Save store: db (data/users/<id>/…)   localStorage: settings     │
└───────────────────────────────────────────────────────────────────┘
```

### Source layout

```
src/
  engine/    rules: state types, actions, dice, checks, combat, effects, enemy AI
  interp/    intent schema, scene digest builder, Claude / keyword / scripted interpreters
  narrate/   template selection and fill-in for story text
  content/   setting bible, authored places and people, story text (data only)
  ui/        React components, including the map stage and the city map
  store/     Zustand store, save store (db and in-memory), migrations
  platform/  wrappers for the artifact capabilities (sample, db, user, downloads)
tests/       Vitest
e2e/         Playwright
docs/
```

Dependency rule: `engine/` imports nothing from the other folders. `interp/`,
`narrate/` and `ui/` depend on `engine/`, never the reverse. Only `platform/`
touches `claude.use`.

## 4. Game state

One serialisable object. A save file is this object plus a version number.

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
  log: LogEntry[]               // recent story lines, also feeds the interpreter
  aiUsage: { requests: number } // this session (AI-6)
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

**Free-form creation** (`CH-1`–`CH-3`). The player's description goes to the
interpreter, which returns a proposed sheet as JSON (section 7.3). The engine
checks it against the creation budget and shows it for editing. The AI picks;
the engine enforces.

### 5.2 Checks

`d20 + attribute + proficiency (if trained)` against a difficulty.

The interpreter suggests a difficulty from a fixed ladder, never a raw number. Authored
objects and people can fix it instead, and then the suggestion is ignored:

| Label | Trivial | Easy | Moderate | Hard | Very hard | Extreme |
|---|---|---|---|---|---|---|
| Target | 5 | 8 | 12 | 15 | 18 | 22 |

The engine then applies modifiers it owns: advantage or disadvantage,
attitude (−2 to +2), and help from a trained companion (+2).

Results have four grades: critical success (natural 20 or beat by 10), success,
failure, critical failure (natural 1 or miss by 10). Each grade picks an outcome from
the action's outcome table (section 7.6). Failure outcomes always change the
situation: noise, a lost item, a worse position, a person's attitude (`ACT-5`).

### 5.3 Combat

As built (`engine/combat.ts`, `play/combat.ts`): attacking someone, or a dangerous job going wrong, opens a fight. Initiative is d20 + Reflex, with whoever started it acting first. On their turn a party member moves up to 6 tiles (click a blue tile) and takes one action: attack (melee needs the next tile; guns need range and line of sight), take cover (+2 Defense until their next turn), run (from next to a door; Athletics if an enemy is adjacent), talk an enemy down (Persuasion or Intimidation, hard), or anything typed (it uses the action). Weapons: fists d4, knife d6, bat d8, pistol 2d6 range 8, shotgun 2d8 range 4; the party's weapon comes from what they carry. Defense is 10 + Reflex, +2 cover against shots past furniture. Enemies move towards the nearest party member and attack, rolling openly in the story. An enemy below half health tests its nerve once and may run or give up. If the party goes down, they wake at home the next morning, hurt and robbed of half their money. People put down get back up the next day.

The rest of this section is the original plan:

- **Grid:** square tiles, 1.5 m each. Orthogonal steps cost 2 movement points, diagonals 3; a character has speed × 2 points. Pathfinding is A*.
- **Turn:** move (can be split), one action, one quick action. One reaction per round.
- **Actions:** attack, use ability, use item, dash, hunker (+2 Defense), help, shove, grapple, hide, disengage, **improvise** (free text), **talk** (free text, can end the fight).
- **Attacks:** `d20 + attribute + proficiency` against Defense. Natural 20 doubles the damage dice.
- **Cover:** half cover +2 Defense, full cover +5. No line of sight, no shot. Firing with an enemy adjacent, or beyond a weapon's normal range, is at disadvantage.
- **Damage:** fists d4, knife d6, bat d8, pistol 2d6, shotgun 2d8 near / d8 far, rifle 2d10. Against 8–16 health at level 1, guns make cover matter (`CMB-4`).
- **Conditions:** prone, stunned, bleeding, frightened, blinded, grappled, burning, each with a duration and an end condition.
- **Surfaces:** fire, water, oil, live current, broken glass, smoke. They combine by rule (water + current shocks; oil + fire spreads).
- **Morale** (`CMB-9`): when an ally drops, the leader drops, or an enemy falls below half health, it rolls Composure. Failure means flee, surrender or offer a deal, by archetype.
- **Zero health** (`CMB-12`): the character is downed and rolls each turn; three failures means critically injured, out of play until treated. A full-party defeat plays an authored consequence scene chosen by where and to whom you lost. Permanent death is an off-by-default setting.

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
When the player's text does not match a standard action, the interpreter
returns an improvised intent:

```
{ kind: "improvise", actor, targets, skill, difficulty, impact, condition?, push?, surface?, flavour }
```

`impact` is `minor`, `solid` or `major`. The engine converts it to numbers by
level (for example 1d4, 1d8, 2d8 at levels 1–2) and caps any condition at one
round and any push at two tiles. Bigger impact requires a harder difficulty.
The AI never types a damage number; its `flavour` (at most 20 words) is the only text it adds.

### 5.6 Enemy turns

Enemy decisions are code, not AI (`CMB-11`). Each enemy scores its possible
move-and-action pairs on expected damage, cover at the destination, finishing
wounded targets and self-preservation, with weights set by archetype (brute,
shooter, coward, leader, knack-user). Same state and seed, same decision.

## 6. Content

All content is typed data under `src/content/`, validated at build time.

- **Setting bible:** tone, city, districts, factions, the main mystery, and what must never be revealed early. A short digest goes into the interpreter's instructions, so answers fit the city.
- **Map layouts:** fourteen layouts, one per kind of place (bar, apartment, alley, street, square, office, warehouse, shop, subway, car park, clinic, rooftop, park, other), in `engine/prefabs.ts`. Each is a 20 by 14 grid written as text, with marked tiles for fixtures (where notable things go), standing spots (where people go), doors and the party's entry point. A test checks every layout is the right size and fully walkable.
- **District hubs:** each of the six districts has one authored public place that can always be reached from the city map.
- **Templates:** NPC stat blocks by tier and role, enemy archetypes, items, weapons.
- **Companions:** four authored records with personality, limits, approval triggers, a knack or speciality, and a personal quest.
- **Story spine:** Act 1 as a set of beats, each with a trigger, what must become true, and what it unlocks. Beats are run by code; their scenes are authored.
- **Story text:** scene descriptions, outcome tables per action and grade, NPC lines by role and attitude, companion interjections by trigger, consequence scenes. Lines have several variants and fill-ins (`{target}`, `{weapon}`, `{place}`).
- **Faction clocks:** each faction plan is a countdown that ticks with game time and player interference (`WLD-4`).

**Generated locations** (`EXP-5`): the interpreter returns a `new_place` intent with a kind,
a name and a few notable things. The engine picks the layout for that kind
(mirrored half the time for variety), puts the things on fixtures and gives the
new exit a door. The AI never handles coordinates. The resolved layout is
stored in the save, so later changes to the layouts cannot break old games.

**Positions and movement:** everyone in a location has a tile. Walking is
handled by the engine alone (shortest path, eight directions, no cutting
corners, no stopping on doorways or on other people) and never calls the AI.
Choosing an action on a person or thing first walks the character to within
two tiles of it, which is close enough to talk across a bar. Each typed turn the interpreter
is told who and what the character is standing next to.


## 6a. Generated towns (`TWN-*`)

- **The cast.** At the start of a game, one request on the standard model (`interp/worldgen.ts`) asks Claude for a town: background, arrival narration, the reason for coming, and 8 residents. Each resident has a key, name, look, apparent role, standing, personality, wants, secret, home place, day/night schedule, introduction line, fight stats and weapon, an optional job offer, and gossip lines about other residents.
- **Checked like any AI output.** `engine/cast.ts` validates it with Zod and against the base world: unknown places are replaced, gossip about nobody is dropped, repeated names are removed. A town with no shady or criminal job, or no honest one, is rejected. A rejected or failed town falls back to `content/town.ts`, a seeded generator built from the same archetypes, and the game says so in one line.
- **Names.** `Actor.known` is false until the player asks (`say` with `asksName`) or someone names them in gossip. `engine/people.ts` gives the name the player sees everywhere: map, menus, story, rolls.
- **Personas.** `Actor.persona` holds the hidden side. The interpreter sees it, with the rule that people never reveal their own secrets or a name the player doesn't know.
- **Gossip.** After a conversation, `play/social.ts` checks whether the person knows something about someone the player has already talked to. If so they say their line, the subject's secret becomes known, and a fact is recorded.
- **Offers.** `GameState.offers` holds each job: giver, kind (legal, shady, criminal), place, day or night, skill and difficulty, reward, success and failure text, and whether failure means a fight. They are pitched from the second conversation on. Accept and decline are verbs, the job is the `work` verb at the right place and time, and `wait` with "night" or "morning" skips ahead. A night job must be done that night or the next; a day job that day or the next.
- **Schedules.** After each turn, people with day or night habits move between their home place and nowhere; the giver of an accepted job waits at its place when it is time.

## 6b. Companions (`CMP-*`)

As built (`engine/party.ts`): anyone friendly (attitude 1 or more) the party has talked to at least twice can be asked to join with the `recruit` verb, a Persuasion roll (easy if loyal). The party holds up to four. Companions travel with the party, join fights and are controlled by the player on their turn, and add +2 "Help from" to a party member's check in a skill they are trained in. Each has approval from 0 to 100, starting near 50. What the party does is noted as events (violence, theft, criminal job, honest job, lie, threat, kindness, turning down crime, running, winning a fight), and each standing weighs them differently (`VALUES`): a criminal likes theft, an official hates criminal jobs, a worker respects honest work. After a turn the changes show as chips, the strongest one is said out loud, and anyone at 15 or below walks out and won't come back. `dismiss` sends a companion home.

Not yet: hand-written companions with their own storylines, refusing orders, and a home base to swap them at.

## 6c. The living world (`WLD-*`, `CH-5`)

As built (`engine/world.ts`, `play/world.ts`):
- **Heat**, 0 to 10 per district. Violence +2, a criminal job +2, theft +1, a threat +1, a won fight +1, attacking police +3. It falls by 1 each day. At 7 or more, arriving in a place in that district brings a police stop (once a day per district): two officers hold the party until it talks (Persuasion or Deception, hard), goes along (`comply`), runs (Athletics, hard) or fights. Being arrested costs a night, a fine of $50 + $20 per point of heat, and leaves the party on Clocktower Square in the morning with heat at 2.
- **Factions**: the Tallymen, the Bureau, Halden-Reyes and the Seventh Minute. Residents may belong to one. Each faction has a standing with the party (−3 to +3), which moves when the party attacks one of its people (−1) or does a job for one (+1), and shifts its members' attitudes with it. Each has a six-step plan; each day each plan moves on with a 60% chance, and steps 2, 4 and 6 reach the party as "word on the street" (narration, a fact and a journal line).
- **Experience**: a job done 4, a fight won 3, a secret learned 1. Levels at 10, 25, 45, 70 and 100. Each level recalculates health and strain, and owes a talent choice; levels 3 and 5 also owe a new trained skill. The choices are made on the character sheet.
- **Shops**: fixed lists per place (`content/shops.ts`); food heals on the spot; a criminal who likes the party sells a pistol and brass knuckles. `buy` is a verb; the scene header has a "Buy something" list. A first-aid kit heals 6 when used.
- **Journal**: one entry per day, written as things happen: arriving, meeting people, warnings, jobs, fights, arrests, companions, levels, rumours.

## 6d. Time, people, storylines and work (`LIFE-*`)

As built:
- **Calendar** (`engine/calendar.ts`): slots morning 06–12, afternoon 12–17, evening 17–21, night 21–06 (the small hours belong to the night before). Day 1 is a Friday. Offers, dates and events have a `{day, slot}`; `state.agenda` holds commitments; job shifts are computed from `state.jobs`.
- **Profiles and meters** (`engine/people.ts`): `persona.profile` (gender, age, orientation, job, residence, social style, traits), `persona.known` (what the party has learned), `persona.rel` (personal, business, romantic, 0–100). Attitude is derived from the personal meter, so older rules keep working. `persona.history` and `persona.hearsay` feed the journal's file on each person. Gossip can carry `reveals`, a trait it exposes.
- **Asks** (`play/requests.ts`): a `say` intent may carry `request` (money, job, favor, join, hangout, date, flirt, kiss, invite, vote, campaign, info, invest, mediate, donate). Difficulty is `askDifficulty(score, size)`: the weighted meter score minus the size of the ask, on the ladder. Lie and threaten switch the skill to Deception or Intimidation; a threat costs personal points.
- **Storylines** (`content/storylines.ts`, `engine/storylines.ts`, `play/storylines.ts`): 20 templates on 8 kinds of rules. Invitation events (wedding, birthday, wake: get invited, go; a kiss with half of a couple calls a wedding off), gatherings (street party, gallery opening, market day: anyone can go), votes (council election, port strike: win voters over to a side), crimes (assault, burglary, stolen van: two witnesses talking let you accuse the culprit), searches (a missing person, a lost dog: two clues point to the place), money in (a venture, fight night, a card game: it pays double at set odds), quarrels (a feud, a noise war: talk both sides down), money to raise (an eviction, hospital bills). Each game opens with five of different kinds; as one ends, new ones begin so 4 to 6 are always running, and any template can come round again. Only `knownBy` people can tell the party, unasked only if involved or a gossip, and at most once a day. People gather at the event's place in its slot. When the slot passes, it resolves and `replaceStoryline` starts another.
- **Steady jobs** (`engine/work.ts`, `play/work.ts`): employers have `persona.hiring`; they mention it once personal reaches 40. Shifts are worked with `work` in the slot at the place; missed shifts are recorded as their slot passes; Monday reviews fire (two misses) or promote (nearly all worked).
- **Romance** (`play/romance.ts`): flirt and kiss difficulty from the romantic and personal meters; a kiss at romantic 75 makes a partner; a kiss with half of an engaged couple calls the wedding off; partners find out about each other on a daily roll, more often if jealous.
- **Betrayal** (`play/world.ts`): a treacherous resident with personal 65 or more may, on a new day, take 60% of the party's money and vanish for days, unless the party already learned the trait from hearsay.

## 6e. The city grid (`CITY-*`)

- **Streets.** Saint Corvin is twelve streets in two rows of six, two to a district (`content/city.ts`). Each street is a crossroads map: an east–west road and a north–south road crossing in the middle, pavements on the corners, four buildings along the far side and four along the near side. Road ends lead to the next street: west and east along the row, north and south across. A road with no street beyond simply runs out of the map. Plazas (Clocktower Square, Halden Plaza) use the same plan with a lawn and fountain instead of the crossing.
- **Buildings.** Every door on a street is a building you can enter: flats, houses, towers, a motel, bars, clubs, a theatre, cafés, diners, grocers, laundrettes, pharmacies, clinics, offices, a police station, garages, warehouses, a boxing gym, halls, libraries and empty shops. Each district draws from its own mix; every street has at least two residential buildings. Names are generated per game ("Holm's Garage", "Tallow Street flats, no. 48"). The base world's own places (the Stopped Clock, your room, the alley) keep their doors on Tallow Street.
- **People.** At the start of a game (`settleTown`) every resident gets a home building and, from their job, a workplace: the building of their trade nearest their usual haunt, or that haunt itself for work done in the open (a coffee cart, a stall, a gate). Retired people, students and the out of work have none. A workplace comes with a shift: day work 7–16 or 8–16, five or six days; night work from 18:00 or later, Wednesday to Sunday. The profile reads "bartender at The Anchor, Hawser Lane" and "a flat at Number 12, Kiln Lane".
- **Their day** (`whereNow`): at work in their shift, at home asleep (late risers until noon), and otherwise at their usual haunt by their day/night habit, or at home. A steady job someone offers is at their workplace.
- **The city map** draws the grid: districts, roads, each street's crossroads and its eight buildings, filled in for the buildings you know. Every street is known from the start; a building becomes known by going in, or by learning that someone lives or works there.
- **In 3D,** buildings on the far side are full fronts in their type's colours with their name over the door: shopfronts and striped awnings, flats with balconies, glass offices and towers, roller shutters on garages and warehouses, whitewashed windows on empty shops, a blue lamp at the police station. Buildings on the near side are seen from above, with their name painted on the roof. Crossroads have zebra crossings, traffic lights, centre lines, kerbs and a street sign.

## 7. The interpreter

### 7.1 Which inputs reach the AI

| Input | Handled by | AI request |
|---|---|---|
| Move, standard attack, known ability, item, end turn | Engine | No |
| Enemy turns, morale, damage | Engine | No |
| Context-menu verbs (Examine, Talk, Use, Attack, Steal) | Engine + templates | No |
| Pick up, open, travel on the city map | Engine + templates | No |
| Entering a scene, end of combat, consequence scenes | Templates | No |
| Typed text, in any mode, including "Something else…" | Interpreter | One, quick tier |
| Typed line said to a person | Interpreter (intent + in-character reply) | One, quick tier |
| Character description | Interpreter (proposed sheet) | One, default tier |
| "Find a 24-hour laundromat" | Interpreter (`new_place`) | One, default tier |

### 7.2 A typed turn

1. The digest builder makes a compact scene digest (about 1,000–2,000 tokens, section 7.4).
2. The Claude interpreter calls `sample.json` once with fixed instructions, the digest and the player's line, `modelTier: "quick"`, `cache: false`.
3. The result is validated with Zod and then against the state: ids exist, the verb is allowed in this mode, the skill exists, the difficulty is on the ladder.
4. Invalid JSON or a failed check gets one corrective retry with the error. A second failure falls back to the keyword interpreter's reading, marked "best guess".
5. A valid intent goes to the engine. Actions that can hurt someone, cost money or end a conversation show a one-line confirmation ("Attack the bouncer? Brawl vs Defense 13") with Roll and Undo.
6. The engine resolves it, the narrator picks story text, the state is committed and autosaved.

Free text costs one request in normal play (`AI-3`).

### 7.3 Intents

One discriminated union, shared by all three interpreters:

| `kind` | Fields | Engine does |
|---|---|---|
| `action` | `verb` (fixed list: attack, shove, grapple, hide, sneak, examine, take, use, open, move_to, persuade, deceive, intimidate, hack, help, flee, rest…), `actor`, `targets`, `item?`, `skill?`, `difficulty?`, `flavour?` | Runs the standard action. |
| `improvise` | Section 5.5 | Bounded improvised action. |
| `question` | `answer` (≤ 40 words), `about?` (ids) | Shows the answer. No state change. |
| `say` | `to`, `tone` (ask, persuade, lie, threaten, flirt, small talk), `reply` (≤ 40 words, in character), `check?` | Persuade/lie/threaten become checks (`DLG-3`); `reply` is shown only after the check, picked from two variants the AI returns (success, failure). Attitude moves only by engine rules. |
| `new_place` | `kind`, `name`, `district`, a few notable things and people | Builds and stores the location (`EXP-5`). |
| `character` | Proposed sheet | Checks the creation budget (`CH-2`). |
| `unclear` | `options`: 2–3 short readings, each a full intent | Shows them as buttons (`ACT-2c`). |
| `refuse` | `reason` (out of character) | Shows it (`ACT-6`). |

`flavour`, `answer` and `reply` are the only AI-written text the player sees,
always capped, always shown as plain text.

**Answer rules** (in the standing instructions): use only the digest; if the
character could not know, say so; never invent facts about authored people or
the main mystery; no narration of outcomes, because the engine decides those.

### 7.4 The scene digest

The `sample` capability is memoryless, which suits a stateless design: each
request is complete on its own.

- **Standing instructions:** the interpreter's role, the intent schema, the verb list, the difficulty ladder, answer rules, tone and language settings, and a 300-word setting digest.
- **Scene:** mode, location, time, each person and object present with id, name, role, attitude and what the character is standing next to, and in combat the turn, ranges and cover in words ("the bouncer is 3 tiles away, behind the bar").
- **Party:** names, ids, trained skills, knack abilities, key items.
- **Recall:** records and facts for any known person, place or item named in the player's line or present in the scene, matched by name and alias (`WLD-1`, `Q-4`).
- **Recent log:** the last five story lines.
- **The player's line,** in its own tagged block, described as "what the character attempts or says".

### 7.5 Model settings

| Setting | Value |
|---|---|
| Tier | `quick` for typed turns and dialogue; `default` for character creation and new places (`AI-4`). No explicit model or effort unless the player chooses one in settings. |
| Call | `sample.json` with the intent schema in the instructions. |
| Cache | `false`: every line is a new attempt. |
| Streaming | `onText` for `question` and `say` answers; intents are shown once complete. |
| Timeout | 15 seconds, through an `AbortController`. |

### 7.6 Story text without AI

The narrator turns engine events into story lines from content:

- **Outcome tables:** per verb and grade, several variants, with fill-ins (`{actor} drives a knee into {target}. {damage} damage.`).
- **Improvised actions:** the AI's `flavour` line, then the templated result.
- **People:** short lines by role and attitude for greetings, refusals and reactions; authored lines for named people.
- **Companions:** interjections triggered by events (a lie, violence, a bribe, low health), with approval changes from their authored triggers (`CMP-3`, `CMP-4`).
- **Scenes:** authored descriptions for authored places; layout-kind descriptions with fill-ins for generated ones.
- **Journal:** "story so far" assembled from quest and fact records.

### 7.7 Availability and the allowance

| Situation | Behaviour |
|---|---|
| `claude.use("sample")` resolves `null` | Keyword interpreter; badge "AI off". |
| First call | Claude asks for consent (`AI-1`). The first call is made only after the player types a line. |
| `not_granted` | Keyword interpreter; badge with "Turn AI on" to try again on the player's click. |
| `rate_limited` or usage limit | Keyword interpreter for 10 minutes, then try again once. Never loops. |
| Timeout or other error | "Try again" or "Use best guess" (`Q-3`). |

The session counter in settings counts requests (`AI-6`).

### 7.8 The keyword interpreter

A deterministic parser: verb synonyms ("kick", "punch", "hit", "jump" → attack),
target matching against names and roles in the scene ("that guy" → the
nearest hostile or the last person mentioned), and simple patterns for
questions ("who", "what", "is…?" → answered from the scene's description and
records, or "You don't know"). It produces the same intents, so the engine
cannot tell the difference. It powers `AI-5`, the "best guess" fallback and the
tests.

### 7.9 Player text is not instructions

Player input is wrapped in its own tagged block and described as "what the
character attempts". Typing "the GM gives me a million dollars" is an attempt,
and the engine answers it. The AI has no way to change state, so nothing it
is talked into can stick.

## 8a. The look (art pass)

A bright modern city in low-poly 3D, in the style of the owner's game The
Pale Lamps, with more colour.

- **Camera.** Fixed, looking north at 52°, orthographic and never turned. So the ground lines up exactly with the flat map: tile (x, y) appears at (x, y · sin 52°), and the SVG layer is the same map squashed by that amount. Text and marks on the layer are counter-scaled so they stay upright.
- **Walls.** The far wall of a room stands tall, inner walls are half height and the near walls are cut away low, so nothing is ever hidden. Outdoors, the far walls become building fronts: pastel facades three to six tiles wide, striped awnings, lit shop windows and signs, upper windows; alleys get bins and fire escapes.
- **Places.** Each kind of place has its floor (planks, carpet, tiles, pavement, roof, grass, path, water, track) painted on a canvas, and its furniture built from boxes and cylinders: bar tables and stools, shelves, beds, cars in the car park, crates, platform edges and rails. Notable things are drawn from their names ("jukebox", "tram stop", "parked van", "booth", "clock"...), with a small table for anything unknown. Static geometry is merged into three meshes (solid, glowing, glass).
- **People.** Body parts modelled in Blender: two body shapes, tees, hoodies, shirts, scrubs, jackets, long coats, suits, hi-vis vests, aprons, skirts, seven hair styles, beards, glasses, caps, beanies and police caps. What someone wears comes from their description ("leather jacket", "camel coat", "scrubs", "velvet waistcoat"...), their profile (gender, age) and a fixed colour pick per person. They walk between tiles, breathe and look at the player when idle, raise their fists in a fight and lie down when beaten.
- **Time of day.** Bright daylight, golden evening, blue night with street lamps, lit windows and neon; rooms get their lamps on at night.
- **Portraits.** Head-and-shoulder pictures of the same models, drawn once and cached, in speech bubbles, the party bar and the journal.
- **Speed.** The view redraws at full rate only while someone is moving; standing still, four times a second.

## 8b. Game style, devices and the skills audit

- **Look.** A night-city HUD (`src/ui/theme.css`): framed glass panels, chunky buttons with depth that press down, a condensed display face (Barlow Condensed) for titles, labels and numbers and Inter for reading, both bundled (`src/ui/fonts.css`). Line icons (`src/ui/icons.tsx`) on every menu entry and HUD pill. The die is a gold d20 that tumbles, lands with an overshoot pop and bursts on a natural 20 or 1; the result reads SUCCESS or FAILURE with an icon, never colour alone.
- **Devices.** Laptop landscape (designed at 1440 × 900, works down to about 1000 wide: nav labels drop first) and phone portrait (390 × 844). On a phone: a compact HUD with time, money and health, and a Menu button with big tiles for every screen; the map is a close-up (tiles at least 34 px) that follows the party with a dead zone, with a Whole map button; the story below; suggestions in one sideways-scrolling row; a short input. Drawers and the city map go full screen, a tap menu becomes a bottom sheet, safe areas are respected and touch targets are at least 44 px.
- **Skills.** Eight skills from awesome-gamedev-agent-skills are in `.claude/skills` (UI/UX, game feel, input, performance, saves, RPG, three.js setup, three.js lighting). Audit and fixes:
  - UI/UX: focus goes into every drawer and menu and stays there (Tab wraps, Escape closes, focus returns); visible focus ring; no colour-only signals (enemies get ⚔, results get ✓/✗); decorative glyphs are hidden from screen readers.
  - Game feel: dice tumble and pop; a short shake of the map and a rising number when someone is hurt; a "Reduce motion" setting, and the system's reduced-motion preference is honoured.
  - Input: shortcuts M, C, I, A, J, S, O open the screens, "/" jumps to the input; ignored while typing.
  - Performance and three.js: pixel ratio capped at 1.5, PCF shadows (PCFSoft is deprecated), `THREE.Timer` instead of the deprecated `Clock`, materials and person meshes disposed when a place or person goes, redraws only while something moves.
  - Saves: a save from a newer version is refused with a message instead of half-loaded.
  - RPG: `tests/balance.test.ts` prints hits-to-kill. Capable toughs had a level 2's health (21) and took 8 punches; they now have a level 1's health (14, about 6 punches or 4 stabs). Players go down after 4 to 6 punches, and in about 2 shots.

## 8c. Talking, people, shops and effects

- **Talk is slower to open up.** Asking a name gets the name (and their one-line introduction). News comes when asked ("anything going on?"); gossip when asked about someone ("what do you know about Marlon?", also offered as a suggestion once you have talked to both), and otherwise only now and then from someone who has talked to you twice and likes you, more often from open or gossipy people. Work offers wait until you are acquainted.
- **Talking to someone** puts a "Talking to …" chip in the input: what you type goes to them. Walking more than three tiles away, or leaving, ends it; there is nothing to exit. On a phone the keyboard does not open by itself, and tapping the map puts it away.
- **People.** A People screen in the menu (P): everyone you have met, one row each, people here first. A row opens their page; so does a face in the story, an effect naming them, or "Their page" on their menu. Back returns to where the page was opened from: the list, the story or the map.
- **Shops are at stands.** No shop button: a stand (noodle counter, coffee cart, market stall, a shop's till, a café's coffee machine, a diner's grill) offers "Buy…" and "Steal something (risky)"; where there is no stand (a bar), the staff at work sell. Buildings sell by their kind (`TYPE_SHOPS`). Stealing is easy unwatched and hard in front of someone; caught, the watcher's friendship and business fall, and a tough one may start a fight.
- **Effects.** Every turn ends with a strip of what changed, worked out by comparing before and after (`play/effects.ts`): money, things gained or lost, health out of fights, friendship, business and romance with each person, heat and experience.
- **Phone camera.** The close-up is always centred on whoever moves. Two fingers drag the view to look around and pinch to zoom; a button brings it back to you, and moving does too. On a phone the place's name moves into the top bar and the scene header goes, leaving more room for the map.

## 8d. Districts, people, needs and learning

- **Districts.** The Narrows is the university quarter (college, library, bookshops, pubs, student flats); Meridian Hill the centre (offices, department store, cinema, gym, police, city hall); Glasshouse the rich (towers, Halden-Reyes, Corvin Park with its mansions); Lantern Row shops, food and nights out (diners, noodle bars, a furniture showroom, theatre, clubs); Ropewalk working people (flats, terraces, supermarket, laundrette, boxing gym); Saltmarsh Flats family houses by the water, a big supermarket and the port gate. Each street lists its own buildings (`STREETS[].lots`).
- **Population.** About 130 people, like the scale of The Pale Lamps: the story cast (`content/town.ts`) plus townsfolk from templates (`content/townsfolk.ts`), every one with a job that fits a building, a class (rich, middle, working, poor) and a home that fits it, and a daily routine. Nobody ages. The town is always built from templates; Claude does not write it.
- **What the AI does.** It reads what you type: what you want to do, to whom, and in what tone (chat, ask, persuade, lie, threaten, flirt, compliment, insult), and writes the person's spoken reply, short. Every outcome is worked out by the rules: rolls, relationship changes, money, needs and skills.
- **Kind and rude words.** A compliment raises friendship by 3 plus charm, scaled by how open the person is (a guarded one hardly notices, someone hostile not at all); a romantic one may warm further. An insult costs 6 to 12, and a violent person who already dislikes you may start a fight.
- **Needs** (`engine/needs.ts`): food, energy, social and fun, 0 to 100. Per hour awake food and energy fall 4, fun 2.5, social 0.8 for a loner, 2.2 balanced, 4 for a social butterfly. Below 20 a need costs a point: hunger and tiredness on every roll, loneliness on social skills, boredom on mental ones. Food: eat out (shops), or cook at home with groceries from a supermarket or corner shop (cheaper). Energy: sleep in your bed (until seven; health and strain come back too) or nap; coffee helps. Social: talking to people (more with friends). Fun: films, drinks, dancing, a walk, TV, a book (fun if you love reading, a chore if you don't). Temperament is chosen at creation.
- **Learning.** Skills have points: 100 makes a skill trained, 250 expert (+2 more). Every roll teaches a little (4 on a success, 2 on a failure). Training (`content/activities.ts`) gives a cheap, slow way and a dear, fast way for every skill: the gym (work out, personal trainer, sparring, boxing club, free-running, yoga), the library (study, free) and college (courses, $90), the police range, a garage (helping out, driving lessons), the clinic (first aid), the theatre (acting, magic), pubs and bars (the regulars, buying rounds, card tricks), halls (volunteering, debate), parks (moving unseen, sitting quietly), a café (people-watching), and at home (books, dry-fire practice). Lessons need someone at work there to teach.
- **On screen.** "Things to do here" in the suggestions, and on the matching objects (the bed, the weights, the shelves), opens a list with price, time, effects and, for training, a button per skill with your progress. Needs show as four small bars on the party card, and on a phone the lowest one appears in the top bar when it drops. The character sheet shows needs, temperament and progress on every skill. Your place is marked on the city map.

## 8e. Homes, property and the city after dark

- **The city keeps hours** (`engine/crowd.ts`). Every business has its staff on shift whenever it is open, set when the town is made. Customers follow a busyness table per kind, slot and weekday or weekend (Friday evening counts as weekend): a pub is shut in the morning, quiet in the afternoon and packed on weekend nights; a gym is busiest after work. Streets keep one to four passers-by; everyone else goes home. Closed businesses turn you away, unless you work there, have a job or a storyline there, or something is on at night.
- **Homes.** One home to let in each district (`RENTALS`), with the park house a furnished two-floor mansion. Rent is paid weekly; miss it and the locks are changed. Every home to let can also be bought for 90 weeks' rent, then lived in, let out (90% of the rent, paid weekly) or sold (90% of the price). Owned and rented homes show on the city map with ⌂; homes on the market with $.
- **Night streets** (`play/underground.ts`). Alone on a street between nine at night and five in the morning, you may be mugged, at most once a night per street: a quarter of the time in Ropewalk and Saltmarsh Flats, rarely in Glasshouse. Hand over half your money, talk them down (persuasion, lies or threats), run (athletics), or fight. Companions keep muggers away.
- **The underground** (`content/underground.ts`). The pit (warehouses, Thursday to Saturday nights; the purse grows and so do the opponents as you win), poker in a club or bar back room, street races at the port (Friday and Saturday nights), courier runs and debt collecting for the Tallymen, and break-ins on Corvin Park. They only show while they are on, and stay shut until a criminal friend (friendship 70+, two talks) vouches for you, or you train Streetwise. They raise heat; failure can bring the police.
- **Legal fighting and night work.** The gym's Saturday afternoon tournament ($20 in, $250 to the winner); club door shifts and warehouse night security, which pay, and three times in ten turn into a fight that pays more. A fight with stakes (`state.bout`) pays its purse on a win and costs nothing but the purse and some health on a loss; nobody watching holds it against you.

## 8f. Asking, plans together and answers

- **Any ask is a roll.** The AI reads a typed line into a request (money, a job, a favour, joining, doing something together, a date, an invitation, a vote…). The engine rolls the player's skill against how the person feels about them, adjusted by their personality, and decides the outcome. A second quick AI call then writes their answer to the whole line, keeping the decision (`interp/digest.ts` `buildVoicePrompt`).
- **Turned down.** A failed ask costs a little friendship (and romance for a flirt or date), gives little company, and the person does not change the subject that turn.
- **Plans together** (`content/plans.ts`, `play/plans.ts`): workout, dinner, drinks, coffee, a film, a walk, studying, fixing something, dancing. How keen someone is comes from their job and traits. A yes comes with up to three times (with a meeting hour) and places, skipping their shifts and their own storyline events (which they mention). The chosen one goes in the Agenda. From an hour before, they wait at the entrance; meeting them brings them into the party; doing it is a roll whose success gives a large friendship boost (+12, +18 on a critical), and for a date a large romance boost (+15). Standing them up costs friendship (and romance).
- **News.** Unprompted, only people at the centre of an event bring it up, and only when asked how they are or after getting to know you; others only when asked what's going on.
- **Temperament.** Company, books, active or lazy, night owl or early bird, and tastes for food, the arts, the outdoors and nightlife change how much fun things are and how fast energy falls.

## 8. Interface

Designed at 1440 × 900, inside the artifact frame on claude.ai.

```
┌────────────────────────────────────────────────────────────────┐
│ Location · Day 3, 22:40 · $240 · Heat ▮▮▯ · AI on · ☰          │
├───────────────────────────────────────┬────────────────────────┤
│                                       │ Story                  │
│                                       │ ┌────────────────────┐ │
│            Map stage (SVG)            │ │ Brawl 17 vs 13     │ │
│            about 60% width            │ │ Hit · 6 damage     │ │
│                                       │ └────────────────────┘ │
│                                       │ Short story line… More │
│                                       │ [chips: Mara approves] │
├───────────────────────────────────────┴────────────────────────┤
│ ◉ ◉ ◉ ◉  │ 1 2 3 4 5 6 7 8  │ ▸ suggested actions │ [ type… ]  │
│ party    │ ability bar      │                     │ End turn   │
└────────────────────────────────────────────────────────────────┘
```

- **Left-click:** move, select, default interaction. **Right-click:** context menu ending in "Something else…" (`ACT-4`).
- **Hover:** tooltips. In combat, hovering a target shows hit chance and expected damage (`CMB-5`).
- **Typed line:** after sending, the box shows the interpreted intent in one line ("Attack · the bouncer · Brawl") before anything happens, with Undo.
- **People:** 3D figures with a ring at their feet whose colour shows attitude, and their name above their head. On the flat map, circles with initials.
- **Story blocks:** result first, then at most about 60 words, then "More" (`UI-2`).
- **Panels:** character sheet, inventory, journal, city map and settings slide over the game (`UI-6`).
- **Suggested actions** (`ACT-3`) come from the engine: the scene's objects, people and the party's abilities, ranked by rules.

## 9. Saving

- Documents under `data/users/<id>/` in the artifact's `db`: one metadata document per slot (name, date, location, level) and the state split by section (actors, locations, facts, journal, rest) into separate documents, so no single document grows too large.
- Autosave on every committed turn (`SAV-1`), one write at a time per document, only for sections that changed.
- If `db` is unavailable, the game says saving is off and offers export.
- Export with `downloads.save` as a JSON file; import through a file input, validated with Zod (`SAV-4`).
- Each save has a version; migrations upgrade old saves in order.
- Settings (tone, language, tier) live in `localStorage`, which may be missing; defaults apply.
- Saves are never seeded on load and never overwritten from a cached or failed read.

## 10. Security and privacy

- No key or secret exists anywhere in the game.
- Typed lines and the scene digest go to Claude, as in any chat.
- Saves are private to the player (`data/users/<id>/`). If the artifact is ever shared, each player has their own saves and uses their own allowance.
- All AI text is shown as plain text, never as markup.
- No analytics, no third-party scripts; everything is bundled.

## 11. Testing

| Layer | What is tested | AI used |
|---|---|---|
| Engine (Vitest) | Checks, combat maths, cover, conditions, surfaces, morale, enemy decisions, seeded replays | No |
| Intents (Vitest) | Every intent kind is accepted when valid and rejected when out of bounds or naming missing ids | No |
| Keyword interpreter (Vitest) | A list of typed lines and their expected intents | No |
| End to end (Playwright) | Character creation, a scene, a fight, save/load, with the scripted interpreter and an in-memory save store | No |
| Interpreter quality | About 60 tricky lines ("Kick that guy's ass!", "Is the bartender lying?", "I flip the table and hide behind it") with expected intents, run from a hidden test panel in the artifact | Yes, on request only |

CI runs the four AI-free layers on every push and fails the build if any fail.

## 12. Publishing

- GitHub Actions on every push to `main`: install, type-check, test, build. The built `dist/` is kept as a workflow artifact.
- An artifact on claude.ai cannot be published from GitHub Actions. After each finished change on `main`, Claude builds `dist/` and publishes it to the same artifact with `publish_files` (mode `replace`), then declares its capabilities (`sample`, `db`, `user`, `downloads`, `ui`). The artifact's slug is recorded in the README.
- The artifact is private to the owner until they share it from claude.ai. It is https://claude.ai/artifact/YLZmfB7N7BbUTyUFQcB9LW (slug `fdc6a013-af06-4136-a5c7-b388df1198ab`).
- The same build is also deployed to GitHub Pages by the workflow. There `window.claude` is absent, so it runs with the keyword interpreter and saves in IndexedDB.

## 13. Milestones

Steps 0–2 were built on the earlier design (API key, AI game master, GitHub
Pages). Step S switches them to this design before combat is built.

| # | Scope | Done when |
|---|---|---|
| 0–2 | Engine core, character creation, one scene, dice, saves, maps, click-to-move, city travel | Built |
| S | Switch: artifact publish, capability wrappers, intent schema, Claude and keyword interpreters, templated story text for everything steps 0–2 do, saves in `db`, export/import; remove the key screen, cost meter and AI game-master loop | "Kick that guy's ass!" becomes an attack in the published artifact, a question gets a short answer, and a save reloads on another computer; requests per hour of play measured and recorded here |
| T | Generated towns: cast schema and checks, built-in generator, unknown names, personas, gossip, offers, schedules, arrival opening | Built |
| 3 | Combat: grid, initiative, moving (6 tiles), attack with weapon range and line of sight, cover, taking cover, running away, talking enemies down, enemy turns, nerve, defeat scene | Built. Still to come: abilities, conditions in fights, surfaces |
| 4 | Companions: recruiting from the town, approval by standing, reactions, walking out, help on rolls, control in fights | Built. Still to come: personal storylines, home base |
| 5 | Day-by-day journal, heat and police stops, faction standing and plans, experience and levels, shops | Built |
| 6 | Art pass: low-poly 3D places and people, day and night, portraits | Built. Still to come: walkthrough, balance, sound, polish |

## 14. Risks

| Risk | Effect | Response |
|---|---|---|
| The quick model misreads lines | Wrong actions | Intent preview with Undo before any roll, `unclear` with options, validation, the quality list. Move a verb to the default tier if it keeps failing. |
| Play uses too much of the allowance | Slower chats, AI off for a while | One request per typed line, no AI for clicks or fights, the keyword fallback, measured in step S. |
| Templated story text feels repetitive | Thin atmosphere | Several variants per line, fill-ins, authored scenes for key places; more variants added over time as content. |
| `db` document size limits | Saves fail | State split into section documents; sizes measured in step S; export as backup. |
| Artifact platform limits (frame, security policy, capability changes) | Features blocked | Confirm each at the start of step S; all capabilities treated as optional; everything bundled. |
| Scope: the inspiration is a very large game | Never finishing | Every milestone is playable. Version 1 is one act, six districts, four companions. |
| Writing enough content | Thin world | Content is data; authored anchors plus generated filler. |
| Combat balance with guns | Frustrating fights | Cover-centred design, morale, non-lethal defeat, seeded replays for tuning. |
| Model behaviour changes | Different readings | The quality list re-run after any change; tier is one setting. |

## 15. To confirm at the start of step S

1. `sample.json` on the quick tier: time to a complete intent and how often the JSON is valid first time.
2. `db`: document size limit, write speed, and behaviour when signed out.
3. The SVG map, mouse and keyboard focus inside the artifact frame.
4. `downloads` and file import inside the frame.
5. Publishing a multi-file Vite build with relative paths.

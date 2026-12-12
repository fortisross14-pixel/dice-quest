# Dice Quest — Requirements

Version 0.2 · 12 December 2026 · Status: draft for review

Changed in 0.2: the game runs as a Claude artifact on your Claude subscription,
not on a paid API key, and the AI's job is now small: it interprets what you
type and answers questions briefly. Code runs the fights and writes the story text.

This document says **what** the game must do, in plain language.
The companion document, [design.md](design.md), says **how** it will be built.

---

## 1. The game in one paragraph

Dice Quest is a single-player role-playing game set in a modern city with a
supernatural twist. You create any character you can describe, gather a party
of companions, and explore, talk, scheme and fight. You can type anything you
want to try. A small AI reads it, works out what you mean ("Kick that guy's
ass!" is an attack on that guy) and hands it to the rules, which roll the dice
and play it out. Ask a question and you get a short answer that fits the scene.
Code runs the rules, the fights, the dice and the facts. Fights are turn-based
on a 2D map.

## 2. Decisions already made

| Topic | Decision |
|---|---|
| Device | Laptop, mouse first. Designed at 1440 × 900. |
| Where it runs | As a Claude artifact: a page in your Claude account, opened on claude.ai. The code lives in the GitHub project. |
| AI service | Claude, through the artifact, on your existing subscription. No API key, no extra bill. |
| AI's job | Interpret what you type into game actions, and answer questions in one or two sentences. It does not write the story. |
| Setting | One modern city with a twist. |
| Party | You plus up to three companions. |
| Combat | Turn-based on a 2D map, in the style of a tabletop battle map. |
| Players | One. |

## 3. Design pillars

These settle arguments later. When two ideas conflict, the higher pillar wins.

1. **You can try anything.** Every action gets a fair ruling, never "you can't do that".
2. **The world is honest.** Facts, dice and consequences are kept by code, not by the AI's mood.
3. **The AI interprets; the game plays.** The AI turns your words into actions the rules know. Everything after that is code.
4. **Choices stick.** People remember what you did. The city changes because of it.
5. **Your party is alive.** Companions have opinions, limits and their own goals.
6. **Short text, clear numbers.** A headline and a line, with detail one click away.

## 4. The setting (proposed default)

**Saint Corvin** is a fictional present-day port city.

Three years ago, every clock in the city stopped for seven minutes. Since that
night, some residents have a **knack**: one small uncanny ability. The city
officially denies it. Everyone else is trying to use it.

- **Why this twist:** it gives a modern city the variety of abilities a fantasy game has, without making guns the answer to everything.
- **Who wants what:** a city bureau that hides knacks, a crime outfit that hires them, a corporation that studies them, a street movement that worships the Seven Minutes.
- **Main mystery:** what stopped the clocks, and why it is starting to happen again.

The setting lives in data files, not in code. Changing the twist, the city name
or the factions later is an editing job, not a rebuild.

## 5. Requirements

Priority: **Must** = needed for version 1. **Should** = planned for version 1,
first to slip. **Later** = after version 1.

### 5.1 Being whoever you want

| ID | Requirement | Priority |
|---|---|---|
| CH-1 | You create a character by describing them in your own words (job, past, personality). | Must |
| CH-2 | The AI turns that description into a proposed character sheet: six attributes, trained skills, starting gear, and a personal hook into the story. | Must |
| CH-3 | You can adjust the sheet by hand before starting. The rules cap the totals, so every character is fair. | Must |
| CH-4 | A knack is optional. A character with no knack gets extra mundane talents instead. | Must |
| CH-5 | There are no fixed classes. You grow by picking talents and knack abilities at level-up. | Must |
| CH-6 | Three ready-made characters are offered for a quick start. | Should |
| CH-7 | Levels run from 1 to 6 in version 1. | Must |

### 5.2 Doing anything you want

| ID | Requirement | Priority |
|---|---|---|
| ACT-1 | A free-text box is always available: exploring, talking and fighting. | Must |
| ACT-2 | The AI reads what you typed and turns it into one of: an action the rules know (with its target, skill and difficulty), a question, something you say to a person, or "not sure what you mean". | Must |
| ACT-2a | An action then gets one of three rulings from the rules: it just works, it needs a dice check, or it is impossible, with a short in-story reason and a nearby alternative. | Must |
| ACT-2b | A question gets a short answer, at most about two sentences, using only what your character could know. If they don't know, the answer says so. | Must |
| ACT-2c | When the AI isn't sure what you mean, it offers two or three likely readings as buttons. It never guesses at something big, such as attacking someone. | Must |
| ACT-3 | The game also offers three or four suggested actions each turn, so you never have to type. | Must |
| ACT-4 | Right-clicking anything on the map shows common actions (Examine, Talk, Use, Attack, Steal) and "Something else…", which opens the text box aimed at that thing. | Must |
| ACT-5 | Failure moves the story forward. A failed check changes the situation; it never just blocks you. | Must |
| ACT-6 | The game may say no to actions outside the game's content limits, and says so plainly, out of character. | Must |

### 5.3 Dice and rules

| ID | Requirement | Priority |
|---|---|---|
| RUL-1 | Checks use a twenty-sided die plus your attribute and skill against a difficulty number. | Must |
| RUL-2 | Every roll is shown: the die, each bonus, the target, and the result. | Must |
| RUL-3 | Dice are rolled by code. The AI can suggest a skill and a difficulty but cannot choose or change the result. | Must |
| RUL-4 | The AI cannot change your sheet, inventory, money or the world. It only describes what you are trying; code decides what happens. | Must |
| RUL-5 | A rules reference is one click away from any roll ("Why this number?"). | Should |

### 5.4 Exploring the city

| ID | Requirement | Priority |
|---|---|---|
| EXP-1 | Each location is a 2D map with your party, other people, objects and exits shown as tokens. | Must |
| EXP-2 | Left-click moves the party or interacts with what you click. | Must |
| EXP-3 | A city map lets you travel between districts and known locations. Travel takes game time. | Must |
| EXP-4 | Version 1 has six districts, each with at least two hand-written locations. | Must |
| EXP-5 | You can go somewhere nobody wrote in advance ("find a 24-hour laundromat"). The AI picks the closest ready-made map layout and a name; the game builds it and remembers it afterwards. | Should |
| EXP-6 | Time of day and the day count advance, and affect who is where and what is open. | Should |
| EXP-7 | Areas you have not seen are hidden until a party member can see them. | Should |

### 5.5 Talking to people

| ID | Requirement | Priority |
|---|---|---|
| DLG-1 | You can talk to any person on the map. What you say is interpreted (asking, persuading, lying, threatening), and the person answers in one or two sentences, in character. | Must |
| DLG-2 | People have a name, a role, wants, and an attitude towards you that changes with what you do. | Must |
| DLG-3 | Persuading, lying and threatening are dice checks, modified by attitude and by what you actually said. | Must |
| DLG-4 | Any party member can be chosen to speak or to attempt a check. | Must |
| DLG-5 | People remember past meetings across the whole playthrough. | Must |

### 5.6 Combat

| ID | Requirement | Priority |
|---|---|---|
| CMB-1 | Combat is turn-based on a square grid, with turn order decided by a roll. | Must |
| CMB-2 | On a turn a character can move, take one action, and take one quick action. | Must |
| CMB-3 | You control every party member directly. | Must |
| CMB-4 | Cover and line of sight matter. Standing in the open against guns is dangerous. | Must |
| CMB-5 | Each character has a bar of abilities: attacks, knack abilities, items. Hovering shows range, chance to hit and expected damage. | Must |
| CMB-6 | Free-text works in combat ("kick the fire extinguisher at him"). The AI maps it to a standard or improvised action; it costs an action and is resolved by the rules with a check. | Must |
| CMB-7 | Conditions exist: at least prone, stunned, bleeding, frightened, blinded, grappled and burning. | Must |
| CMB-8 | The ground can hold hazards (fire, water, live current, broken glass) that characters can create and exploit. | Should |
| CMB-9 | Enemies have morale. They can flee, surrender or bargain rather than always fight to the death. | Must |
| CMB-10 | Fights can be avoided, ended by talking, or ended by running away. | Must |
| CMB-11 | The fight itself is code: enemy turns, attacks, damage, morale. Clicking an ability never waits for the AI. Only typed actions are interpreted. | Must |
| CMB-12 | A party member at zero health is down, not dead, and can be stabilised. If the whole party goes down, the story continues with a consequence (hospital, arrest, capture, debt), not a "game over" screen. | Must |

### 5.7 Companions

| ID | Requirement | Priority |
|---|---|---|
| CMP-1 | The party is you plus up to three companions. | Must |
| CMP-2 | Version 1 has four hand-written companions, each with a personality, a goal, a knack or speciality, and a personal storyline. | Must |
| CMP-3 | Each companion has an approval score that moves with your choices, and you see when and why it moves. | Must |
| CMP-4 | Companions speak up unprompted: they comment, object, and suggest. These lines are written in advance and triggered by events. | Must |
| CMP-5 | A companion can refuse an order that crosses their limits, and can leave the party for good if pushed far enough. | Should |
| CMP-6 | Other people you meet can be recruited as companions if you earn it. | Should |
| CMP-7 | Companions not in the active party wait at a home base and can be swapped there. | Should |

### 5.8 A world that remembers

| ID | Requirement | Priority |
|---|---|---|
| WLD-1 | The game keeps a permanent record of people, places, items and events. Something established once stays true. | Must |
| WLD-2 | A journal lists active and finished quests, known people and places, and a short "story so far" built from what happened. | Must |
| WLD-3 | A hand-written main story in three acts runs through the city. You may follow it, bend it or ignore it. Version 1 ships Act 1. | Must |
| WLD-4 | Factions pursue their plans over time whether or not you get involved. | Should |
| WLD-5 | "Heat": public violence and crime raise attention from police and factions in that district, with visible consequences. | Should |
| WLD-6 | Money, shops and a home base exist. | Should |

### 5.9 Saving

| ID | Requirement | Priority |
|---|---|---|
| SAV-1 | The game saves automatically after every turn. | Must |
| SAV-2 | There are several save slots, and you can save by hand at any time outside an unresolved roll. | Must |
| SAV-3 | Saves are kept in your Claude account, private to you, so they follow you to any computer where you are signed in. | Must |
| SAV-4 | A save can be exported to a file and imported again, as a backup. | Should |

### 5.10 The AI and your Claude allowance

| ID | Requirement | Priority |
|---|---|---|
| AI-1 | The first time the game needs the AI, Claude asks you once for permission. | Must |
| AI-2 | The AI is called only for typed text, talking, character creation and invented places. Moving, clicking abilities, fights and enemy turns never use it. | Must |
| AI-3 | One typed line costs one small AI request in normal play. | Must |
| AI-4 | The quick, light model is used by default. Character creation and invented places may use the standard one. | Must |
| AI-5 | The game is fully playable without the AI (permission declined, usage limit reached, or no connection): typed text is matched by keywords, and every action is also reachable by buttons and menus. A small badge shows "AI on" or "AI off". | Must |
| AI-6 | Settings show how many AI requests this session has used. | Should |
| AI-7 | Settings let you choose the tone of the story (lighter or grittier) and the language of answers. | Should |

### 5.12 A different town every game

| ID | Requirement | Priority |
|---|---|---|
| TWN-1 | The city's map, districts and places stay the same. The people, their stories and the current tensions are written fresh for every new game by the AI, or by the built-in generator when the AI is off. | Must |
| TWN-2 | The story starts with the character arriving in town as a stranger, for a reason the player gives or the town invents. | Must |
| TWN-3 | Nobody's name is known at first: people show by how they look ("a wiry man in a leather jacket") until the player asks their name or someone else names them. | Must |
| TWN-4 | Every resident has a standing (rich, heir, poor, worker, popular, official, criminal, drifter), a personality, wants and a hidden secret. | Must |
| TWN-5 | People gossip: someone who knows a person the player has talked to may warn them ("I saw you talking to Marlon, be careful…"), which reveals that person's secret. | Must |
| TWN-6 | People offer jobs after a conversation or two: at least one friendly-seeming criminal with a night gig, and at least one honest job by day. The player takes or turns down each one. | Must |
| TWN-7 | A job happens at a set place and time; the player can wait until then. A job not turned up for is missed and remembered. A criminal job gone wrong becomes a fight. | Must |
| TWN-8 | People keep day or night habits and come and go as time passes. | Should |

### 5.13 People, time and life in town

| ID | Requirement | Priority |
|---|---|---|
| LIFE-1 | Time runs in weekdays and four slots: morning, afternoon, evening, night. Day 1 is a Friday. | Must |
| LIFE-2 | An Agenda shows the coming week slot by slot: gigs, shifts, events, dates, and the player's own notes. A commitment can only be kept in its slot. | Must |
| LIFE-3 | Every resident has a gender, age, orientation, job, home, social style (open, warm, charming, reserved, guarded, blunt) and hidden traits (treacherous, loyal, jealous, gossip, honest, greedy, romantic, violent, generous, lazy). Most have nothing to offer but a life. | Must |
| LIFE-4 | Each resident has three meters towards the player: Personal, Business and Romantic. | Must |
| LIFE-5 | The journal keeps a file on each person: what is known of their profile, the meters, a record of dealings with dates (a gig offered, where, when, for how much; done or missed), and hearsay from others. | Must |
| LIFE-6 | Asking anyone for anything is a roll of the player's skill against how they feel about the player (the meter that fits) and how big the ask is: money, work, a favour, joining, time together, a date, a flirt, a kiss, an invitation, a vote, what they know, an investment. Lying or threatening changes the skill. Fixing something is a Mechanics or Tech roll. | Must |
| LIFE-7 | About twenty kinds of storyline (weddings, parties, wakes, elections, strikes, crimes, missing people and pets, ventures, bets, feuds, evictions, fundraisers…), with 4 to 6 running at once. They are learned about only by talking to people and have their own page in the journal. Each ends on its day, joined or not, new ones begin, and any can come round again. | Must |
| LIFE-8 | Steady jobs: weekly shifts in set slots, paid per shift by roll and rank; missing two in a week means the sack, turning up means promotion. Several jobs can be held at once. | Must |
| LIFE-9 | Romance needs the other person to be open to the player's gender. Several partners are possible; they find out sooner or later. | Must |
| LIFE-10 | One very friendly resident is secretly treacherous, and robs the player once trusted unless warned in time. | Should |

### 5.11 Screen and controls

| ID | Requirement | Priority |
|---|---|---|
| UI-1 | Main screen: map on the left (about 60% of the width), story panel on the right, action bar along the bottom, status bar on top. | Must |
| UI-2 | Each story block is capped at about 60 words, with "More" to expand. Rolls and outcomes are shown before prose. | Must |
| UI-3 | Everything can be done with the mouse alone. | Must |
| UI-4 | Keyboard shortcuts exist for frequent actions (end turn, ability slots, focus the text box). | Should |
| UI-5 | While the AI is reading your line, a short "thinking" marker shows; answers appear word by word. | Must |
| UI-6 | Character sheet, inventory, journal, city map and settings open as panels over the game, not as separate pages. | Must |
| UI-7 | A first-time walkthrough teaches moving, talking, rolling and fighting inside the opening scene. | Should |

## 6. Quality requirements

| ID | Requirement |
|---|---|
| Q-1 | Actions that do not need the AI (moving, standard attacks, enemy turns) respond in under 0.2 seconds. |
| Q-2 | When the AI is needed, the interpreted action or answer appears within about 2 seconds on a normal connection. |
| Q-3 | If the AI fails or times out, the game says so, loses nothing, and offers "Try again" or the keyword reading. |
| Q-4 | A playthrough of 30 hours stays consistent: the game does not forget early events or slow down. |
| Q-5 | The same save and the same dice seed replay the same way, so problems can be reproduced and fixed. |
| Q-6 | Works in current Chrome, Edge, Firefox and Safari on a laptop. |
| Q-7 | No money is spent. A long evening of play should use only a small part of your Claude allowance; this is measured in the first milestone. |

## 7. Not in version 1

- Multiplayer or shared campaigns.
- 3D graphics, voice acting, generated images.
- Phones. Tablets may work but are not a target.
- Store releases.
- AI-written narration. Story text comes from written-in-advance lines with details filled in.

## 8. Things you should know

- **It costs nothing extra.** The AI runs on your Claude subscription. It does share your usage allowance with your normal chats, which is why the AI's job is kept small.
- **You play it on claude.ai,** not at a GitHub Pages address like your other games. The code is still kept in the GitHub project, and a copy with the AI off also runs on GitHub Pages.
- **The artifact is private to you** unless you share it. If you ever share it, each player uses their own Claude allowance and has their own saves.
- **It plays on a laptop and on a phone held upright.** On the phone, the map is a close-up that follows you, and every screen is in the Menu.
- **The look is a bright, low-poly 3D city** seen from above at an angle, like The Pale Lamps. If a computer cannot draw 3D, or you choose "Flat map" in Settings, it falls back to the drawn map.
- **The AI can misread you.** When it is unsure it asks, and every action can be undone before the dice are rolled.

## 9. Open questions

These do not block starting. My recommendation is first in each row.

| # | Question | Recommendation |
|---|---|---|
| 1 | Is the Saint Corvin "Seven Minutes" twist the one you want? | Start with it. It is cheap to change before Act 1 is written. |
| 2 | Tone: how gritty? | Crime-drama level by default, with a lighter option in settings. |
| 3 | Language? | English interface and story text. AI answers in the language you choose in settings. |
| 4 | Default AI model? | The quick, light model for interpreting; the standard one for character creation. |
| 5 | Art direction? | Decided and built: low-poly 3D in the style of The Pale Lamps, a bit brighter, as a modern city. |

## 10. Build order

Steps 0–2 were built on the earlier plan (API key, GitHub Pages). Step S moves
them to the artifact. From then on, each step ends with something you can play
in the artifact on claude.ai.

| Step | You can… |
|---|---|
| 0–2. Built | Create a character, play a scene with dice and saves, walk the maps and travel the city. |
| S. Switch | Play all of that in the artifact with no key: typed lines become actions, questions get short answers, saves follow you. Built. |
| T. Towns | Arrive as a stranger in a town written fresh each game; learn names, hear gossip, choose between a gig and honest work. Built. |
| 3. Combat | Fight turn-based battles on the map: initiative, moving, cover, weapons, enemies who run or give up, and a consequence if you lose. Built, without abilities and conditions yet. |
| 4. Companions | Recruit people from town (friendly, talked to, a Persuasion roll), control them in fights, and watch approval move with what you do; push too far and they leave. Built, without personal storylines or a home base yet. |
| 5. Living world | A day-by-day journal; heat per district with police stops and arrests; four factions with standing and plans that move on daily as rumours; experience, levels, new talents and skills; shops, food that heals, and a gun under the counter. Built. |
| 6. Act 1 | Play the first act start to finish, with the walkthrough and balance passes. |

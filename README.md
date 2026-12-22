# After Action

Replay your **Nuclear Option** flights on the game's own map, and plan new ones.

Every aircraft, ship, vehicle and weapon, with trails, altitude stalks, a timeline of every kill, who shot whom and a debrief. Separately, there's a planning mode that lays out a mission or a blank map with units you place, saved to a file to share.

An unofficial fan project, not affiliated with Shockfront Studios. Maps and unit names are read from **your own copy**, in your browser. If it says "upload", it's just loading it into your html.

This is AI slop at its finest by the way, it's really something I made for my own amusement.

## Run it

You need Nuclear Option (Steam), Python 3.7+, and Chrome, Edge or Firefox. Nothing to install, nothing from the internet.

- **Windows:** double-click `start.bat`. No Python? [python.org](https://www.python.org/downloads/) (tick *Add python.exe to PATH*) or `winget install Python.Python.3.12`.
- **Linux, Steam Deck, macOS:** `./start.sh`
- **By hand:** `python server.py --open`, then http://localhost:8790

The server only answers on this computer and never changes your files. If it can't find the game: `--game "D:/…/Nuclear Option"`. Recordings somewhere unusual: `--recordings "D:/my recordings"`.

**No Python?** Open `index.html` directly, drop a recording on the page, and pick the game folder with **OPEN → CHOOSE GAME FOLDER…**. Everything works except the recordings list and huge unfinished recordings.

The first start reads the game's maps (a few seconds each); after that they're kept in the browser and refreshed after game updates.

## Record a flight

1. In the game's settings, **TACVIEW** tab: turn on **auto-start recording**.
2. Fly.
3. Open After Action and pick the flight from the list (**O**).

No recordings yet? **DEMO** in the list opens a made-up four-minute fight.

## What you can do

- **Replay:** play, scrub, change speed, jump kill to kill (**, .**). Click a unit to follow it.
- **See it your way:** nine looks (**M**), two of them the sides' own (BDF and PALA, set in VIEW), three ground styles (**G**: contours, wireframe, the game's map picture) and the game's map grid. The 2D looks' contours are labelled, with a key.
- **Who shot whom:** kill feed, kill marks on the timeline, a card per unit, and a debrief scoreboard (**Q**).
- **Mark your people:** right-click a player for your squadron; **MAKE WINGMAN** on their card keeps a range line to them.
- **Tools** (left edge): box-select groups, measure, draw lines, arrows and zones, range rings, radar and visual ranges, and the mission's briefing with its objectives (in your own recording, your side's: the enemy's show only when you ask).
- **Plan** (**J**): see below.

New here? A short tour runs the first time; **?** → **TAKE THE TOUR** runs it again.

## Keys

| Key | |
| --- | --- |
| Space | Play / pause |
| ← → | Back / forward 10 s (Shift: 60 s) |
| [ ] | Slower / faster |
| , . | Previous / next kill (Shift: the selected unit's) |
| Click | Select and follow a unit. Esc lets go, F follows again |
| Right-click | Mark a unit as your squadron |
| Home | Frame the whole fight |
| M · G · V | Look · ground · height exaggeration |
| N | Turn north |
| T · W · L · K · R | Tilt · weapons · labels · lock lines · roster |
| C | Grid letters on the map's edges |
| U | Metric / imperial |
| Q | Debrief |
| H | Hide everything but the map |
| D | Cycle the looks by themselves |
| O · J | Open a recording · plan |
| ? | All keys, settings and the tour |

**Tools:** Z select (a unit, or a drawing under the click; Shift + click: units only) · S measure · P lines · A arrows · Y zones · I range rings · E radar ranges · B briefing · Delete removes the picked drawing · X clears all (press twice).

Most of these are buttons too: **VIEW** in the bar holds the on/off switches.

## Planning

**PLAN** (**J**) starts from one of the game's missions (its units, objectives and airbases), a custom mission (from the editor or the Workshop, or any mission `.json` dropped on the page), or a blank map. Every tool works on a plan.

**Units.** **+ PLACE** a side, a type (anything in the game, buildings too, or an **unknown** contact, marked ?), a height and a heading. Click a unit to edit it; drag it to move it; Delete removes it.

**Steps.** A plan runs in steps, like a briefing. **+ STEP** copies the step you're on; drag units to where they go next and title it. **▶**, Space or **.** plays on to the next step, **,** goes back. Name a **phase** at a step and it runs until the next one; both are captioned over the map and marked on the timeline. **LAST STEP** ends a unit or drawing after the step on screen; a unit placed at a later step appears from then on.

**Moving and turning.**

- A moved unit turns to face the way it went, and travels there between steps.
- A picked unit's route shows dashed with a ring in its middle: drag the ring to bend the route, double-click it to straighten it.
- Drag the knob ahead of a unit's nose, or right-drag the unit, to turn it (Shift: 15° steps).
- A group (Z, then a box or Shift + click) moves together, its knob or a right-drag on one of it swings it round as a formation, and its routes show and bend together.
- Callsigns that share a name before a number (COBRA 1, COBRA 2) make a squadron, on either side. In the unit list each side's squadrons come first, each folded into one row (click it to open it). The **SQUADRONS** list (bottom right, up while presenting too) picks one and follows the middle of it; so do Tab and Shift + Tab, and double-clicking one of its units picks it. F follows a group's middle; Esc stops.
- **Ctrl+C** / **Ctrl+V** copies the picked unit or group and puts the copies down at the pointer, from the step on screen; callsigns ending in a number count on.

**Drawings.** Lines, arrows and zones show from the step they're drawn at. Zones (**Y**): drag a box, or pick the circle beside Y and drag one out from its middle; drag corners or the rim to reshape, a circle's middle to move it, double-click to name. A side's colour shows blue for the side the plan is for and red for its enemy, as the units do. The middle mouse button pans the map under any tool. Click an arrow's point and **WIDTH** widens it there. Radar ranges (**E**) and the briefing's layers (**B**) are switched per step too.

**FOR BDF / FOR PALA** briefs a plan for one side: its own units friendly, the briefing showing only its objectives, and the side's own look. A plan from a mission starts for that mission's side.

**PRESENT** plays the plan as a briefing: just the map and captions. Space, → or a clicker steps on, ← back, Home / End to the ends, Esc stops. Units glide to each step in about two seconds, slower when you're zoomed in close enough that they'd cross the screen too fast to follow (while planning, steps take under a second). F11 for full screen.

**Saving.** Plans save as you go, as files in `plans/` named after their titles while the server's running (a copy stays in the browser, which is all there is without it). Deleting one moves it to `plans/deleted/`. **EXPORT** writes a `.plan.json` to share; open it with **OPEN A PLAN OR MISSION FILE…** or drop it on the page.

**Demos:** `plans/demos/` holds **Operation Dust Curtain** (BDF) and **Operation Iron Sirocco** (PALA). Opening one starts your own copy. They're the only plans git keeps.

## How kills are worked out

Nuclear Option's recordings don't say who shot whom: there are no kill events, and a weapon doesn't name its launcher. So After Action works it out:

- a unit that vanishes before the end, and wasn't sitting on the ground, was destroyed;
- the kill goes to the weapon that ended nearest it just before, and the shooter is the nearest unit on that weapon's side when it was fired.

It's right for most missile and bomb kills. Crashes show as "cause unknown", and gun kills in a crowded fight can go to the wrong pilot.

## Sharing

The repo holds no game files, so it's safe to share or host: everyone reads their own copy of the game. Settings, squadron marks, drawings and plans are kept per browser.

## Files

| File | |
| --- | --- |
| `server.py` | Serves the page; lists recordings and custom missions |
| `acmi.js` | Reads Tacview recordings |
| `unity.js`, `game.js` | Read the maps, unit names and missions from the game's files |
| `wire.js`, `looks.js` | Draw the ground, grid and targets; the looks |
| `app.js` | The map, units, timeline and panels |
| `tools.js`, `plan.js`, `tour.js` | The tools, planning, the tour |
| `emblems.js`, `emblems/` | The factions' and makers' marks: one-colour SVGs, tinted by each look |
| `tools/make_demo.py` | Writes the demo recording, `samples/demo-glass-anvil.zip.acmi` |

## Not yet

- Live view of a game as it's played.
- Bridges as targets (the game draws them as part of the terrain).
- A player who leaves a server mid-flight is counted as shot down.

## Licence

MIT, see `LICENSE`. MapLibre and the fonts in `vendor/` keep their own licences.

Built with AI help: the code was written with Claude Code, with a human directing the work and testing it against real recordings.

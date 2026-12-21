# After Action

Replay your **Nuclear Option** flights on the game's own map, and plan new ones.

Every aircraft, ship, vehicle and weapon, with trails, altitude stalks, a timeline of every kill, who shot whom and a debrief. Separetly, there's a planning mode lays out a mission or a blank map with units you place, saved to a file to share.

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
- **See it your way:** nine looks (**M**), two of them the sides' own (the BDF's command net, and PALA's Kramenka software: a plan briefed for a side opens in its look, which VIEW lets you change or turn off, and REPLAYS IN THEIR SIDE'S LOOK does the same for a player's own recordings), three ground styles (**G**: contours, wireframe, the game's map picture), and the game's own map grid. In the 2D looks the contours are for reading heights: every fifth is thicker and labelled, with a key in the corner.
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

**Tools:** Z select (a click picks a unit, else the arrow, line or zone under it; Shift + click only ever takes units) · S measure · P lines · A arrows · Y zones · I range rings · E radar ranges · B briefing · Delete removes the picked drawing · X clears all (press twice).

Most of these are buttons too: **VIEW** in the bar holds the on/off switches.

## Planning

**PLAN** (or **J**), then start from:

- **one of the game's missions:** its units where they start, plus its objectives and airbases;
- **a custom mission:** yours from the mission editor or the Workshop, found by the server, or any mission `.json` you open or drop on the page;
- **a blank map.**

Then **+ PLACE** units: pick a side, a type (every aircraft, vehicle and ship in the game, or an **unknown** air, ground or sea contact, marked with a ?), height and heading. Click a unit to edit it, drag it to move it, Delete to remove it. All the tools work on a plan.

A plan runs in **steps**, like a briefing. **+ STEP** adds one after the step you're on, with every unit where it stands; drag units to where they go next (a moved unit turns to face the way it went) and give the step a title. **▶**, Space or **.** moves on to the next step, the units travelling there (turning onto their way first, and to the heading they're given as they arrive); a picked unit shows the way it came to the step on screen, dashed, with a ring in its middle: drag the ring to bend the way (round a SAM, out wide), and double-click it to straighten it; to turn a picked unit, drag the knob just ahead of its nose (or right-drag the unit itself) and it faces the pointer, in 15° steps with Shift; with a group picked (Z, a box or Shift + click), dragging one of it moves them all, and its knob (ahead of the group's middle) or a right-drag on one of it swings the group round its middle as a formation; **,** goes back. A unit placed at a later step appears from that step on; **LAST STEP** on a picked unit, or line, arrow or zone, has it gone after the step on screen.

Steps fall into **phases**: name one at a step and it runs until a later step starts another. The phase and the step's title are captioned over the map, and each phase is marked on the timeline.

**Zones** (**Y**) mark an area, like airspace or a target area: drag a box, drag its corners to reshape it (a side's middle adds a corner), double-click inside to name it, and colour it amber or either side's colour.

Lines, arrows and zones drawn at a step show from that step on. An arrow is as wide as suits its length; click one of its points and **WIDTH** beside the colours makes it wider or narrower there. Radar ranges (**E**) and the briefing's objectives, capture rings and unit routes (**B**) are set step by step too: switched at a step, they stay that way until a later step switches them back.

**FOR BDF** or **FOR PALA** briefs a plan for one side: its units are friendly and the enemy's hostile, as in a player's own recording, and the briefing (B) shows only that side's objectives.

**PRESENT** shows the plan as a briefing from its first step (F11 makes it full screen): just the map, the title, the phase and step captions and how far it has got. Space, → or a presentation clicker steps on (the units travel), ← goes back, Home and End jump to the first and last step, and Esc ends it. Nothing on the map can be picked or moved while it runs.

Plans save as you go. With the server running (`start.bat` or `start.sh`) each is a file in the project's `plans/` folder, its drawings with it, so it outlasts the browser: clearing its data, another browser, another port. The browser keeps a copy too, which is all there is without the server; plans kept only there are moved into `plans/` the next time PLAN opens with the server running. A plan deleted in PLAN goes to `plans/deleted/`.

**EXPORT** writes a `.plan.json` (with your drawings) to share: anyone with After Action and the game opens it with **OPEN A PLAN OR MISSION FILE…** or by dropping it on the page.

Two made-up demos are in `plans/demos/`: **Operation Dust Curtain**, for the BDF, and **Operation Iron Sirocco**, for PALA. Opening one under **DEMOS** starts a plan of your own from it, and the demo stays as it is. They're the only plans git keeps: your own in `plans/` stay out of it.

## How kills are worked out

Nuclear Option's recordings don't say who shot whom: there are no kill events, and a weapon doesn't name its launcher. So After Action works it out:

- a unit that vanishes before the end, and wasn't sitting on the ground, was destroyed;
- the kill goes to the weapon that ended nearest it just before, and the shooter is the nearest unit on that weapon's side when it was fired.

It's right for most missile and bomb kills. Crashes show as "cause unknown", and gun kills in a crowded fight can go to the wrong pilot.

## Sharing

The repo holds no game files, so it's safe to share or host: everyone reads their own copy of the game. Settings, squadron marks, drawings and plans are kept per browser.

Don't commit an old `terrain/` folder if one is lying around (git ignores it): it was built from the game's art by an earlier version.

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

# After Action

A replay screen for **Nuclear Option**. Fly a mission with the game's Tacview recording on, then replay the whole fight here on the game's own map: every aircraft, ship, vehicle and weapon, with altitude stalks, trails, a timeline with every kill marked on it, and who shot whom.

Its looks come from the Briefing Theatre, a companion project, but it stands on its own.

An unofficial fan project. It isn't affiliated with or endorsed by Shockfront Studios. It contains nothing from the game: no art, terrain, models or names. The maps and unit names come from **your own copy of the game**, read in your browser and kept there.

## Run

**You need:** Nuclear Option (from Steam), Python 3.7 or newer, and a current Chrome or Edge (Firefox should work, but has not been tried). Nothing else to install, and nothing from the internet: MapLibre and the fonts are in `vendor/`.

- **Windows:** double-click `start.bat`. It starts the server and opens the page. No Python yet? Get it from [python.org](https://www.python.org/downloads/) (tick *Add python.exe to PATH*) or run `winget install Python.Python.3.12`.
- **Linux, Steam Deck or macOS:** `./start.sh`.
- Or by hand: `python server.py --open`, then http://localhost:8790.

Starting it a second time opens the copy that's already running. If something else has port 8790 it takes the next free one, and says so.

The server only answers to `localhost`, `127.0.0.1` or `[::1]`, and only lists and reads: your recordings and the game's data files, never changing either. It finds the game in any Steam library on Windows, Linux or a Steam Deck (where the recordings sit in the game's Proton folder); `--game "D:/…/Nuclear Option"` if it can't.

**Without Python**, open `index.html` straight from the folder: drop a recording on the page, and pick the game folder with **OPEN**, then **CHOOSE GAME FOLDER…**. Everything works but the list of recordings, and very large unfinished recordings (`.tmp.acmi`), which need the server.

The first time it reads the game takes a little while, a few seconds per map. After that it's kept in the browser, and read again by itself after a game update.

## Recording a flight in Nuclear Option

1. In the game's settings, open the **TACVIEW** tab and turn on **auto-start recording**. You can also start and stop it yourself with the **Tacview Start/Stop Recording** key binding in the controls.
2. Fly. Each flight is saved as `Tacview-….zip.acmi`.
3. Open After Action and pick the recording from the list (**O**).

The list looks in the export folder set in the TACVIEW tab, the game's default folders under `%USERPROFILE%\AppData\LocalLow\Shockfront\NuclearOption`, `Documents\Tacview`, and `samples/` here. For anywhere else:

```
python server.py --recordings "D:/my recordings"
```

You can also drop any `.acmi` file onto the page, with or without the server.

`samples/sample-furball.zip.acmi` is a made-up six-minute fight for trying it out. `python tools/make_sample.py` writes it again.

## Keys

Most keys have a button too. Beside play, **⏮ ⏭** step to the kill before or after (Shift-click: the selected unit's). In the bar, **VIEW** holds the switches (labels, weapons, lock lines, grid letters, roster, tilt, heights, units, demo), each with its state and key, plus framing the fight and hiding everything but the map; it stays open while you flip them. **?** opens the key list. The debrief has its own icon at the foot of the tool pane.

| Key | |
| --- | --- |
| Space | Play / pause |
| ← → | Back / forward 10 s (Shift: 60 s) |
| Q | The **debrief**: every pilot's air and ground kills, aircraft lost, weapons fired, hits and hit rate up to now, by side. It keeps up as the replay plays; click a pilot to select them. Also the icon at the foot of the tool pane |
| , . | Jump to the kill before or after now, landing 4 s ahead so it plays out (Shift: only the selected unit's or pilot's kills and losses), or the ⏮ ⏭ buttons beside play |
| [ ] | Slower / faster (¼× to 64×), or click the speed button to pick one from a list (the look and ground buttons beside it do the same for M and G) |
| Click a unit | Select and follow it (on the map or in the roster): the camera glides onto it, closing in from the whole map. While following, the wheel zooms, and a right-drag (or Ctrl+drag) turns and tilts, about the aircraft itself (the camera turns about it at its height), so it stays in the middle. Dragging or **Esc** lets go of it, without moving the view; **Esc** again drops it. **F** follows it again |
| Home | Frame the whole fight |
| M | Next look (Shift+M: the one before), in order of era: Case File, Retro and Flat (2D: always straight down, heights laid flat), then Tactical, Slab, Colour and Fusion |
| C | The map grid's letters and numbers, on or off (or **VIEW**). They sit where each square's middle line meets the top or left of the screen (or the map's own edge, when it's all in view) and slide as the map turns; past about 45° of turn the letters and numbers swap edges |
| N | Turn the map north (or click the compass by the speed, which turns with the map) |
| D | Demo: the looks take turns by themselves in that order, a new one every 5 s |
| G | The ground: contours, wireframe, or picture |
| V | Heights drawn ×1, ×2 or ×4 |
| Right-click a unit | Mark it as your **squadron** (or unmark it): a player or an AI aircraft, ship or vehicle. On the map, a right-click without moving the camera; in the roster, right-click its row. The card has the same as a button, and **MAKE WINGMAN** |
| T | Tilt on / off (not in the 2D looks). Right-drag tilts and turns freely |
| W | Weapons on / off |
| L | Labels on / off |
| K | Radar lock lines on / off |
| R | Roster on / off |
| U | Metric / imperial |
| O | Open a recording |
| H | Hide everything but the map, for presenting |
| ? | The key list |

**Tools**, from the icon pane down the left of the screen (hover for the name; each shows its key) or the keys. The pointer is a hand over anything that can be clicked, and a crosshair while a tool is in use. Your own marks (the measure, lines, arrows and range rings) are amber, burnt orange on Case File's paper, so they never pass for a road or a side:

| Key | |
| --- | --- |
| B | The mission's briefing: time of day, cloud and wind, the game's own description, the objectives with how each stands at this moment of the replay ("3 OF 8 DESTROYED"; click one to go to it), and the messages the mission can show. Tick what the map draws: objectives, capture rings, the units' set routes, hidden objectives |
| Z | **Select**: drag a box round units to make a group (the map won't pan while it's on; right-drag still turns it). Shift-drag or Shift-click adds to the group or takes away; a plain click picks one unit alone. Each member gets corner marks on the map and a bar in the roster. The group's card gives how many are up and lost, the sides, kills, weapons fired and hits, and what types it holds, with **FRAME** to bring them all into view. The timeline lights up the group's kills and losses, and Shift , . steps through them. Players stay in it through their respawns. Esc lets go |
| S | Measure: click two ends, each a point on the ground or a unit (a unit's end moves with it, so it measures live as the replay plays). Always the distance and bearing. Between two points, their grid references and how long the selected unit takes at its present speed; from a unit to a point, how long that unit takes; between two units, how fast they close or open and how much higher or lower the second is |
| P | Lines and curves: click to add points, Enter or a double-click ends it, Backspace takes the last point back. Drag a point to move it; drag the small ring in the middle of a stretch to bend it there (that adds a point, and the line runs as a smooth curve through them all); double-click a point to remove it. Each shows its length. Kept per recording, in the browser |
| A | Axis: a big arrow for a direction of approach, as on a planning map. Click where it starts, then where it points; it bends like a line (drag the ring in a stretch's middle), widening to a head that points along its last stretch, and reads its bearing by the tail. Its colour is the planning amber or either side's, as the map draws that side in the look (picked from the swatches beside the button while the tool is on; click an arrow's point, then a swatch, to recolour it). In the tilted looks it floats above the highest ground under it, with its outline on the ground beneath. Kept with the lines |
| I | Range rings, 5, 10, 20 and 40 km about the selected unit, dashed amber on a dark edge so they show on any ground |
| E | Radar and visual ranges: radar rings round every radar on the ground and at sea, and round the selected unit with its visual range too |
| Delete | Delete the picked line or arrow: click one of its points with its tool (P or A) to pick it, and it shows a dashed halo. In a plan, with no line picked, the picked unit |
| X | Clear the measure, the lines and the arrows: press twice, since the first press only asks |

Camera sensitivity (turning, tilting and the wheel's zoom) is a slider in the **?** panel; it starts at 70% of MapLibre's usual rate and is remembered.

## How it works

| File | |
| --- | --- |
| `server.py` | Serves the page and lists the recordings in the folders above. It never changes them |
| `acmi.js` | Reads Tacview's open [ACMI 2.x format](https://www.tacview.net/documentation/acmi/), zipped or not, into a track per object |
| `unity.js` | Reads the game's Unity files: textures, meshes, the scene's objects and where they sit, and the settings objects that describe each map |
| `game.js` | Finds the maps and unit names in your game files, builds each map's layers, and keeps them in the browser |
| `looks.js` | The looks, and how each one colours the ground |
| `wire.js` | The raised wireframe, contours, roads, targets, runways and airbases, placed in 3D with the map's own camera |
| `app.js` | The map (MapLibre), the units drawn on a canvas over it, the timeline and panels |
| `tools/make_sample.py` | Writes the sample recording |

**What Nuclear Option writes** (game 0.35, checked against a real recording): positions in degrees near 0°,0° with metres alongside; sides as `Color=Orange` and `Color=Violet`; aircraft by their code names (`Fighter1`, `trainer`, `COIN`: the replay shows the game's own names, FS-12 Revoker and so on, once it has read your game files) with a `Pilot` on every player; airspeed, Mach, height above ground, angle of attack and radar locks with advanced telemetry on; every building on the map, which is why towns show as clusters of dots. It writes **no kill events** and gives **weapons no `Parent`**.

**Who shot whom**, then, is worked out:

- A unit that leaves the recording before it ends was destroyed, unless it was sitting on the ground.
- A parachutist (`pilotDismounted`) is the pilot of the nearest aircraft on their side: that's an ejection.
- A weapon's shooter is its `Parent` if it has one, or else the nearest unit on its side where it first appears.
- The kill goes to the weapon that ended closest to the victim in the 12 seconds before it went, favouring one locked on to it. A missile that cripples an aircraft which falls a few seconds later still counts.

It's a good guess, not a record. The top right says so when kills were worked out this way.

**Respawns:** in a multiplayer game a respawn is a new aircraft under the same pilot name, so After Action follows the **pilot**. The roster has one row per player, which is always the aircraft they're in at that moment, with **LIFE 2/4**. Selecting or following a pilot carries on to their next aircraft when they respawn (the camera goes with them), and scrubbing back returns you to the earlier one. The card gives their life and aircraft lost so far, counts their kills across all their lives, shows when they're back between lives, and has a button for each life that jumps to its spawn.

**Kills on the timeline:** each kill is a tick, blue where your side scored and red where it lost. Your own kills stand taller, and your losses are the brightest. Select a unit or pilot and its kills (in the selected colour) and losses (bright, outlined) stand out while the rest fade back. Those are the ones Shift + , and . step between.

**Debrief (Q):** a scoreboard of every pilot up to the moment you're at: air and ground kills (their own losses aren't counted as kills), aircraft lost, missiles, rockets and bombs fired, how many a kill is put down to, and the hit rate. Rockets are fired in salvos, so a rocket pilot's hit rate reads low.

**What they fired:** a pilot's card (or an AI's) counts the missiles, rockets and bombs they've fired so far, across all their lives, and how many a kill has been put down to by then: **FIRED 24 MISSILES · 8 HIT / 84 ROCKETS · 3 HIT**. Gun kills count under KILLS but not here, since a burst is dozens of rounds. Missiles and bombs can be clicked when nothing else is under the pointer. Their card shows who fired them, what they were locked on to, and once they're done, what they hit (or that no kill is put down to them).

**Losses:** an AI unit that goes down stays in the roster, struck through, for 30 seconds. After that it folds into a **+ N lost** line at the foot of its side. Hover over the line for the losses by type, or click it to list them again. AI that lands and despawns leaves the list after 30 seconds too. Each side's heading counts what's up and what's lost. On the map, an aircraft's wreck is marked for 20 seconds and anything else's for a minute, fading out over the last third of that.

**Unfinished recordings:** the game writes a recording as plain text (`.tmp.acmi`) while you play, and only zips it into the finished `.zip.acmi` when the game closes properly. If you quit hard (Alt+F4, a crash), or the game is still running, the `.tmp.acmi` is all there is. The picker lists it marked **UNFINISHED**, and it opens like any other recording, as far as the game got to write it. These files are large: two hours is about 600 MB, which takes about 40 seconds to open and roughly 1.1 GB of the browser's memory. So they're read in pieces as they arrive, rather than as one string, and each frame only looks at what's in the recording at that moment.

**Squadron and wingman:** right-click a player (on the map or in the roster) to mark them as your squadron. They're drawn in the squadron's colour in every recording they turn up in, whichever aircraft they fly. Each look works out its own squadron colour, as far as it can be from both sides and the selected colour, and furthest of all from the enemy's. **MAKE WINGMAN** on a player's card keeps a line from you to them, showing range, bearing, closing or opening speed and the height between you, for as long as you're both up, through respawns. The squadron and wingman are kept by name in the browser.
AI units can be squadron mates and wingmen too. They have no name that carries from one recording to the next, so an AI is kept for its own recording only: marked again whenever that recording is opened, but not in others.

**Sides:** the pilot who made the recording is **you**, in all their lives. Your side is drawn blue and the other red, the way a briefing screen would, and the roster puts yours first.

## Maps and names

The maps are the game's own, so they come from **your own copy of Nuclear Option**, read by the browser and kept in its storage on your computer. Nothing from the game is in this repo, and nothing is sent anywhere.

- **With the server**, it finds the game in your Steam library by itself (`--game "D:/…/Nuclear Option"` if it's somewhere unusual).
- **Without it**, or with the game elsewhere: **Open** (O), then **Choose game folder…**, and pick the `Nuclear Option` folder (in Steam: right-click the game, Manage, Browse local files). The browser may ask whether to "upload" the folder: that only means let this page read it, and it stays on your computer.

The first time takes a few seconds per map. After that it comes from the browser's storage, and is made again by itself when a game update changes the files.

**How it finds the maps:** the way the game does. Every level with a `MapSettings` gives the map's size, its name and the key a recording names it by (`Theater=NuclearOption.Terrain1` is Heartland), its map-screen picture, water depth and ground colour. So it finds all three of today's maps (Heartland, Inverno, Ignus Archipelago) and should find any new or custom map made the same way.

**The ground, three ways** (G changes it):

- **CONTOURS**, the default: the terrain's real heights as raised contour lines, the map grid lying on the same raised ground. The heights come from the meshes the game draws the ground with (a 1024-point grid per map, a fraction of a second to make). Aircraft fly at their real height above the sea over it, with a stalk down to the ground beneath them; in the recordings so far the grid's ground is within about 6 m of the height above ground the game records.
  The detail (and the contour spacing) is set by the zoom alone, not by tilting or turning the camera: the spacing comes from the land near the middle of the screen, and stays put while it still gives a sensible number of lines. Tilted toward the horizon, the lines thin out with distance (half the detail, then a quarter) and stop well before it; the 1 km squares keep to the middle, the 10 km ones go further.
  In the flat looks contours make a topographic map: Case File reads like one.
- **WIREFRAME**: the heights as a raised mesh instead: no contours, but every rise and dip the height grid holds, even ones smaller than the contour spacing, and the classic holo-table look.
- **PICTURE**: the map-screen picture, coloured by the look, laid over the real heights (MapLibre's own 3D terrain, fed from the same height grid, nothing fetched), with faint contours.

(A combined wireframe + contours used to be the default. Once the grid was drawn on the raised ground, the mesh under the contours added little but clutter, so it went; a saved choice of it now opens as contours.)

On all three: the coast, the roads (wide and bright, on a dark edge, so they never read as contours), the sea lanes, the targets, runways and airbases, and **the game's own map grid**: 10 km squares lettered A, B, C... from the north and numbered 0, 1, 2... from the west, counted from 80 km out from the map's centre, each split into 1 km squares (sub-rows a to j, sub-columns 0 to 9). Far out the big squares are labelled, close in the small ones, as in the game. The pointer's grid reference shows at the bottom right ("Da75") and a selected unit's on its card. Checked against the game's map of Inverno, where the coast crosses the grid within 40 m of where the game shows it. Heartland and Ignus use the same grid, as far as the game's files show; not yet checked against the game's map.

**Contours** are spaced by what's in view: every 10, 20, 25, 50, 100, 200, 250 or 500 m, whichever gives about 20 lines across most of the land in view (a lone peak doesn't thin them all), with every fifth line heavier. The status line says which.

**Targets**, from the buildings placed in each level, each with its own mark and named when you're close: factories, radar stations, vehicle depots, munitions bunkers, fuel (storage tanks, the refinery), Baftan Dam, and one-offs such as the Orbital Rocket. An airbase's own hangars, shelters, helipads and tower aren't marked: the airbase stands for them. Labels never print over each other: airbases come first, and several targets of one kind close together share a label.

**What PICTURE builds:** four layers per map at up to 4096 px: the map picture's brightness, the water's depth, where the land is, and the ground's colour (from the terrain's own colour tiles where it has them). Each look colours those, which is why changing look takes a moment rather than a rebuild.

**Unit names:** every unit, weapon and building definition in the game, 247 of them, so `Fighter1` shows as **FS-12 Revoker** and `PatrolBoat1` as **Surf Class Patrol Boat**, on the map, in the roster, the kill feed and the card.

**How it lines up:** the game writes positions as metres from the map's centre, and as degrees at 111,319.5 m each. The ground covers the map's size, centred on 0,0 with north up. Checked against the buildings in a real Heartland recording, which land on the towns in the picture.

## The demo

**DEMO** in the recordings list opens a made-up four-minute fight on Heartland: two FS-12 Revokers against two KR-67 Ifrits (a missile kill, a missile decoyed by flares, a guns kill), two A-19 Brawlers against a SAM position (one shot down, its pilot ejects), and an EW-25 Medusa orbiting. Nothing in it happened and no one's recording is in it: `demo/make_demo.py` writes it, so it can be changed and written again. The map under it still comes from your own copy of the game.

## The tour

The first time a recording opens, a short tour boxes each control in turn with a note on what it does (NEXT, BACK, SKIP, or Enter, the arrow keys and Esc). **TAKE THE TOUR** in the help panel (?) runs it again.

## Planning

**PLAN** (or **J**) plans a fight before it's flown. Start from any of the game's missions, which puts every unit where the mission starts it (their side, type, height and heading, read from the mission file) with its objectives, airbases and routes, or from a blank map. The plan is drawn like a replay with nothing moving, so the looks, ground modes, grid, card, roster and every tool work on it: measure, lines, arrows, range rings, radar and visual ranges, the briefing.

The panel along the top edits units:

- **+ PLACE**, then click the map to put down a unit; it stays on until Esc.
- The side (**violet**, **orange** or **unknown**), the **type** (every aircraft, helicopter, vehicle and ship in the game, by its own name), the **height** above the ground for anything that flies, and the **heading** (or **⟲ ⟳** for 15°).
- Pick a unit to edit it the same way, give it a **callsign**, or **DELETE** it (or the Delete key). Drag a unit to move it (the pointer turns to a hand over one), with PLACE on or off and with the select tool; it stays under the pointer at its height. Units' labels show from closer in, as ground units' do in a replay, so a zoomed-out plan stays readable.

**Custom missions** are listed too, under CUSTOM MISSIONS: the server looks for the mission editor's files in the game's save folder (`AppData/LocalLow/Shockfront/NuclearOption`, in a Missions folder) and for Steam Workshop missions in the game's Workshop folder. A mission kept anywhere else, or one sent to you, opens with **OPEN A PLAN OR MISSION FILE…** or by dropping its `.json` on the page. Its units, objectives and briefing come in the same way as the game's own missions.

Plans are saved in the browser as you go, listed under **YOUR PLANS** next time. **EXPORT** saves one to a `.plan.json` file with its drawings, to keep or share; whoever has After Action and the game opens it with **IMPORT A PLAN FILE…** or by dropping it on the page, and sees the same plan on their own copy of the map. **EXIT** goes back to the recordings.

## Missions

The game's own missions are in its files too, and a recording names its mission (its title is the mission's name), so a replay of one of them gets its briefing (**B**) and its marks on the map, from your copy of the game like the maps:

- **Objectives** as diamond brackets on their targets, following the units they're about and fading when they're destroyed, with the ring a unit has to reach where there is one. An objective repeated across a mission's phases is shown once with all its targets; the ones the game keeps hidden are left out unless you ask for them.
- **Airbases' capture rings**, dashed, in the colour of the side holding them at the start.
- **Routes** the mission gives its units (off at first: busy on big missions).

Each placed unit is matched to the recording by where it starts (within 120 m; every start in "05. Furball" matched to the metre). Workshop missions aren't on disk where After Action can read them, so their recordings have no briefing.

**Radar and visual ranges** come from the game's own table of units (`UnitValues`, game version 0.30.2 at the time of writing): an FS-12 Revoker's radar reaches 40 km and its pilot sees 10 km. Units with no radar get no radar ring.

## Looks

Seven, changed with **M** (or by themselves, with **D**), after the Briefing Theatre's styles. Each sets the ground's colours, the screen's colours and type, the sides' colours, the aircraft symbol, the tilt and the screen effects (scanlines, grain, vignette).

**Wing ribbons:** in the four tilted looks (Tactical, Slab, Fusion, Colour) an aircraft's trail is a ribbon as wide as its arrow, laid across the wings from the recorded roll: flat with the wings level, edge-on in a hard bank, twisting through a roll, and fainter where its underside faces you. The arrow is laid in 3D the same way, so it banks with its ribbon: one wing up, the other down. The flat looks keep plain trails.

**Aircraft sizes:** the game sorts its aircraft by the hangar they spawn from, and its own table of units (read from your game files) gives each one's size. The small ones (Cricket, Compass, Chicane, Revoker, Vortex, 16 to 20 m) are drawn as usual. The medium ones (Ifrit, Medusa, 24 to 27 m) are a touch bigger, with no other mark. The large ones (the SFB-81 Darkreach bomber and the VL-49 Tarantula transport, 37 m and more) are half as big again, with a heavy's mark: a second outline around a filled arrow, or a second head behind a line arrow. Wing ribbons are as wide as their arrow. Without the game files every aircraft is drawn the same.

**Players and AI:** players are drawn in the look's side colours; AI units in a muted shade of them, faded toward the background but never below a readable contrast, so the few players stand out among hundreds of AI vehicles. A player's missiles, gunfire and parachutes go with them, and players' rows in the roster are in their colour. **The selected unit** has the look's own accent colour (yellow, mint, or magenta ink on the Case File's paper): its icon, trail and label glow in it, it's drawn over everything else, and its roster row and card are marked with it.

| Look | |
| --- | --- |
| TACTICAL | Tilted holo table: cyan on navy, crimson against pale blue |
| SLAB | Tilted relief in steel, with ember for the enemy |
| FLAT | Top-down, slate and warm sand |
| RETRO | A CRT chart terminal in blue, with scanlines |
| FUSION | A sensor picture of the ground, greyed and green, with hard red for hostiles |
| CASEFILE | A photocopied map on a desk, coloured pencil and typewriter |
| COLOUR | The ground in its own colours |

Without the game's files, every look still works on a 10 km grid.

## Offline

Everything runs from this folder: MapLibre and the fonts are in `vendor/`. Nothing needs the internet.

## Not yet

- **The Theatre's moving effects**: its depth-of-field blur, lens flare and style-change wipe.
- **Live view**, following a game as it's played (for example from the NOTacMap mod).
- **Bridges** as targets: the game draws them as part of the terrain, not as buildings of their own.
- In multiplayer, every player carries a `Pilot`; "you" is the one matching the recording's `Author`. A player who swaps aircraft at spawn isn't counted as shot down, but one who leaves the server mid-flight still would be.

## Sharing

All of this repo can be shared or hosted: it holds no game files. Anyone opening it reads their own copy of the game in their own browser. What it builds from the game stays in that browser's storage. Squadron marks, the look and your drawings are kept per browser too, so each person starts with their own.

Earlier versions made the ground with a Python script (`tools/extract_terrain.py`, into `terrain/`). The browser does that now. If an old `terrain/` folder is still here, it's made from the game's art: delete it, or at least never commit it (git ignores it).

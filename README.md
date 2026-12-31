# After Action

Replay your **Nuclear Option** flights on the game's own map, and plan new ones.

![A replay: a 250 kt nuclear blast spreading over the Heartland map as a glowing honeycomb dome, with a card for the jet that dropped it and the kills marked on the timeline](docs/replay.jpg)

An unofficial fan project, not affiliated with Shockfront Studios. Simple contour and wireframe maps are built in. The game's own pictures, roads and missions are only ever read from **your own copy**, in your browser: its "upload" prompt just means letting the page read the folder.

This is AI slop at its finest by the way, it's really something I made for my own amusement.

## Start

**In your browser, nothing to install: [map.skyeaterstudio.com](https://map.skyeaterstudio.com/).** Press **TRY THE DEMO**, open a recording or make a plan: the maps are built in. Choose your game folder once, if you like, to add roads, runways, the PICTURE ground and the game's missions. In Chrome or Edge, **REPLAY FOLDER** remembers where your recordings are and lists them each time. Making missions? Add the folder they're in under **PLAN**.

**Or on your own computer**, where it finds the game and your flights by itself:

1. **Get it.** On Windows, the `windows` zip from [Releases](https://github.com/blankvoid/nuclear-option-after-action/releases) needs nothing else, if there is one. Otherwise **Code → Download ZIP** here, and have [Python](https://www.python.org/downloads/) 3.7 or newer (on Windows, tick *Add python.exe to PATH*).
2. **Unzip it and run it.** Windows: double-click `start.bat`. Linux, Steam Deck, macOS: `./start.sh`. It opens in your browser (Chrome, Edge or Firefox).
3. **Press TRY THE DEMO**, or pick one of your flights.

The recordings (**O**) are listed by day, a mission flown several times that day folded into one row. Find one by name or date, the words in any order (`cold front 28 dec`), then **↓** and **Enter**: after watching one, **O**, **↓**, **Enter** opens the flight before it. Each says its map, how long it ran and, by its colour, your side; your kills and losses are added once you've opened it. **☆** keeps one at the top.

To have flights to pick: in the game's settings, **TACVIEW** tab, turn on **auto-start recording**, then fly.

A short tour runs the first time. **?** has help for whatever you're doing.

## What it does

- **Replay:** play, scrub, jump kill to kill, click a unit to follow it. Kill feed, a card per unit, and a debrief scoreboard (**Q**). Pick a jet to see everything it has locked (in brackets) and which enemies have it locked (in diamonds).
- Click a missile or bomb for its name and what kind it is (AAM-29 Scythe, RADAR).
- **Plan** (**J**): put units on a map and step them through a mission, nuclear strikes included.
- **Brief it:** press **PRESENT** and your plan plays as a proper briefing ([more below](#plan-it-then-present-it)).
- **Draw and measure:** lines, arrows, zones, range rings, from the icons on the left.
- **See what they see:** radar (**E**) shades the ground the picked unit's radar covers, with gaps where hills or the horizon hide anything flying lower than about 100 m. A dotted ring is how far its eyes reach, and a line goes to everything it's finding. Everyone else's stays faint.
- **Only what your side saw:** in **VIEW**. The enemy's units appear only once your side could have spotted them ([more below](#only-what-your-side-saw)).
- **An ending:** play a replay to its end and it closes in the look's own way, with what each side lost. It stays up till you click or press a key, and **VIEW** turns it off.
- **Bookmarks:** **/** marks a moment with a note; Page Up and Page Down step between them.
- **SHARE:** save a picture or a video of the map, without the panels. For a plan, print a page per squadron too.
- **Make it yours:** nine looks (**M**), three grounds (**G**), and **VIEW** for what's shown. Right-click a player to mark them as your squadron.

## What it looks like

### Plan it, then present it

Place units, draw the arrows and zones, add a step, move things. Then **PRESENT**:

- **It makes an entrance.** Each look opens its own way: Retro boots up, Casefile gets inked by hand, Colour does the corporate slideshow.
- **Click, Space or →** for the next step. Units fly to where they're going.
- **The camera helps.** If something new turns up off screen, it pulls back to show it, then returns to where you were. Pick a squadron and it follows them.
- **Brief both sides from one plan.** Mark things as BDF only, PALA only or just for you. Choose **FOR BDF** or **FOR PALA** and the other side's come off the map while you work; **ALL SIDES** shows everything. **EXPORT** can save a file for one side, with the other side's things left out of it.
- **Highlight objectives, step by step.** Pick them in the mission briefing (**B**) or on the map and press **HIGHLIGHT AT STEP**: they stand out there and the others fade. Untick **OBJECTIVES** to show only those. When presenting, the camera goes out to any that are off the screen, unless the step has a view of its own. Embeds show them too, for custom missions.
- **Objectives beside the notes.** When presenting, the box with a step's notes lists the objectives the step highlights, or else those attached to its phase. Both stay open if there's room. If not, the box opens with the notes and goes over to the objectives once there's been time to read them. Click a heading to open or fold either. It's in embeds, videos and pictures too, and **NOTES** puts it away.
- **Look round at the end.** After the end card, a click opens a free look, in embeds too: every unit your side can see, wherever it was last, with lists of the squadrons and objectives. Click one to pick it out; an objective brings up the drawings of the steps that highlight it. To bring up a phase's too, pick the objective in the briefing (**B**) at one of its steps and press **ATTACH TO PHASE**. Nothing can be changed there.
- **Send it as a link.** **EXPORT** → **COPY A LINK** puts the whole plan inside a web address: whoever opens it goes straight to your plan. Best for small briefings; for a big one, send the file.
- **Put it on your squadron's site.** **COPY EMBED CODE** gives you a snippet to paste into a web page: once started, the briefing plays by itself, and a click skips ahead. At the end the buttons come up, to step through it again and look round the map. No game needed.
- **Record it** from **SHARE**: let it play by itself, or step through at your own pace.

**[The planning guide](docs/PLANNING.md)** has the rest.

| Planning | Presenting |
| :---: | :---: |
| [![A plan being edited: jets sweeping into a hostile zone](docs/plan.jpg)](docs/plan.jpg) | [![The same plan being presented, at its assault phase](docs/present.jpg)](docs/present.jpg) |

### Same fight, different looks

The same nuclear blast in four of the nine; **M** steps through them.

| Fusion | Casefile |
| :---: | :---: |
| [![The Fusion look: the same blast as a cloud of green scanner points](docs/look-fusion.jpg)](docs/look-fusion.jpg) | [![The Casefile look: the same blast as a red pencil spiral on old paper, each ring marked with its time](docs/look-casefile.jpg)](docs/look-casefile.jpg) |
| **Colour** | **Retro** |
| [![The Colour look: the same blast as a glassy bubble over a light map](docs/look-colour.jpg)](docs/look-colour.jpg) | [![The Retro look: the same blast in chunky pixels on a blue chart](docs/look-retro.jpg)](docs/look-retro.jpg) |

### Ships and vehicles

Ships are sized by class and point where they're heading; vehicles show what they are. Each look draws them its own way.

| Ships (Tactical) | Vehicles at an airbase (Casefile) |
| :---: | :---: |
| [![A carrier and its escorts firing missiles, the carrier much the biggest](docs/ships.jpg)](docs/ships.jpg) | [![Tanks, air defence, artillery and trucks round an airbase, with its hangars and factory](docs/vehicles.jpg)](docs/vehicles.jpg) |

The replays are real flights, with the pilot renamed. The plan is one of the two demos under **PLAN**; **TRY THE DEMO** has a short flight to start with.

## Keys

The ones worth knowing; **?** lists them all.

| Key | |
| --- | --- |
| Space | Play / pause |
| ← → | Back / forward 10 s (Shift: 60 s); in a briefing, a step |
| , . | Previous / next kill |
| Click · Esc | Follow a unit · let go |
| End | In a game still being played: back to live |
| Home | Frame the whole fight |
| Q · / | Debrief · bookmark this moment |
| O · J | Open a recording · plan |
| H | Hide everything but the map |
| Ctrl+Z | Undo, for plans and drawings |

## Watching a game as it's played

While the game is recording, its recording is at the top of the list, marked **LIVE NOW**. Open it and the map keeps up, a second or two behind. Go back over something whenever you like; **LIVE** (or **End**) returns to now. Kills appear a moment after they happen and can change for the next half minute, as more of the fight comes in.

The recording has every unit your game knows of, whether or not your side has spotted it. So keep this for solo games, co-op and spectating: against other players it's cheating. Showing [only what your side saw](#only-what-your-side-saw) doesn't change that: the rest is still in the file, a click away.

### Only what your side saw

**VIEW** → **ONLY WHAT MY SIDE SAW** hides the enemy's units until your side could have spotted them, in a replay or live. A live game opens with it on: turn it off and it's off for that game only. One that's lost is left as an outline where it was last known. The unit list, kill feed, timeline, cards and debrief keep to it too.

It's an estimate, and says so by the title: the recording doesn't say who had spotted what. It's worked out from the game's own figures for each unit's radar, eyes and stealth, where everyone was, and the hills between them. It can't know about jamming, trees and buildings in the way, or what a jet carries under its wings. If you joined a game partway, what your side had found before that isn't known either, until someone locks it.

## If something's wrong

- **It can't find the game:** press **REPLAY → CHOOSE GAME FOLDER…**, or start it with `python server.py --open --game "D:/…/Nuclear Option"`.
- **Recordings somewhere unusual:** `--recordings "D:/my recordings"`.
- **Other games' recordings** (DCS keeps its in the same `Documents\Tacview` folder) are folded away at the bottom of the list. They play, on a plain grid.
- **No Python, and no Windows zip:** open `index.html` itself, drop a recording on it and choose the game folder. Everything works but the recordings list, plans saved as files, and huge unfinished recordings.
- **Windows warns about the download:** it isn't signed. **More info → Run anyway**, if you trust it.
- **Updating:** copy your `plans/` folder into the new version's. If you forget, the **PLAN** list offers back the plans your browser still has.
- **"Another copy is running":** close the other one's window first. Settings and the browser's copies of plans go with the port, so a second copy starts without them.
- **Anything else:** **?** → **SETTINGS** → **COPY DETAILS**, and paste it into an [issue](https://github.com/blankvoid/nuclear-option-after-action/issues). It has no names, files or folders in it.

The server only answers on this computer. It reads the game's files and recordings and never changes them; all it writes is your plans. The first start reads the game's maps (a few seconds each), then keeps them in the browser.

## How kills are worked out

Nuclear Option's recordings don't say who shot whom: there are no kill events, and a weapon doesn't name its launcher. So After Action works it out:

- a unit that vanishes before the end, and wasn't sitting on the ground, was destroyed;
- the kill goes to the weapon that ended nearest it just before, and the shooter is the nearest unit on that weapon's side when it was fired.

A nuclear blast gets whatever goes just as its shock wave arrives, however far out: in the recordings checked, nearly everything a blast destroys goes within a quarter of a second of that. (Unless another weapon hit it square on.)

An aircraft that limps off and goes down later goes to the last enemy to hit it in the two minutes before (the feed says HIT 31 S BEFORE), unless it landed in between. Failing that, it goes to whoever's gunfire was passing within 20 m in the last 30 seconds, marked LIKELY.

It's right for most missile and bomb kills. NO HIT SEEN is usually a crash or a pilot bailing out, and gun kills in a crowded fight can go to the wrong pilot.

A mark on an aircraft shows the hit a kill is put down to, as it lands: each look has its own, broken or hollow for a LIKELY one. If the hit came well before the loss, it's a small diamond on the timeline when either of the two is picked.

## Nuclear blasts

A recording has how far each explosion has spread, so After Action can tell a nuclear one, work out its yield, and draw its shock wave over the ground it reaches at its true size. Each look has its own way: hexagons lighting up on TACTICAL, a dome on SLAB, grease pencil on CASEFILE. The number under the yield is how far the wave has got. The ground it reached stays marked for a minute, and each blast has a dot on the timeline (click it to go there). A warhead shot down before it goes off isn't marked.

The ring is how far the wave goes, not how far it kills: the recording doesn't say how much damage it does on the way.

## Putting it on a website

[map.skyeaterstudio.com](https://map.skyeaterstudio.com/) is this repo on GitHub Pages. For your own, it's plain files, so any web host will do: fork it, delete `CNAME`, then **Settings → Pages → Deploy from a branch**. `server.py` isn't needed.

A website can't look round your computer, so each visitor gets the built-in maps, can choose their game folder once for the full ones (then kept in their browser) and, picks their replay folder. Chrome and Edge remember it; Firefox and Safari can't, so there the list is remembered, copies are kept of the flights you've opened (up to 500 MB, starred ones last to go), and opening any other asks for the folder again, once a visit, and keeps plans in the browser or exports them. It all runs in their own browser, so there's no server to look after.

## Sharing

The repo has none of the game's files, pictures or models: everyone reads their own copy of the game. The one exception is `maps/`, for briefings embedded in web pages: simplified ground heights, the outlines of the platforms off Inverno's coast and two islets off Ignus, the size of the domes on them and the lines of three big bridges, airbase names and places, and unit names, sizes and ranges. Settings, squadron marks, drawings and plans are kept per browser.

## Files

| File | |
| --- | --- |
| `server.py` | Serves the page; lists recordings and custom missions |
| `js/acmi.js` | Reads Tacview recordings |
| `js/embed.js`, `maps/` | A briefing in somebody else's web page, and the simplified maps it's drawn on (`tools/make_maps.js` makes them) |
| `js/unity.js`, `js/game.js` | Read the maps, unit names and missions from the game's files |
| `looks/` | The looks, a file each: colours, shapes, hits, blasts, opening and closing. [Making one](docs/LOOKS.md) |
| `js/looks.js` | Gathers the looks, and paints the ground in their colours |
| `js/towns.js` | Finds the towns, where the roads are thick, and the water; names the towns that have a name |
| `js/wire.js`, `js/lines.js` | Draw the ground, grid and targets; its lines on the graphics card |
| `js/blasts.js` | Finds nuclear blasts, and draws them each look's way |
| `js/sky.js` | The weather over the map: cloud and lightning, from the mission's file |
| `js/ships.js` | How big each ship is drawn, and what the looks draw them with |
| `js/ground.js` | The four kinds of vehicle, and what the looks draw them with |
| `js/app.js` | The map, units, timeline and panels |
| `js/tools.js`, `js/plan.js`, `js/tour.js` | The tools, planning, the tour |
| `js/opening.js` | Runs a look's opening when a briefing is presented, and its closing when a replay has played to its end |
| `js/flights.js` | What's known of each recording without opening it: its map, length and side, skimmed from the file's two ends, your score once it's been opened, and your stars |
| `js/loading.js` | The box that says what's still loading, in each look's own words (`wait` in its file) |
| `js/lists.js` | Finding things in the lists of recordings and plans: by name or date, and with the keyboard |
| `js/replays.js`, `js/missions.js` | The recordings folder a website remembers, and the folders of missions you add |
| `js/store.js` | Keeps settings and plans in the browser |
| `js/emblems.js`, `emblems/` | The factions' and makers' marks: one-colour SVGs, tinted by each look |
| `docs/PLANNING.md` | The planning guide |
| `tools/make_release.py` | Packs the Windows zip, with its own Python (a `v…` tag on GitHub runs it) |
| `js/sight.js`, `js/sight-table.js` | What a side could have seen, and the game's figures it's worked out from (`tools/make_sight.js` makes the table: run it again after a game update) |
| `tools/play_live.py` | Writes an old recording out again at the speed it happened, to try live view without the game |
| `tools/make_demo.py` | Writes the demo recording, `samples/demo-glass-anvil.zip.acmi` |

## Not yet

- Live view on the website (it needs the local server).
- Bridges as targets (the game draws them as part of the terrain).
- A player who leaves a server mid-flight is counted as shot down.

## Licence

MIT, see `LICENSE`. MapLibre and the fonts in `vendor/` keep their own licences.

Built with AI help: the code was written with Claude Code, with a human directing the work and testing it against real recordings.

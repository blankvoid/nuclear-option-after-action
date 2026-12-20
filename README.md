# After Action

A replay screen for **Nuclear Option**. Fly a mission with the game's Tacview recording on, then replay the whole fight here on a tilted holo table: every aircraft, ship, vehicle and weapon, with altitude stalks, trails, a timeline with every kill marked on it, and who shot whom.

It shares its looks with the [Briefing Theatre](../briefing-map/theatre), but it's its own project.

An unofficial fan project. It isn't affiliated with or endorsed by Shockfront Studios. It contains nothing from the game: no art, terrain, models or names. It only reads the recordings your own copy of the game writes.

## Run

```
python server.py --open
```

Then open http://localhost:8790. Only the Python standard library is used, and the server only answers to `localhost`, `127.0.0.1` or `[::1]`.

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

| Key | |
| --- | --- |
| Space | Play / pause |
| ← → | Back / forward 10 s (Shift: 60 s) |
| [ ] | Slower / faster (¼× to 64×) |
| Click a unit | Select it. **F** follows it, **Esc** lets go |
| Home | Frame the whole fight |
| T | Tilt on / off. Right-drag tilts and turns freely |
| W | Weapons on / off |
| L | Labels on / off |
| K | Radar lock lines on / off |
| R | Roster on / off |
| U | Metric / imperial |
| O | Open a recording |
| H | Hide everything but the map, for presenting |
| ? | The key list |

## How it works

| File | |
| --- | --- |
| `server.py` | Serves the page and lists the recordings in the folders above. It never changes them |
| `acmi.js` | Reads Tacview's open [ACMI 2.x format](https://www.tacview.net/documentation/acmi/), zipped or not, into a track per object |
| `app.js` | The map (MapLibre), the units drawn on a canvas over it, the timeline and panels |
| `tools/make_sample.py` | Writes the sample recording |

**What Nuclear Option writes** (game 0.35, checked against a real recording): positions in degrees near 0°,0° with metres alongside; sides as `Color=Orange` and `Color=Violet`; aircraft by type (`Fighter1`, `trainer`, `COIN`) with a `Pilot` only on the player; airspeed, Mach, height above ground, angle of attack and radar locks with advanced telemetry on; every building on the map, which is why towns show as clusters of dots. It writes **no kill events** and gives **weapons no `Parent`**.

**Who shot whom**, then, is worked out:

- A unit that leaves the recording before it ends was destroyed, unless it was sitting on the ground.
- A parachutist (`pilotDismounted`) is the pilot of the nearest aircraft on their side: that's an ejection.
- A weapon's shooter is its `Parent` if it has one, or else the nearest unit on its side where it first appears.
- The kill goes to the weapon that ended closest to the victim in the 12 seconds before it went, favouring one locked on to it. A missile that cripples an aircraft which falls a few seconds later still counts.

It's a good guess, not a record. The top right says so when kills were worked out this way.

**Sides:** the aircraft flown by the recording's author is **you**. Your side is drawn blue and the other red, the way a briefing screen would, and the roster puts yours first.

## Terrain

The maps are the game's own, so the terrain comes from **your own copy of Nuclear Option** and stays on your computer: `terrain/` is ignored by git, and nothing from the game is in this repo. Make it once, and again if a game update changes the maps:

```
python -m venv tools/.venv
tools/.venv/Scripts/python -m pip install UnityPy
tools/.venv/Scripts/python tools/extract_terrain.py
```

It takes under half a minute and makes all three maps: Heartland (82 km square), Inverno Highlands (164 km) and the naval map (164 × 82 km). Each has two looks, changed with **M**:

- **HOLO:** the game's own map-screen picture tinted cyan, over a dark sea with the coast glowing
- **COLOUR:** the ground's colours, with the sea and lakes in blue

The replay picks the map from the recording's `Theater`. Without terrain, it falls back to a 10 km grid.

How it lines up: the game writes positions as metres from the map's centre, and as degrees at 111,319.5 m each. The terrain covers the map's size from its `MapSettings`, centred on 0,0 with north up. Checked against the buildings in a real Heartland recording, which land on the towns in the picture.

## Offline

Everything runs from this folder: MapLibre and the fonts are in `vendor/`. Nothing needs the internet.

## Not yet

- **Terrain for other people** without running Python, if this is ever hosted: see the note on sharing below.
- **The Theatre's other looks** (RETRO, FLAT, SLAB…). There's one look so far, TACTICAL's holo table.
- **Live view**, following a game as it's played (for example from the NOTacMap mod).
- Proper names for the game's aircraft types (it writes `Fighter1`, not what the menu calls it).
- In multiplayer, every player carries a `Pilot`; "you" is the one matching the recording's `Author`. A player who swaps aircraft at spawn isn't counted as shot down, but one who leaves the server mid-flight still would be.

## Sharing

Don't commit or publish anything from `terrain/`: it's made from the game's art, which belongs to Shockfront Studios. The extractor is the shareable part: each player makes the terrain from their own copy.

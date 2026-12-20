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

**Who shot whom:** a recording says what was destroyed and when, but not by whom. Like Tacview, it guesses: the weapon that ends near the target as it's destroyed is the one, and the weapon's `Parent` is the shooter.

## Offline

Everything runs from this folder: MapLibre and the fonts are in `vendor/`. Nothing needs the internet.

## Not yet

- **Terrain.** The maps are the game's own, made-up places, so for now the fight is drawn over a 10 km grid. Next is drawing the land from your own copy of the game, kept in a folder git ignores so it never goes in the repo.
- **The Theatre's other looks** (RETRO, FLAT, SLAB…). There's one look so far, TACTICAL's holo table.
- **Live view**, following a game as it's played (for example from the NOTacMap mod).
- The reader was written from the format's documentation and tested on the sample. A real recording from the game may still turn up something it doesn't handle yet.

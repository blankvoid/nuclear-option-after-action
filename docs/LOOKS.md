# Making a look

For anyone adding a look (a theme) to After Action, person or AI agent. It says what a look is made of and where each part lives, so you don't have to read the whole app first. Function and table names are given rather than line numbers, which move: search for them.

## The idea

A look is more than a palette. Each has a place it comes from (a holo table, a CRT, a photocopied case file) and everything on the map is drawn the way that place would draw it. Decide that first, in one sentence, then ask it of each part below: *what would this be, there?*

Four rules:

1. **Never lie about the fight.** Positions, headings, names, counts, times, who hit whom and how far a blast reached are the same in every look. Style the drawing, not the facts. Where a look plays tricks (Carcosa), they're kept to scenery that can't be mistaken for data.
2. **The units come first.** Ground, borders and effects stay quieter than the aircraft. Check with fifty units on the screen, not one.
3. **Don't look like the others.** Put the new arrow, ship and colours next to the existing ones at real size, about 16 px.
4. **The same moment always looks the same.** Anything random comes from a seed (`own()` in `js/blasts.js`), and anything that moves goes by the recording's time, so pausing, winding back and videos all work.

## The parts

Each look is one file in [looks/](../looks), named after its key, with a `<script>` line in `index.html`. The order of those lines is the order of the menu, the M key and the demo. The file makes one call:

```js
Looks.add('slab', {
  name: 'SLAB', air: 'vee', ship: 'open', hit: 'callout',   // its fields: the table below
}, {
  air: { vee: { lines: [], dot: 2.2 } },                     // its drawings, by kind, each under the name its field uses
  ship: ({ outline, line }) => ({ open: { body() {}, draw() {} } }),
  opening: ({ O, veil, full }) => ({ slab: {} }),            // (this one under the look's key)
});
```

The kinds are `air`, `ship`, `vehicle`, `hit`, `mark`, `sky`, `blast`, `dome`, `opening`, `closing`, `phase` and `ending`. A drawing is a plain table, or a function that's handed the tools of the shared file that draws that kind and gives the table back. Take the tools you need by name; they're listed where that file calls `Looks.drawings(...)`. Things only one look uses go in its own file, as RETRO's sprites do.

An `ending` is what's shown at the end of a briefing, under the look's key: `(g, t, P)`, all there within 6 seconds, saying `ENDED` large, with `P.title` and `P.phases` (up to seven, numbered by `P.nos`; of more, the first five, how many more, and the last). `P.facts` is what the plan comes to, pairs like `['TARGETS', '2 AIR · 6 GROUND']`, eight at the most: `facts(g, P, x, y, { w, cols, high, px, key, col, face, a })` sets them out, and `factRows(P, cols)` says how many rows they'll take. `P.whole` has every unit's ways and the drawings, for a look that draws the plan small (SLAB). Everything in it fades by `P.a`. It can return the colour for the line of help under it.

A `closing` is what's shown when a replay has played to its end, over everything: `{ time, still, wait, over(g, t) }`, under the look's key. `wait: [a, b]` is where it stops with everything there to read, till a click; then it goes on from `b`, which must have the same picture, to `time`. A video doesn't wait. `O.S.info.result` has what each side lost. It gives the losses and doesn't say who won, because the recording doesn't. `aar.close()` in the console plays it, and `Opening.hold(4)` stops it 4 seconds in. **VIEW > A CLOSING SCENE AT THE END** turns them off.

One look isn't in the page or the list until it's been found (`js/sign.js`). It's added after the page has loaded, so it says which look it goes `after`, and `Looks.add` puts its drawings into the tables already handed out. A new look also needs a line in `looks/carcosa.css`.

A look can name another's drawing instead of having its own (the chevron is FLAT's, the arrow RETRO's). If a name isn't there, FLAT's is drawn.

The fields, and who draws what they name:

| Field | What it is | Drawn in |
|---|---|---|
| `name`, `era` | the menu's name and the line under it | |
| `pitch`, `bearing`, `flat` | the camera's tilt. `flat: true` looks straight down and lays heights flat | |
| `ink` or `day` | a light screen (paper, or daylight): turns off glows, darkens writing | `css/app.css`, `body.ink`, `body.light` |
| `ui` | the page's colours and type: `bg`, `ui`, `hi`, `dim`, `panel`, `font`, `head` | `styleScreen()` in `js/app.js` |
| `side`, `ai` | the sides' colours for players, and for AI units (left out, they're worked out by fading `side`) | |
| `selected` | the picked unit's colour, unlike any side's | |
| `label` | the font of names on the map. Must start with a weight and a size in px | |
| `fx` | `scan`, `grain`, `vignette`, `bloom`, each 0 to 1 | `css/app.css`; `bloom()` in `js/app.js` |
| `glow`, `edge`, `halo` | a glow round units, or an edge in the screen's colour; how wide a halo names have (px, 3 if left out) | `draw()` in `js/app.js` |
| `terrain` | the ground's colours, for PICTURE (`land`, `sea`, `texture`, `amount`) and for every kind (`coast`, `glow`, `contour`) | `paint()` in `js/looks.js`; `js/wire.js` |
| `grid`, `groundDim`, `road`, `roadEdge`, `frame`, `hex` | the ground's lines, how strong they are, the map's edge, and a lattice (`hex.sea`: over the sea only; `hex.waves`: cloud waves, and `hex.turned`, 0 to 1, how many curl the other way) | `js/wire.js` |
| `called` | what a town is called, if not by its own name: `(name, which)` gives `{ name, there, struck }` | the towns in `js/wire.js`, found by `js/towns.js` |
| `air` | the aircraft's shape | `air`; `aircraft()` in `js/app.js` |
| `heli` | the helicopter's | `heli`; `drawParts()` in `js/app.js` |
| `ribbon` | tilted looks: trails as ribbons this many px either side | `ribbon()` in `js/app.js` |
| `ship` | ships **and** vehicles: the same name for both | `ship`, `js/ships.js`; `vehicle`, `js/ground.js` |
| `hit` | how a hit is marked | `hit`; `hitMarks()` in `js/app.js` |
| `mark` | an objective: what's round each target, its plate, and its number in the briefing | `mark`; `MARKS` in `js/tools.js` |
| `sky` | cloud and lightning, where the mission has them | `sky`, `js/sky.js` |
| `blast` | a nuclear blast: `how`, and its `hot`, `core` and `edge` colours (`word`: the yield's, if `hot` can't be read) | `blast`, `js/blasts.js`; `dome`, for the wave standing over the ground in tilted looks, which the blast asks for with `shell(S, name)` |
| `group`, `faction`, `badge`, `kicker`, `ground` | for a look that belongs to one of the game's sides | |
| `play` | Carcosa only: it changes as the recording plays (and `dark`, once the page behind everything has gone: `body.overdark`), and isn't quite the same once a recording has been watched to its end: it opens in the dark, with a bill (`localStorage['aar.carcosa.nights']`: remove it for a first night again) | the first part of `looks/carcosa.js` |

Two go by the look's own key. One is `phase`, the title a briefing has as a new phase begins: `(g, t, P)`, a function over the map (`P` is described in [opening.js](../js/opening.js)). It must say what has ended as well as what's next, which `words(g, P, x, …)` does, and shrinks a long name to fit. The other is its **opening**, run by [opening.js](../js/opening.js), for when a briefing is presented. Without one it's a plain fade.

### How each drawing is asked for

- **Aircraft** (`air`): `fill` (an outline) or `lines`, in px about 0, 0 with the nose up at -y. Some 16 to 20 px long. In a tilted look it's banked in 3D for you. With a `fill`, a point at x = 0 behind the middle is taken as the notch the ribbon runs into.
- **Helicopters** (`heli`): a list of parts, drawn in turn, in px as above: `{ fill }` or `{ line, width, closed }`, with `hot`, `pale` (the screen's colour) or an `alpha` if wanted. Put the solid one that matters first, as only the first glows. It must show which way it's heading, and not be taken for a jet. An aircraft can have `parts` too, beside its `fill`, which is then only its outline.
- **Ships**: `body(a, b, deck)` gives the outline (`a` half the length, `b` half the width; `deck` is a carrier) and `draw()` draws it. The outline must stay inside that box. Carriers should read as carriers.
- **Vehicles**: one function for all five kinds, from `PARTS`. Hundreds can be on the screen, so each is drawn once and stamped. Keep the parts that stick out in front: they're how the kinds are told apart.
- **Hits**: add lines to `p` and return what else to draw. Handle `likely` (a kill worked out, not recorded): it has to look less certain.
- **Objectives** (`mark`): `corners(c, S)` goes round a target at `S.x`, `S.y`, `S.d` out from it; the unit in the middle has to stay readable. `plate(c, S)` draws the box, `S.w` by `S.h`, the first `S.nw` of it the number's; the writing is put on after, in the colours `num` and `words` ask for. `edge` draws a line on a dark edge.
- **Weather** (`sky`): a flat look is a chart, so it draws no clouds, as nobody knows where they are. It's one function, which marks the ground as high as the mission's cloud: `S.path` is that ground's outline (fill it `'evenodd'`), sizes go in `S.px`, a pixel of the screen, and `S.tile(w, h, draw)` makes a pattern of your own that stays put on the ground. Do it as that kind of map would (RETRO lights cells of its screen, CASEFILE shades in pencil). It's drawn under the names, but keep it light enough to read contours through. The key at the bottom left has the rest, with a sample of the mark; give the function a `say(w)` to word it your own way, as RETRO's does. Lightning lights the screen's edges, as it's nowhere in particular, once as each phase's title comes up while presenting: in `ui.hi`, or the colour a `flash(ui)` gives, or drawn by a `storm(c, S)` (`S.bright` is 0 to 1).
  On a tilted look the function draws one cloud, once, to be stamped: about 0, 0 and 100 px each way. `S.puffs` are its circles, `S.deep(x, y)` how far into it a place is, and `S.dark` whether it's a storm's. Clouds are thinned behind each unit and its name for you.
  Or it can be a table instead, and the cloud's solid. Give it `layers` and `slice(c, S)`, which draws each cut across it with `S.puffs` cut to match (`S.h`: 0 at the base, 1 at the top). A cloud is made big, medium and small: each of the puffs is `[x, y, r, size, up]`, `size` 0, 1 or 2 and `up` how far up itself the cut is (-1 to 1), so carry that into what you draw with (TACTICAL has three sizes of cell). Medium and small clouds gather round the big ones, made of the `size` 1 and 2 lobes alone, so there may be no big lobe. `even: true` has a big cloud's lobes alike instead, for a drawing that gives them shape enough, as PALA's flat planes do; or `solid(c, S)`, which draws all of it, where `S.at(x, y, h)` is a place in it on the picture and `S.back(x, y)` how far off that is. With either go `shadow(c, S)`, on the ground below; `flash(ui)`, the colour (`#rrggbb`) its own shapes light up in when there's lightning (keep clear of the sides' colours and the explosions'), `bolt(c, S)`, its own way of drawing the bolt inside (`S.runs`, the lines it goes along, `[x, y]` each; `S.r`, the cloud's size; `false` for only the light; a forked white one if it doesn't say), and `glow`, how much (0.7 if it doesn't say, so the bolt inside shows; 2 or 3 for thin cloud with no bolt); and `alpha`, how solid it looks. It's drawn again only when the map turns.
- **Blasts**: `S` has everything. `S.at(dx, dy)` puts metres from the burst on the ground, `S.R` is how far the wave has got, `S.left` and `S.going` fade it out. The rim must be at `S.R`. Lay shading on with `S.fill`, which thins itself when blasts overlap.
- **Openings**: `time`, `units: [from, to]`, `unit()`, `ground(g, t)`, `over(g, t)`, 5 to 7.5 seconds. By the end all of the ground has to be showing (`full(g, 1)`). What's on now is `O.S` and the map `O.app`: ask each time, don't keep them. Nothing may flash quickly over much of the screen.

To add something that isn't here, make it a field any look could turn on, not a check for one look's name.

## Order of work

1. Write the sentence, and what each part would be.
2. Copy the nearest look's file (light or dark, flat or tilted), add its line to `index.html`, and change its fields, leaving the drawings out: it can use the old names till it has its own. Get this readable before drawing anything.
3. `air`, `ship` and `vehicle`, `hit`, then `blast`, then the opening.
4. `node --test tests/looks.test.js`, which says which parts are missing.
5. Look at it, as below.
6. The README's looks, if it's going out.

## Checking it

Tests, all quick:

```
node --test tests/*.js
python -m unittest tests.test_server
```

Before publishing, run `python tools/stamp.py`: it puts a version on the address of every script in `index.html`, so nobody's browser mixes this version's files with the last one's. The Python tests fail if it's been forgotten.

`looks.test.js` checks every look has its parts, `ships.test.js` and `ground.test.js` that each draws within its size and differs from the rest.

Then with your own eyes: `python server.py`, open a recording. In the browser's console, `aar` is the way in:

```js
aar.setLook('carcosa', true)          // true: not kept as your choice
aar.state.t = aar.state.rec.start + 600
aar.state.rec.blasts                  // nuclear blasts, with their times (t)
aar.state.rec.kills                   // to find a hit to look at
aar.map.jumpTo({ center: [0, 0], zoom: 12 })
Opening.hold(3)                       // while a briefing opens: stopped 3 seconds in
aar.perf = {}                         // then play: ms per part of a frame, [total, times, worst]
```

What to look at:

- [ ] CONTOURS, WIREFRAME and PICTURE (G). Names readable over all three, on land and sea
- [ ] Zoomed out over the whole map, and close in on an airbase with vehicles
- [ ] A carrier next to a corvette: which is which, and which way they're going
- [ ] Player and AI, both sides, one picked, a squadron picked
- [ ] A certain hit and a likely one
- [ ] A nuclear blast as it goes off, spreading, just after, and a minute later. Several at once
- [ ] A plan as well as a recording, and PRESENT from the start
- [ ] Changing to it and away again (M): nothing of it left behind
- [ ] The console: no errors. Playing: no slower than the other looks

## Things that have caught people out

- The ground's lines are on their own canvas, redrawn only when the camera, look or ground changes. If a look changes its own colours later, call `styleScreen()` and clear `groundSig`.
- PICTURE is painted once for each look, so colours changed after that don't reach it.
- A canvas `shadowBlur` fills small holes. Cut details out with `cut()` from `js/ships.js`, not as real holes.
- Units drawn in pale colours vanish on pale tarmac in PICTURE. Use `edge`.
- A colour that reads on the paper may not on a panel, a yellow wash or the sea. Side colours want a contrast of 3.5 or more, AI units 3.
- The page works offline, with only the fonts in `vendor/fonts`. Anything else needs a fallback in its list.
- Borrow a style, not somebody's artwork: draw your own symbols and write your own words.

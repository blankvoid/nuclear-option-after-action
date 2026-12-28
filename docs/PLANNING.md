# Planning

The short version: **PLAN** (**J**), pick a blank map, **+ PLACE** some units, **+ STEP**, drag them to where they go next, **PRESENT**, then **EXPORT** to share it. A guide in the corner walks you through the first one; **?** → **PLAN** → **SHOW ME HOW** brings it back.

![A plan at its third step](plan.jpg)

The panel shows only what applies: a unit's settings once one is picked, the step controls once there's a second step.

## In full

**PLAN** (**J**) starts from one of the game's missions (its units, objectives and airbases), a custom mission (from the editor or the Workshop, or any mission `.json` dropped on the page), or a blank map. **FOLDER**, beside a custom mission, opens the folder it's saved in (Steam names the Workshop's by number only). **ADD A MISSIONS FOLDER**, under them, lists the missions in any other folder too, on the website as well; add as many as you like. In Chrome and Edge it's read afresh each time, so a mission you've just saved in the editor is up to date. **ADD THE WORKSHOP FOLDER**, on the website, takes a copy instead, as Chrome won't let a page keep a folder in Program Files, where Steam usually is: add it again after getting more. Firefox and Safari take a copy of any folder. Every tool works on a plan. Units keep the names the mission gave them (Supply Convoy 1 to 9 come in as a squadron), and a mod's planes come along under their own names, though without radar ranges, as those come from the game's files.

**Objectives on the map.** Each has a bracket round its targets and a plate with its number, the one it has in the briefing (**B**), and what to do. From far out, or where there's no room, it's the number alone. Over a replay the plate counts what's been destroyed or captured, and fades once it's all done.

**A mission's steps.** A mission made for one side comes in as steps, one each time its objectives change or units arrive: what's new at it is the step's title, units appear when the mission brings them on, and the briefing (**B**) puts that step's objectives first and marks the rest LATER or DONE. It assumes your side meets its objectives in turn, so what you were sent to destroy is gone by the next step. How long you'd take isn't in the file, so where timers are involved the order is a best guess. Bases change hands as they go: where the mission gives one to a side or opens it, or your side was sent to take it, its capture ring turns that side's colour and a plate says so at that step. Enemy units the mission reveals are marked **REVEALED** at that step, and where it changes the time or weather the step's caption says what's new and the briefing has the conditions as they then are (weather runs from clear to 100%, a full storm). The map has cloud to match, with rain under the worst of it, drifting with the wind over a replay; how much is the mission's, but where each cloud is isn't in the file. On the tilted looks the clouds stand at the mission's cloud height, with their shadows on the ground under them. Units are always drawn over them, so one that looks clear of cloud may not have been. A recording doesn't have the weather, so a replay shows what its mission began with. **VIEW**, then **WEATHER**, turns it off. A last step, **May also arrive**, has the units that only turn up if things go otherwise; delete it if you don't want them. **MORE**, then **ONE STEP**, puts the whole mission on one step instead. Missions either side can fly have no set order, so they open on one step. Four of the longer campaign missions (Point Blank, Infiltration, Dustbowl and Breaking the Atoll) open with phases already named, which you can rename or clear like your own.

**Units.** **+ PLACE** a side, a type (anything in the game, buildings too, or an **unknown** contact, marked ?), a height and a heading. Click a unit to edit it; drag it to move it; Delete removes it. To change several at once, double-click one of a squadron (or box units with Shift + drag): the side, type, height and callsign then change them all, and Delete removes them all. A plain height puts them all at it; **+600** or **-200** raises or lowers each from where it is, so a formation keeps its spacing (up and down arrows: 100 m). A callsign for a group is one name, and each unit gets a number after it: BRAVO makes them BRAVO 1, BRAVO 2 and so on.

**Undo.** **Ctrl+Z** takes back the last change, to units, steps, titles or drawings; **Ctrl+Y** (or Ctrl+Shift+Z) puts it back. It goes back up to 100 changes, until you leave the plan or open another.

**Steps.** A plan runs in steps, like a briefing. **+ STEP** copies the step you're on; drag units to where they go next and title it. **▶**, Space or **.** plays on to the next step, **,** goes back. Name a **phase** at a step and it runs until the next one; both are captioned over the map and marked on the timeline. Presenting, stepping on into a new phase first shows its title, with the phase that has just ended (a click goes on from it); its caption says when you're on its LAST STEP, and the count at the top right keeps each phase's steps together, the one you're in underlined. **LAST STEP** ends a unit or drawing after the step on screen; a unit placed at a later step appears from then on.

**Moving and turning.**

- A moved unit turns to face the way it went, and travels there between steps.
- A picked unit's route shows dashed with a ring in its middle: drag the ring to bend the route, double-click it to straighten it.
- Drag the knob ahead of a unit's nose, or right-drag the unit, to turn it (Shift: 15° steps).
- **Shift + drag** boxes units and drawings together, without Z. DELETE, LAST STEP and who sees it then work on all of them; dragging moves the units only.
- A group (a box, or Shift + click) moves together, its knob or a right-drag on one of it swings it round as a formation, and its routes show and bend together.
- Callsigns that share a name before a number (COBRA 1, COBRA 2) make a squadron, on either side. In the unit list each side's squadrons come first, each folded into one row (click it to open it). The **SQUADRONS** list (bottom right, up while presenting too) picks one and follows the middle of it; so do Tab and Shift + Tab, and double-clicking one of its units picks it. F follows a group's middle; Esc stops.
- A picked squadron shows its waypoints: its whole way through the plan, as the path of its middle (the average of its units, as the camera follows), with a waypoint at each step numbered as the step. Steps where it stays put share one (WP 2-4).
- **MORE** has the controls you need less often: DUPLICATE, EXPORT, SET VIEW, AUTO CAMERA, STEP BEFORE (a new step before the one you're on), FLIGHT CARD, LAST STEP and who sees what.
- **FLIGHT CARD** lists a picked squadron's (or unit's) waypoints: grid, distance, heading and height. Give it a speed, and a time at any one waypoint, and it works out the rest, on the map too; squadrons with a speed are compared at the step on screen. No time is counted for waiting. **PRINT…** puts it on a page of its own. **SHARE → PRINT SQUADRON PAGES** makes a page for every squadron at once: a plain map with its way, its waypoints and who else is flying.
- **Ctrl+C** / **Ctrl+V** copies the picked unit or group and puts the copies down at the pointer, from the step on screen; callsigns ending in a number count on.

**Nuclear strikes.** At the end of the unit list, at the game's three yields: 1.5, 20 and 250 kt. **+ PLACE** one at the step it's for. It goes off on the way into that step, just before you get there, drawn each look's own way, and is gone by the next. The ring is how far its wave really goes. Pick it to see how far that is and who's inside, by side; **HGT** is how high it bursts. Like any unit it can be dragged, copied and kept back from a side; unlike one, a click places it on top of what's there. The squadrons' printed pages say where and at which step each goes off.

**Drawings.** Lines, arrows and zones show from the step they're drawn at. Zones (**Y**): drag a box, or pick the circle beside Y and drag one out from its middle; drag corners or the rim to reshape, a circle's middle to move it, double-click to name. A side's colour shows blue for the side the plan is for and red for its enemy, as the units do. The middle mouse button pans the map under any tool. Click an arrow's point and **WIDTH** widens it there. Radar ranges (**E**) and the briefing's layers (**B**) are switched per step too.

**FOR BDF / FOR PALA** briefs a plan for one side: its own units friendly, the briefing showing only its objectives, and the side's own look. A plan from a mission starts for that mission's side.

**Keeping things back.** A picked unit, group or drawing can be **BDF ONLY**, **PALA ONLY** or **PLANNER ONLY**. It stays on your map, tagged, but PRESENT, pictures and videos leave it out unless the plan is for that side (for ALL SIDES, only what everyone sees shows). So one plan briefs both sides: switch FOR and present again. Titles and phases aren't hidden. EXPORT leaves them out of the file too (below).

Or **DUPLICATE** the plan (or **COPY** beside it in the plan list): the copy opens with its units, steps and drawings, and FOR switches it to the other side.

**PRESENT** plays the plan as a briefing: just the map and captions. A click, Space, → or a clicker steps on, ← back, Home / End to the ends, Esc stops. Units glide to each step in about two seconds, slower when you're zoomed in close enough that they'd cross the screen too fast to follow (while planning, steps take under a second). Click again while they're moving and they finish that step at once; the click after goes on to the next, so no step is skipped. Shift + → jumps a step with no movement. Dragging still moves the map. F11 for full screen.

Where a step brings units or drawings that would be off the screen, the camera goes out to show them, then back to the view it had. If it was following a squadron, it goes back to them, though from a long way out only part of the way, so it isn't always swinging in and out. The squadron itself can be off the screen for that moment. A step with its own **SET VIEW** keeps to that instead (unless you're following a squadron), and **MORE → AUTO CAMERA** turns it off for a plan. A step's new drawings are drawn in first, then its new units arrive, each look bringing them in its own way. On a big window the units and the writing are drawn bigger, so the briefing (and a video of it) reads the same on a 4K monitor as on a laptop.

It opens in a way of its own in each look, over five to seven seconds: RETRO's terminal starts up and scans the chart in, FLAT's radar sweeps round, TACTICAL rises off a holo table, SLAB's contours are drawn from the ground up, FUSION resolves out of noise, CASEFILE is inked by hand, COLOUR has a title page whose picture of the map opens out to fill the screen, the BDF logs on to its net, and PALA's has a splash screen. Any key or click skips it, **O** plays it again, and a plan's video starts with it. If your computer is set to show less motion, it's a short fade.

**As a video.** **SHARE → RECORD IT PLAYING BY ITSELF** holds each step a few seconds and stops at the end. **RECORD IT AS YOU STEP THROUGH** waits on each step until you click or press →, and saves when you press Esc. Pick a squadron first and it stays picked in the video, and followed if you were following it.

**Views.** **SET VIEW** keeps the camera for a step: presenting, it moves there with the units (× forgets it). A step without one leaves the camera where it is, and following a squadron overrides them.

**Over a replay.** With a recording open, **OVER REPLAY** beside a plan in the list (**J**) draws its routes and waypoints on the replay, if it's on the same map; a picked unit's card says how far it is from the nearest route its side planned. **VIEW** → **PLAN OVER THE REPLAY** takes it off.

**Coming back.** Close the page with a plan open and it opens there next time, at the same step. **REPLAY** and **PLAN** at the bottom switch between the recording and the plan you have open, each as you left it; click the lit one to choose another. **O** and **J** bring up the two lists from anywhere.

**Saving.** Opening a mission to look at it doesn't make a plan of it: that starts with your first change (the panel says UNCHANGED until then). Plans save as you go, as files in `plans/` named after their titles while the server's running (a copy stays in the browser, which is all there is without it). Deleting one moves it to `plans/deleted/`. **EXPORT** (or **SHARE → EXPORT THE PLAN: FILE, LINK OR EMBED**) writes a `.plan.json` to share, or copies a link, and asks who it's for: **BDF**, **PALA**, or the **full plan**. For a side, whatever is kept from them isn't in the file at all, and neither are the enemy's objectives at each step. Before you do, it lists what's hidden from them, which enemy units they'll still see (anything SEEN BY ALL), and the titles and names, which are never hidden, so check they give nothing away. If the plan came from a mission, its name goes in too, and anyone with that mission can look it up. The **full plan** hides nothing: it's for your own copy, or a fellow planner. Open a file with **OPEN A PLAN OR MISSION FILE…** or drop it on the page. If you already have that plan and yours is different, the file's opens beside it as a copy.

**Links.** In the same panel, **COPY A LINK** puts the plan inside a web address for [the website](https://map.skyeaterstudio.com/), for the side you've chosen. There's no file to host: the plan is the part after the `#`, which browsers don't send to the site. Whoever opens it gets their own copy, and needs the game folder chosen once for the map, as always.

- **Anyone with the link can see the plan**, so make one for each side.
- **It's the plan as it was when you copied it.** After a change, copy a new one.
- **Best for small briefings.** The demos come to about 1,300 characters, and an ordinary Discord message holds 2,000; the panel tells you the length before you copy. For anything longer, send the file, or put the link behind a button on a web page.
- **Positions are kept to about a metre**, heights to a metre and headings to a degree. The file keeps them exactly.

A plan open in two tabs stays the same in both. If plans go missing from `plans/` (a new version of After Action, say), the list shows the ones this browser still has under **NOT IN plans/**, to put back.

**On a web page.** In the same panel, **COPY EMBED CODE** copies a snippet of HTML. Pasted into a page, it shows the plan there as a briefing, headed **REMOTE ACCESS**: a START button, the steps, PLAY, and a map to turn and zoom. Visitors don't need the game, can't change anything, and nothing's kept in their browser. **SEE HOW IT LOOKS** opens it first.

- **It's drawn on a simplified map**, in contours or wireframe, in the look you had on. The game's own picture of the ground is never in it, and nor are a mission's objectives, so draw what matters.
- **Anyone who can see the page can get the whole plan out of it**, so choose who it's for before you copy, as with a link.
- **It's the plan as it was when you copied it.** After a change, copy the code again.
- **Some sites block embeds.** If the space stays empty, whoever runs the site has to allow frames from `https://map.skyeaterstudio.com` (`frame-src`, in its Content-Security-Policy).

**Demos:** `plans/demos/` holds **Operation Dust Curtain** (BDF) and **Operation Iron Sirocco** (PALA). Opening one starts your own copy. They're the only plans git keeps.

## The tools

**Tools:** Z select (drag a box round units; Shift + drag adds, arrows and other drawings too; Shift + click adds or takes away a unit) · S measure · P lines · A arrows · Y zones · I range rings · E radar ranges · B briefing · Delete removes what drawings are picked · X clears all (press twice). An arrow, line or zone's edge is picked by clicking it, with or without Z; a unit under the click comes first. A Shift box takes any arrow or line it touches, but a zone only when all of it is inside.

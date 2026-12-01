# Ink Story Visualizer by Miro: user guide

A read-only visual map of an [Ink](https://www.inklestudios.com/ink/) story. Open your `.ink` file and see
the knots, branches, variables, checks and dialogue as boxes joined by strings. It never changes your files.

## Run it

1. Install **Node.js** (the LTS version) from https://nodejs.org.
2. Unzip this folder, then either
   - double-click **start.bat** (Windows) / run **./start.sh** (Mac, Linux), or
   - open a terminal in the folder and run `npm install` once, then `npm start`.
3. Your browser opens the app. Use **Chrome or Edge** for live updates.

For development (reloads as you edit the code) use `npm run dev` instead of `npm start`.
`npm run build` makes a `dist/` folder you can put on any web server.

## Windows app

The same app in its own window, as an installer or a single portable `.exe`.

**Build it (Windows):** double-click **build-windows-app.bat**. The first time it downloads about 200 MB and takes a
few minutes. When it finishes, the `desktop\release` folder opens with
- `Ink-Story-Visualizer-Setup-<version>.exe`: installs it like any app
- `Ink-Story-Visualizer-<version>-portable.exe`: runs without installing; copy it anywhere

**Try it without building an installer:** `npm run desktop`.

Notes:
- Windows may say "Windows protected your PC" the first time, because the app is not code-signed. Choose
  *More info > Run anyway*. (Signing needs a paid certificate; it can be added later.)
- If the build stops with a "symbolic link" error, turn on *Developer Mode* in Windows Settings, or run the `.bat`
  as administrator.
- Everything works as in Chrome: *Open .ink file*, *Open folder*, drag and drop, live update, saved layouts.
  Layouts are kept per computer by the app, separately from the browser version.

## Using it

**Open a story.** *Open .ink file* (select several files if you like), *Open folder* (for stories split with
`INCLUDE`), or drop files or a folder on the window. Try the example buttons on the first screen.

**Read the map.**
| Box | Meaning |
|---|---|
| Gray, Variables | every `VAR`, `CONST`, `LIST` and its starting value |
| Blue, Main node | a knot `=== name ===` |
| Teal, Sub-node | a stitch `= name` |
| Indigo, Function | a function; whatever calls it is linked to it |
| Orange, Branch | a choice: *once* (`*`), *sticky* (`+`) or *fallback* (`* ->`) |
| Purple, Gather | where choices come back together |
| Red, End | `DONE` or `END` |

Each box has sections: Text, Tags, Checks (conditions), Changes (`~ money -= 20`), Calls and Leads to.
Strings: solid = choice or divert, dashed = flows on by itself, dotted = tunnel, thread or function call.
A condition is written on the string of its choice. Click a box to light up its strings.

**Follow a variable.** Click the *Variables* pill (top right) to open the list, then a name. Boxes that change or check it stay
bright, the matching lines are highlighted, the rest fade. Click the background to clear.

**Find things.** Press `/` (or click *Search anything*) to search names, variables, tags and dialogue. *View > Only...* shows one knot
and its neighbours.

**Make it yours.** Drag boxes. Click a colored dot (top left; point at it to see its name) to recolor a type; select a box to recolor just
that one. The arrow on a box collapses it. *View > Auto-arrange* re-spaces everything. Everything is
remembered automatically (in this browser, per file name). *View > Save layout file* writes
`yourstory.inkviz.json` as a portable copy; drop it on the window to load it.

**Live update.** Open your story with the buttons or by dropping it (Chrome / Edge), keep it open and save in
Inky: the map updates within about a second, your layout stays, changed boxes flash. Click *Live* to pause.
If a save is half-written, a banner appears and the last good version stays on screen.

**Export.** *View > Export* saves what you see as a PNG or an SVG.

**Theme and help.** The `◐` button switches Auto / Light / Dark. `?` opens the help. Click *Ink Story Visualizer* (top left) to return to the start page.

## What it understands

Declarations, knots, stitches, choices (nested, labelled, conditional, once / sticky / fallback), gathers,
diverts, `DONE` / `END`, `~` assignments, multi-line and inline conditionals (if / else, switch,
multi-condition), tunnels (`-> a ->`, `->->`), threads (`<- a`), functions and their calls, tags,
`INCLUDE`, comments, Windows line endings.

## Limits

- Live update needs Chrome or Edge (other browsers cannot watch a file). Elsewhere, open the file again.
- Printing a variable in dialogue (`{money}`) is not counted as a check or change.
- `EXTERNAL` functions have no box. Two files declaring the same variable give a warning, not a merge.
- A knot you rename and change in the same save counts as a new box (its position resets).
- The map is the *structure* of your story, not a player: it does not run the story.

## Troubleshooting

- **No "Live" badge:** open the file with the *Open* buttons or by dropping it, in Chrome or Edge.
- **Layout not remembered:** private / incognito windows do not keep it. Use *Save layout file*.
- **Export looks different from the screen:** it is redrawn from the data with the same layout and colors; text
  wrapping can differ by a few characters.
- **A box overlaps another after you collapse things:** *View > Auto-arrange*.

## For developers

| Command | What it does |
|---|---|
| `npm run dev` | development server |
| `npm start` | build, then serve and open it |
| `npm test` | all tests (parser, layout, export, live update, robustness) |
| `npm run parse -- file.ink` | print how the parser reads a file |

Where things are:
- `src/parser/` the Ink parser (`parseInk.ts`), multi-file loader (`parseProject.ts`)
- `src/layout/` auto-layout (`layoutGraph.ts`) and card sizes (`metrics.ts`, mirrors the card CSS)
- `src/live/` file watching, folder reading, matching boxes between versions
- `src/export/` SVG drawing (pure, tested) and PNG download
- `src/variables.ts` who changes / checks each variable
- `src/Canvas.tsx` the map; `src/App.tsx` files, live update, theme, help; `src/ui/` small panels
- `src/layoutStore.ts` saved layout and the sidecar file format
- `desktop/` the Electron shell for the Windows app (`main.js`), its build settings (`package.json`) and icon

Tests run without a browser (`tsx --test`), so the parser, layout and export can be checked quickly.
To teach it a new Ink feature: add a test in `src/parser/*.test.ts`, then extend `parseInk.ts`.

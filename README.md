# Ink Story Visualizer by Miro

**See your [Ink](https://www.inklestudios.com/ink/) story as a map.** Knots, branches, variables, checks and dialogue are
drawn as boxes joined by strings, so you can see the whole flow of your story at a glance. It only ever *reads*
your files. Nothing you write is changed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/example-map-dark.png">
  <img alt="A story drawn as boxes and strings: knots in blue, choices in orange, ends in red" src="docs/example-map.png">
</picture>

## What is this?

[Ink](https://www.inklestudios.com/ink/) is an open-source scripting language for writing interactive stories and
games, made by [inkle](https://www.inklestudios.com/) and edited with the [Inky](https://github.com/inkle/inky)
editor. Ink is written as text, which makes it hard to *see* how a big story branches.

This tool draws that structure for you. You keep writing in Inky exactly as before; this app is a second window that
shows your story as a storyboard. It does **not** edit your story, it does not play it, and it is not made by or
affiliated with inkle.

## What it shows

- **Main nodes** (knots), **sub-nodes** (stitches), **branches** (choices), **gathers**, **functions** and **ends**,
  each with its own color. You can change any color.
- **The start box** listing every `VAR`, `CONST` and `LIST` with its starting value. For example `money = 100`.
- **Dialogue** and **tags** inside each box.
- **Variable changes** (`~ money -= 20`) and **variable checks** (`+ {money >= 20} [Buy]`, `{ heat > 3: ... }`)
  in their own sections of each box.
- **Strings** between boxes: choices, diverts, tunnels, threads and function calls. A condition is written on the
  string it belongs to.
- Choices marked as **once** (`*`), **sticky** (`+`) or **fallback**.
- Stories split over many files with `INCLUDE`.

## What you can do with it

- **Follow a variable.** Click `money` and every box that changes or checks it lights up. Variables that are set
  but never checked are flagged.
- **Search** names, variables, tags and dialogue.
- **Show only one knot** and its neighbours.
- **Drag boxes anywhere**, recolor them, collapse them. All of it is remembered.
- **Live update.** Keep the app open next to Inky: every time you save, the map updates and changed boxes flash.
- **Export** what you see as a PNG or SVG image.
- Light and dark themes.

## Install

Pick one. All three give you the same app.

### Option 1: Windows app (easiest)

1. Open the **[Releases page](../../releases)** and download either
   - `Ink-Story-Visualizer-Setup-<version>.exe`: installs it like any other program, or
   - `Ink-Story-Visualizer-<version>-portable.exe`: nothing to install, run it from anywhere.
2. Run it. Windows will probably show a warning the first time. See **[Windows warnings](#windows-warnings)** below;
   it is normal for this app and takes two clicks.

### Option 2: Run it in your browser (Windows, Mac, Linux)

1. Install **[Node.js](https://nodejs.org)** (the "LTS" version).
2. Download this project (green **Code** button, then **Download ZIP**) and unzip it.
3. Start it:
   - **Windows:** double-click `start.bat`
   - **Mac / Linux:** run `./start.sh`
   - or, in a terminal inside the folder: `npm install` (once), then `npm start`
4. Your browser opens the app. **Use Chrome or Edge** if you want live updates (see below).

### Option 3: Build the Windows app yourself

Double-click **`build-windows-app.bat`**. The first run downloads about 200 MB and takes a few minutes. When it
finishes, the `desktop\release` folder opens with the installer and the portable `.exe`.

## Windows warnings

The Windows app is not code-signed (a signing certificate costs money every year), so Windows is cautious about it.
Here is what you may see and what to do. The app is open source: you can read every line, or build it yourself
with Option 3.

**"Windows protected your PC" (blue SmartScreen window).** This is the common one.
1. Click **More info**.
2. Click **Run anyway**.

**Your browser says the file "isn't commonly downloaded" or "could harm your device".** In Edge or Chrome, open the
downloads list, click the three dots next to the file and choose **Keep**, then **Keep anyway**.

**Your antivirus flags it.** Unsigned apps built with Electron sometimes trigger false alarms. If you do not want to
take the risk, use Option 2 (browser) or Option 3 (build it yourself) instead.

**"Smart App Control blocked part of this app" (some Windows 11 PCs).** Smart App Control is stricter than
SmartScreen and has no "Run anyway" button. Your choices: use **Option 2** (the browser version needs no
permission at all), or turn Smart App Control off in *Windows Security > App & browser control*. Note that Windows
does not let you turn it back on without reinstalling, so most people should simply use the browser version.

## Live update only works in Chrome and Edge

Browsers do not let a web page watch a file on your computer, except Chrome and Edge. So:

- **Windows app, Chrome, Edge:** live update works. Open your story with **Open .ink file** or **Open folder**
  (or drop it on the window), and a green **Live** badge appears. Save in Inky and the map updates within about a
  second. Click the badge to pause.
- **Firefox, Safari:** everything else works, but there is no live update. Open the file again after you save.

If you do not see the **Live** badge, make sure you opened the file with the app's own buttons (or by dropping it),
not by some other route.

## Quick start

1. Open a story: **Open .ink file**, **Open folder** (for `INCLUDE` stories), or drop files on the window. There are
   also example stories on the first screen.
2. Click a box to light up its strings. Click **Variables** (top right) and pick a name to follow it.
3. Press `/` to search. Use **View** (top left) for collapse, export, "show only this knot" and saving your layout.
4. Click **?** for the built-in help. Click the app name (top left) to go back to the start page.

More detail: **[docs/USER_GUIDE.md](docs/USER_GUIDE.md)**.

## What Ink it understands

Declarations (`VAR`, `CONST`, `LIST`), knots, stitches, choices (nested, labelled, conditional, once / sticky /
fallback), gathers, diverts, `DONE` / `END`, `~` assignments, multi-line and inline conditionals (if / else,
switch, multi-condition), tunnels (`-> a ->`, `->->`), threads (`<- a`), functions and their calls, tags,
`INCLUDE`, comments.

**Limits.** It shows the *structure* of the story; it does not run it. Printing a variable in dialogue (`{money}`)
is not counted as a check. `EXTERNAL` functions have no box. If you spot Ink it reads wrongly, please open an issue
with a small example.

## Privacy

Everything happens on your computer. Your story files are read, never written, and nothing is uploaded or tracked.
Your layout and colors are saved in the browser (or the app) on your machine, and you can export them as a small
`.inkviz.json` file.

## For developers

Built with TypeScript, React and [React Flow](https://reactflow.dev); the desktop app uses Electron.

| Command | What it does |
|---|---|
| `npm run dev` | development server |
| `npm start` | build, then serve and open it |
| `npm test` | all tests (they run without a browser) |
| `npm run parse -- file.ink` | print how the parser reads a file |
| `npm run desktop` | try the desktop app without making an installer |
| `npm run dist:win` | build the Windows installer and portable `.exe` |

The parser, layout and export are pure code with tests (`src/parser`, `src/layout`, `src/export`). See the
developer section of [docs/USER_GUIDE.md](docs/USER_GUIDE.md) for a map of the code.

## Contact

Questions, bugs or ideas: **[mirhanaslan518@gmail.com](mailto:mirhanaslan518@gmail.com)**

## Credits

[Ink](https://www.inklestudios.com/ink/) and [Inky](https://github.com/inkle/inky) are by 
[inkle](https://www.inklestudios.com/). This project is an independent companion tool.

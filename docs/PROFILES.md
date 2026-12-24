# Profiles: what isn't Cocos

A profile tells cocos-node about one framework: how to know it, what the game needs around it, when it can be played. It is
`profiles/<name>/index.mjs` with a default export, and may keep files next to it (a fake server, a library). Everything under `profiles/`
but `example/` is git-ignored. Start from [`profiles/example/index.mjs`](../profiles/example/index.mjs).

The runner takes the one profile whose `detect` is true for the project; `--profile <name|path>` names one, `--profile none` takes none.
Two that match, or a field that isn't in this table, is an error. Without a profile, a build is ready as soon as a scene is open.

`ctx` is one object for the whole run: `{ env, cc, project, flags, ready, post(data), later(fn, ms) }`; a profile may keep its own things on it.
`post` sends the game a `message` event, one ms later. `later` is the game clock's `setTimeout`.

| Field | What | When |
|---|---|---|
| `kind` | its name (required) | |
| `detect` | `(project) → boolean` | first, for every project |
| `flags` | `{ name: 'what it does' }`: more flags for `run-build.mjs`, each with a value, in `ctx.flags` | |
| `build.search` | the page's query without `--search` | |
| `build.boot` | `(ctx)`: put in place what the page has before the game: a server for `WebSocket`, globals, storage | before the page's scripts |
| `build.message` | `(name, data, ctx)`: the game called `parent.postMessage` | any time |
| `build.frame` | `(ctx)`: something to try until the game is ready | before each frame until then |
| `build.ready` | `(ctx) → boolean` | after each frame, for 2 minutes of game time |
| `build.why` | `(ctx) → string`: what was missing | when it never got ready |
| `build.enter` | `(ctx)`: past the title screen | 2 seconds after ready |
| `build.idle` | `(ctx) → boolean`: waiting for the player | then; the test starts at true |
| `build.context` | `(ctx) → { names }` added to what the test gets | after `enter` |
| `build.note` | `(ctx) → string or null`: a warning to print before the test | before the test |
| `src.globals` | `['Name']`: globals the scripts mention, as empty shells | each `open()` |
| `src.setup` | `({ box, run(file) }) → { … }`: `box` is the game's global object, `run` runs a script in it; the result is added to `g` | each `open()`, before any module |
| `editorBuild.extensions` | names that must be in the editor's import map before a build | `editor-build.mjs` |
| `editorBuild.options` | `(project) → build options` | `editor-build.mjs` |

A folder in `profiles/` without `index.mjs` is left alone: a place for a private tool that opens games with `lib/game.mjs`.
A `words.txt` in a profile's folder lists names that must not appear in the core; `npm run check` looks for them.

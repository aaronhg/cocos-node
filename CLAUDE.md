# CLAUDE.md

cocos-node runs a Cocos Creator 3.x game in Node so that a test can check what it does. Two layers: **source** (the project's `.ts`, with
`cc` as an empty shell) and **build** (a web-mobile build or the editor's preview, with the real engine on a fake browser).

**What belongs here.** Only what is true for every Cocos project. A game framework, its server, the page around the game, a mock tool, an
editor extension → a **profile** (`profiles/<name>/`, git-ignored). Building blocks for tests of one family of games → a **toolkit** of
its own that uses this one, never the other way round. What a player sees → **copse2** in a real browser. What is in a prefab → **coir**.

## Commands

```bash
npm run check                        # the tests, on a made-up build and project: a few seconds, needs no editor
node run-build.mjs … --profile none  # does a plain Cocos project still run?
```

Before handing over a change, run tests of real games before and after it and compare every line: the made-up build can't show a difference
in the engine. `lib/src-harness.mjs` → `run-many.mjs --out`, then `--compare`. `lib/shim.cjs`, `lib/source.cjs`, `lib/game.mjs` → `run-build.mjs`, which
`run-many` doesn't run; for `lib/source.cjs` with the editor's preview too (`npm run check` has only a made-up one).
Compare the game time and the count of random numbers `run-build` prints as well: they move before a ✓ does.

## Where things are

| path | what |
|---|---|
| the root | only what is run by hand: `run-src`, `run-build`, `run-many`, `editor-build` (a build through the open editor, or a build server that answers like its bridge), `tsc-diff` (type errors that are new) |
| `lib/src-harness.mjs` | source layer: module loader, `cc` shell, virtual clock |
| `lib/game.mjs` | build layer: opens a game, one clock, calls the profile |
| `lib/shim.cjs`, `lib/glenum.json`, `lib/mp3-dur.cjs` | the fake browser · WebGL constants · how long a clip lasts |
| `lib/source.cjs`, `lib/http-sync.cjs` | where the page's files come from: a build folder, or the preview |
| `lib/results.mjs` | what a test may answer, `--strict`, `--expect-red`, exit codes |
| `lib/profile.mjs` | finds and checks a profile; `SHAPE` is the list of its fields |
| `lib/cli.mjs`, `lib/typescript.mjs` | arguments of every runner · the compiler that comes with Cocos Creator |
| `profiles/example/` | the format of a profile, on a made-up framework; the tests run it |

## Rules no check can hold

- **Nothing tested is never green.** Anything that can't run is exit 2 with `can't run` and the reason. Others trust this green.
- **The fake browser does what a browser was seen to do**, never what makes one game pass.
- **The game's time is `env.clock`.** Code of ours that runs next to a game must not read `Date.now` or `Math.random`: it shifts the game's own numbers.
- **Private names stay in `profiles/`** (framework, client, game, person): not in the core, the docs, the tests or a commit message.
  `npm run check` looks for the words in each profile's `words.txt`, so it finds them only on a machine that has the profile. Files in git are in English.
- **Tests bind to names**: `env`, `cc`, `until`, `wait`, `log`, `open`, `g.load`, `g.tick`, the fields of a result. Add, don't rename.
- **Few tests.** Add one only where the break could plausibly happen and would hurt, and see it fail once.

## What an answer means

- Green says the items the test returned are true. It says nothing about what isn't in the list, and nothing about pixels: no layer draws.
- Source layer: `cc` answers almost everything with an empty shell, which is truthy. A check on a node, an animation or `cc` itself proves nothing there. Look at
  `g.stubbed`: a module in it didn't load and is an empty shell.
- Build layer: the debug build and its mock data decide what can be seen. The clock and the random numbers are fixed, but files load in real
  time: under load something may come some frames later, so compare times with a tolerance.
- `note: not idle after 30 s`: the test still ran, on a game that wasn't waiting for the player.
- `editor-build` says `build ok`: the builder answered 36 and the log names no missing script (a build server writes no log: it answered 36 and listed no missing class). Not that the game starts.

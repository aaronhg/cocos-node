# Writing and running tests

Which layer? State, data, messages, what was called → source: no build, any commit. Nodes, labels, sizes, hit tests, animation → build.

## Source layer

```bash
node run-src.mjs <test.mjs> <project> [--profile <name|path|none>] [--strict] [--expect-red <project at the start point>]
```

```js
export async function test(open, dir) {
  const g = open();                                   // a new game each time
  const { Wallet } = g.load('scripts/Wallet');        // a path under assets/
  const w = new Wallet(); w.addLater(5); g.tick(2);   // 2 seconds on the virtual clock
  return [{ name: 'the 5 arrive', ok: w.total === 5, detail: String(w.total) }];
}
```

What `g` has: the head of `lib/src-harness.mjs`. A profile adds to it. The compiler is the newest installed Cocos Creator's; another one:
`COCOS_CREATOR=<…/CocosCreator.app>`. It doesn't check types: `tsc-diff.mjs` does.

## Build layer

```bash
node run-build.mjs <test.mjs> <web-mobile build> --project <project> [--profile …] [--search '?…'] [--strict] [--expect-red <build of the start point>]
node run-build.mjs <test.mjs> http://127.0.0.1:7456 --project <project> [--scene db://assets/main.scene]   # the open editor's preview: no build
```

```js
export async function test({ env, cc, until, wait, log, project }) {   // plus what the profile adds
  const label = () => cc.find('Canvas/Score').getComponent('cc.Label').string;
  await until(() => label() !== '0', 5);                               // game seconds; true or false
  return [{ name: 'the score moves', ok: label() !== '0', detail: label() }];
}
```

- `wait` and `until` count the game's time (`env.clock.now`, ms), which runs much faster than real time.
- A click: `mousedown` and `mouseup` as `MouseEvent` on `env.canvas`, some frames apart, y counted from the top.
- The game's console, and `console.log` in a test, stay silent, only `console.error` prints: use `log`, or `--verbose` for all of it.
- An `await` that never comes back hangs here, because the game goes on. Wait with `until`, which has a limit.
- `--search` is the page's query. A profile may have more flags; an unknown flag prints the list.
- The preview runs what the editor has now, in the scene that is open in it, and is only read (GET). Its assets load one by one, so
  something may come a few frames later than in a build. Check that the port is this project's: nothing else does.

## Results

An item: `{ name, ok, detail?, spec?, kind?, pair?, need? }`; `ok` is `true` or `false`, nothing else. At least one item; `null` = not for
this project. `--json` prints the items in one line, for a program. Exit 0 all green, 1 something red, 2 nothing was tested.

| Flag | Also red |
|---|---|
| `--strict` | an item without `spec` (the sentence of the requirement); a `kind: 'not'` ("must not happen") without a `pair`: the name of a green item that shows it could have been seen |
| `--expect-red <start point>` | an item without `need`; `need: 'new'` that is green at the start point already; `need: 'keep'` that is red there |

Write the expected value from the requirement, not from the code. See a new test red once before you trust its green.

## Many projects

Source layer only. Exit 1 when a cell is red or didn't run (`down`), 2 when no test applied to any project. With `--compare` only a change is exit 1:
what didn't run before and doesn't now is `same as before`.

```bash
node run-many.mjs --tests a.mjs,b.mjs --root .. --match '^game' --jobs 4 --out before.json    # or --projects p1,p2; --profile as above
node run-many.mjs --tests a.mjs,b.mjs --root .. --match '^game' --compare before.json         # prints only what changed
```

## Type errors that are new

```bash
node tsc-diff.mjs <start point> <now> [--decl <a copy of the project the editor has opened>]
```

Lists only errors the start point doesn't have. A syntax error on either side is exit 2: the compiler checks no types then. Cocos' declarations are in the editor's `temp/`: when neither side has it, give `--decl`.

## A build through the open editor, or a build server

```bash
node editor-build.mjs <project> <output name> [--profile …] [--port <the bridge's>]     # → <project>/build/<output name>, debug
```

Needs cocos-bridge (or coir's bridge) in the editor. It changes `.png.meta` files in the project and puts back those that were clean.

Without the editor: any server that answers like the bridge, on a port the bridge would use (or `--port`). `editor-build` finds it the same way. Two answers differ from the editor's:

- `/ready` also has `buildDir`: that is how `editor-build` knows there is no editor and no builder log.
- `/build` takes `allowMissing` (leave a broken reference empty and build on, as the editor does; always sent) and answers `{ code, error, missing, missingClasses }`: `code` 36 is a success, `missing` lists the broken references, `missingClasses` the scripts not found.

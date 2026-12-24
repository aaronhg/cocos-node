// Source layer, many tests × many projects, in parallel; compares with an earlier run and prints only the cells that changed.
//   a cell: green, red (and which items), skip: the test returned null (not for this project), down: it didn't run
//   exit 1: with --compare, a cell changed; without, a cell is red or down. 2: nothing was tested
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from './lib/cli.mjs'; import { installed, find, pick } from './lib/profile.mjs'; import { loadGame } from './lib/src-harness.mjs'; import { verify } from './lib/results.mjs';
const USAGE = 'usage: node run-many.mjs --tests a.mjs,b.mjs --projects p1,p2 [--root folder --match regex] [--profile name] [--jobs 4] [--out result.json] [--compare earlier.json]';
const V = 'value', { flags, rest, die } = parse(process.argv.slice(2), { tests: V, projects: V, root: V, match: V, profile: V, jobs: V, out: V, compare: V, worker: V }, USAGE);
if (flags.worker) { // the child: one line per finished cell, so what was done stays when a test ends the process
  process.on('unhandledRejection', () => {}); // a promise the game itself doesn't catch must not end the other cells
  const { cells, file } = JSON.parse(fs.readFileSync(flags.worker, 'utf8')), list = flags.profile ? null : await installed();
  for (const [key, t, p] of cells) { let c; try { const profile = list ? pick(list, p) : await find(p, flags.profile), x = verify(await (await import(pathToFileURL(t))).test(() => loadGame(p, profile), p));
      c = x === null ? { st: 'skip' } : { st: x.every((y) => y.ok) ? 'green' : 'red', n: x.length, red: x.filter((y) => !y.ok).map((y) => y.name) }; } catch (e) { c = { st: 'down', err: String(e?.message ?? e).slice(0, 120) }; }
    fs.appendFileSync(file, JSON.stringify([key, c]) + '\n'); }
  process.exit(0);
}
const split = (s) => (s || '').split(',').filter(Boolean).map((x) => path.resolve(x)), tests = split(flags.tests), projects = split(flags.projects);
if (flags.root) { const re = new RegExp(flags.match || '.'); projects.push(...fs.readdirSync(flags.root).filter((d) => re.test(d)).map((d) => path.resolve(flags.root, d)).filter((d) => fs.statSync(d).isDirectory())); }
if (rest.length || !tests.length || !projects.length) die(rest.length ? 'too many arguments: ' + rest.join(' ') : 'no tests, or no projects');
const same = (t) => tests.filter((x) => path.basename(x) === path.basename(t)).length > 1, nameOf = (t) => (same(t) ? path.relative(process.cwd(), t) : path.basename(t)); // two tests with one file name are two rows
const jobs = Math.max(1, Math.min(+(flags.jobs || 4) || 4, os.cpus().length - 2)), cells = tests.flatMap((t) => projects.map((p) => [`${nameOf(t)}\t${p}`, t, p])), res = {}, t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'run-many-'));
const run = async (todo, i, n = 0) => { while (todo.length) { const file = path.join(tmp, `${i}-${n}`), job = file + '.json'; n++; fs.writeFileSync(job, JSON.stringify({ cells: todo, file }));
    const code = await new Promise((ok) => spawn(process.execPath, [fileURLToPath(import.meta.url), '--worker', job, ...(flags.profile ? ['--profile', flags.profile] : [])], { stdio: ['ignore', 'ignore', 'inherit'] }).on('close', (c, sig) => ok(sig ?? c)));
    if (fs.existsSync(file)) for (const l of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) { const [k, c] = JSON.parse(l); res[k] = c; }
    todo = todo.filter(([k]) => !res[k]); if (todo.length) { res[todo[0][0]] = { st: 'down', err: `it ended the process (exit ${code}), no result` }; todo = todo.slice(1); } } };
await Promise.all([...Array(jobs).keys()].map((i) => run(cells.filter((_, k) => k % jobs === i), i))); fs.rmSync(tmp, { recursive: true, force: true });
const count = {}; for (const x of Object.values(res)) count[x.st] = (count[x.st] || 0) + 1;
console.log(`${cells.length} cells (${tests.length} tests × ${projects.length} projects), ${jobs} processes, ${((Date.now() - t0) / 1000).toFixed(1)} s: ` + Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', '));
if (flags.out) fs.writeFileSync(flags.out, JSON.stringify(res, null, 1));
const cell = (k) => { const [t, p] = k.split('\t'); return `${t} @ ${path.basename(p)}`; };
if (!flags.compare) { const bad = Object.entries(res).filter(([, x]) => x.st === 'red' || x.st === 'down'); for (const [k, x] of bad) console.log(`${x.st} ${cell(k)}: ${x.err ?? x.red.join(', ')}`); if (!bad.length && !count['green']) { console.log('can\'t run: every cell is skip (not for this project), nothing was tested'); process.exit(2); } process.exit(bad.length ? 1 : 0); }
const old = JSON.parse(fs.readFileSync(flags.compare, 'utf8')), key = (x) => (x ? x.st + (x.red ? ':' + [...x.red].sort().join('|') : '') : 'none'); let changed = 0;
for (const k of Object.keys({ ...old, ...res }).sort()) if (key(old[k]) !== key(res[k])) { changed++; console.log(`changed ${cell(k)}: ${old[k]?.st ?? 'none'} → ${res[k]?.st ?? 'none'}` + (res[k]?.err ? ` (${res[k].err})` : '')); }
console.log(changed ? `${changed} cells changed` : 'same as before'); process.exit(changed ? 1 : 0);

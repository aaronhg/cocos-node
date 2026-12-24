// Build layer: a web-mobile build, or the editor's preview, with the real engine. docs/RUNNING.md
import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { parse } from './lib/cli.mjs'; import { find } from './lib/profile.mjs'; import { openGame, placeOf, isUrl } from './lib/game.mjs'; import { verify, report, atStart, cantRun, mustFinish } from './lib/results.mjs';
const USAGE = 'usage: node run-build.mjs <test.mjs> <build, or the preview\'s URL> --project <project> [--profile <name|path|none>] [--search ?…] [--scene db://… (preview)] [--strict] [--expect-red <build of the start point>] [--verbose]';
const FLAGS = { project: 'value', profile: 'value', search: 'value', scene: 'value', strict: 'bool', 'expect-red': 'value', json: 'bool', verbose: 'bool' };
const argv = process.argv.slice(2), arg = (k) => { const i = argv.indexOf('--' + k); return i < 0 ? undefined : argv[i + 1]; };
const out = (s) => process.stdout.write(s);
let profile, own; try { profile = arg('project') ? await find(path.resolve(arg('project')), arg('profile')) : null; own = profile?.flags ?? {}; } catch (e) { out(cantRun(e)); process.exit(2); } // before parsing: a profile brings flags of its own
const { flags, rest: [test, where, ...more], die } = parse(argv, { ...Object.fromEntries(Object.keys(own).map((k) => [k, 'value'])), ...FLAGS }, USAGE + Object.entries(own).map(([k, v]) => `\n  --${k} (${profile.kind}): ${v}`).join(''));
if (!test || !where || more.length || !flags.project) die(more.length ? 'too many arguments: ' + more.join(' ') : 'a test, a build and --project are needed');
const finished = mustFinish(), leave = (code) => { finished(); process.exit(code); };

const start = atStart(import.meta.url, test, flags); let g, r; const log = (...x) => out('  · ' + x.join(' ') + '\n');
try {
  const project = path.resolve(flags.project);
  if (flags.scene && !isUrl(where)) throw new Error('--scene is for the preview: a build opens its own first scene');
  g = await openGame({ where: placeOf(where), project, profile, search: flags.search, scene: flags.scene, verbose: flags.verbose, flags: Object.fromEntries(Object.keys(own).filter((k) => k in flags).map((k) => [k, flags[k]])) });
  const now = () => g.env.clock.now, until = async (f, s = 30) => { const end = now() + s * 1000; while (now() < end) { if (f()) return true; await new Promise((ok) => setImmediate(ok)); } return !!f(); }, wait = (s) => until(() => false, s);
  log(`profile ${profile?.kind ?? 'none (plain Cocos)'}; ready: game time ${g.readyAt.game.toFixed(2)}s, real ${g.readyAt.real}ms`);
  const idle = await until(g.idle, 30), w = g.wall(); log(`${idle ? 'idle' : 'note: not idle after 30 s'}: game time ${(now() / 1000).toFixed(2)}s, real ${w}ms, ${g.env.clock.draws} random numbers`);
  const note = g.note(); if (note) log('note: ' + note);
  r = verify(await (await import(pathToFileURL(path.resolve(test)))).test({ env: g.env, cc: g.cc, until, wait, log, project, ...g.names }));
  log(`test: real ${g.wall() - w}ms; in all ${g.wall()}ms, game time ${(now() / 1000).toFixed(1)}s, ${Math.round(process.memoryUsage().rss / 1e6)}MB`);
} catch (e) { out(cantRun(e)); g?.close(); leave(2); }
g.close(); leave(report(r, flags, start));

// Source layer: the project's .ts, without a build or an editor. docs/RUNNING.md
import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { parse } from './lib/cli.mjs'; import { find } from './lib/profile.mjs'; import { loadGame } from './lib/src-harness.mjs'; import { verify, report, atStart, cantRun, mustFinish } from './lib/results.mjs';
const USAGE = 'usage: node run-src.mjs <test.mjs> <project> [--profile <name|path|none>] [--strict] [--expect-red <project at the start point>]';
const { flags, rest: [test, dir, ...more], die } = parse(process.argv.slice(2), { profile: 'value', strict: 'bool', 'expect-red': 'value', json: 'bool' }, USAGE);
if (!test || !dir || more.length) die(more.length ? 'too many arguments: ' + more.join(' ') : 'a test and a project are needed');
const finished = mustFinish(), leave = (code) => { finished(); process.exit(code); };
const start = atStart(import.meta.url, test, flags); let r;
try { const at = path.resolve(dir), profile = await find(at, flags.profile); process.stdout.write(`  · profile ${profile?.kind ?? 'none (plain Cocos)'}\n`);
  r = verify(await (await import(pathToFileURL(path.resolve(test)))).test(() => loadGame(at, profile), at)); } catch (e) { process.stdout.write(cantRun(e)); leave(2); }
leave(report(r, flags, start));

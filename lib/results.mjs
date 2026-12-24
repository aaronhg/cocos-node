// What a test may answer, and the checks on it that both runners share.
//   a test returns [{ name, ok, detail?, spec?, kind?, pair?, need? }], at least one; null = this test is not for this project
//   spec: which sentence of the requirement; pair: for kind 'not' (it must not happen), the name of the item that proves it can be seen
//   need: 'new' = not there yet at the start point; 'keep' = already there
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { toArgs } from './cli.mjs';

const FLAG = '__RESULTS_JSON__';
/** throws when the answer proves nothing: an empty list, or an ok that is not true/false ("false" is truthy) */
export function verify(r) {
  if (r === null) return null;
  if (!Array.isArray(r)) throw new Error('a test returns an array of items, or null when it isn\'t for this project; got ' + typeof r);
  if (!r.length) throw new Error('the test returned no items: nothing was tested, which is not a pass');
  for (const x of r) if (!x || typeof x.name !== 'string' || typeof x.ok !== 'boolean') throw new Error(`an item needs name (a string) and ok (true or false); got ${JSON.stringify(x)?.slice(0, 160)}`);
  return r;
}
/** A test that ends the process, or awaits something that never comes, would leave with exit 0 and no word. Returns the function that says "it did finish". */
export function mustFinish() {
  let done = false;
  process.on('exit', () => { if (!done) { process.stdout.write('can\'t run: the process ended before the test returned (process.exit, or an await that never comes back)\n'); process.exitCode = 2; } });
  return () => { done = true; };
}

/** --strict: [{ name, why }] */
function strictProblems(list) {
  const out = [], byName = new Map(list.map((x) => [x.name, x]));
  for (const x of list) {
    if (!x.spec || !String(x.spec).trim()) out.push({ name: x.name, why: 'no spec (the sentence of the requirement)' });
    if (x.kind !== 'not') continue;
    const p = byName.get(x.pair);
    if (!x.pair) out.push({ name: x.name, why: '"must not happen" without a pair' });
    else if (!p) out.push({ name: x.name, why: `its pair "${x.pair}" isn\'t in the results` });
    else if (p.kind === 'not') out.push({ name: x.name, why: `its pair "${x.pair}" is a "must not happen" too; it takes one that must happen` });
    else if (x.ok && !p.ok) out.push({ name: x.name, why: `its pair "${x.pair}" is red, so "it did not happen" shows nothing` });
  }
  return out;
}
/** --expect-red: at the start point 'new' items must be red and 'keep' items green. [{ name, why }]. Items with auto: true (added by a toolkit) don't count */
export function expectRedProblems(atStart, now) {
  const items = now.filter((x) => !x.auto), out = [], at = new Map(atStart.map((x) => [x.name, x]));
  if (!items.some((x) => x.need === 'new')) out.push({ name: '(the test)', why: "--expect-red, but no item has need: 'new'" });
  const twice = (l, n) => l.filter((x) => x.name === n).length > 1;
  for (const x of items) {
    if (twice(now, x.name) || twice(atStart, x.name)) { out.push({ name: x.name, why: 'two items have this name' }); continue; }
    if (x.need !== 'new' && x.need !== 'keep') { out.push({ name: x.name, why: "no need: 'new' (must change) or 'keep' (must stay)" }); continue; }
    const s = at.get(x.name); if (!s) { out.push({ name: x.name, why: 'the start point has no such item (keep names fixed, put measured values in detail)' }); continue; }
    if (x.need === 'new' && s.ok) out.push({ name: x.name, why: 'green at the start point already: it can\'t tell that the work isn\'t done' });
    if (x.need === 'keep' && !s.ok) out.push({ name: x.name, why: 'red at the start point: the expected value is wrong, or it was broken before (detail: ' + String(s.detail).slice(0, 200) + ')' });
  }
  return out;
}
/** --expect-red: the same test at the start point, in a process of its own; null without the flag. A start point that can't run is an Error, returned: red, after the results of now */
export function atStart(runner, test, flags) {
  if (!flags['expect-red']) return null;
  const r = spawnSync(process.execPath, [fileURLToPath(runner), test, flags['expect-red'], ...toArgs(flags, ['strict', 'expect-red']), '--json'], { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 120000 });
  const line = String(r.stdout || '').split('\n').find((l) => l.startsWith(FLAG));
  if (!line) return new Error('the start point can\'t run: ' + String(r.stdout || '').split('\n').filter((l) => /can't run|Error/.test(l)).slice(0, 2).join(' | ') + String(r.stderr || '').slice(0, 300));
  let list; try { list = JSON.parse(line.slice(FLAG.length)); } catch { return new Error('the start point\'s results were cut off (it timed out or was stopped)'); }
  return list ?? new Error('the start point returned null (not for this project): nothing to compare with');
}
/** Prints the items and the checks; returns the exit code: 0 all green, 1 something red, 2 nothing was tested */
export function report(r, { strict, json }, start) {
  let write = (s) => process.stdout.write(s + '\n');
  if (json) { write(FLAG + JSON.stringify(r)); write = () => {}; } // the rules below still count
  if (r === null) { write('can\'t run: the test returned null (not for this project), nothing was tested'); return 2; }
  for (const x of r) write(`${x.ok ? '✓' : '✗'} ${x.name}${x.ok ? '' : ': ' + (x.detail ?? '')}`);
  let bad = r.some((x) => !x.ok);
  if (strict) for (const q of strictProblems(r)) { write(`✗ [strict] ${q.name}: ${q.why}`); bad = true; }
  if (start instanceof Error) { write('✗ [expect-red] ' + start.message); bad = true; }
  else if (start) { const p = expectRedProblems(start, r); for (const q of p) write(`✗ [expect-red] ${q.name}: ${q.why}`);
    if (p.length) bad = true; else write(`✓ [expect-red] start point: ${r.filter((x) => x.need === 'new').length} new all red, ${r.filter((x) => x.need === 'keep').length} keep all green`); }
  return bad ? 1 : 0;
}
export const cantRun = (e) => 'can\'t run: ' + String(e?.stack || e).split('\n').slice(0, 3).join(' | ') + '\n';

// A green from here is what the next one trusts: these hold that nothing tested is never green.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import { tmp, testFile, src, build, run, PROJECT, FIX } from './helper.mjs'; import { find } from '../lib/profile.mjs'; import { expectRedProblems } from '../lib/results.mjs';

test('a test that shows nothing is exit 2 on both layers, never green', async (t) => {
  const d = tmp(t), cases = { empty: 'return [];', 'ok is a string': 'return [{ name: "x", ok: "false" }];', 'no ok': 'return [{ name: "x" }];', null: 'return null;', nothing: '', 'ends the process': 'process.exit(0);', 'never comes back': 'await new Promise(() => {});', throws: 'throw new Error("boom");' };
  await Promise.all(Object.entries(cases).flatMap(([n, body], i) => [src, build].map(async (layer) => {
    if (layer === build && n === 'never comes back') return; // the game keeps running there: it hangs, and is seen
    const r = await layer(testFile(d, `${i}.mjs`, body)); assert.equal(r.code, 2, `${n}: ${r.out}`); assert.match(r.out, /can't run/, n); })));
});
test('green is 0, red is 1 with what was measured', async (t) => {
  const d = tmp(t), ok = await src(testFile(d, 'g.mjs', 'return [{ name: "x", ok: true }];')), red = await src(testFile(d, 'r.mjs', 'return [{ name: "x", ok: true }, { name: "y", ok: false, detail: "41" }];'));
  assert.equal(ok.code, 0, ok.out); assert.equal(red.code, 1); assert.match(red.out, /✗ y: 41/);
});
test('a flag nobody reads is refused, with the list', async (t) => {
  const f = testFile(tmp(t), 'g.mjs', 'return [{ name: "x", ok: true }];');
  for (const r of await Promise.all([src(f, '--strcit', 'x'), build(f, '--strcit', 'x'), run('run-many.mjs', '--test', f), src(f, '--expect-red')])) { assert.equal(r.code, 2, r.out); assert.match(r.out, /no flag --(strcit|test)|--expect-red needs a value/); assert.doesNotMatch(r.out, /✓/); }
});
test('--strict: every item names its sentence, and "it did not happen" needs a green twin', async (t) => {
  const d = tmp(t), it = (o) => JSON.stringify({ name: 'n', ok: true, kind: 'not', spec: 's', pair: 'p', ...o }), twin = (ok) => `{ name: 'p', ok: ${ok}, spec: 's' }`;
  const go = (n, a) => src(testFile(d, n + '.mjs', `return [${a}];`), '--strict');
  assert.equal((await go('good', [it({}), twin(true)])).code, 0); assert.equal((await src(testFile(d, 'j.mjs', `return [${it({ spec: '' })}];`), '--strict', '--json')).code, 1);
  for (const [n, a] of Object.entries({ spec: [it({ spec: '' }), twin(true)], pair: [it({ pair: null }), twin(true)], gone: [it({ pair: 'other' }), twin(true)], 'also not': [it({ pair: 'm' }), it({ name: 'm' })], red: [it({}), twin(false)] })) { const r = await go(n, a); assert.equal(r.code, 1, n); assert.match(r.out, /\[strict\] n/, n); }
});
test('--expect-red: "new" must be red at the start point, "keep" green', async (t) => {
  const d = tmp(t), start = path.join(d, 'start'); fs.cpSync(PROJECT, start, { recursive: true }); fs.writeFileSync(start + '/assets/acme/helper.ts', 'exports.helper = () => 1;');
  const go = (n, need) => src(testFile(d, n + '.mjs', `const g = a[0](); return [{ name: 'is 7', ok: g.load('acme/Player').play() === 7, need: '${need}' }, { name: 'sent', ok: g.sent[0] === 'play', need: 'keep' }, { name: 'n', ok: true, need: 'new' }, { name: 'v=' + g.load('acme/Player').play(), ok: true, need: 'keep' }].slice(0, ${need === 'new' ? 2 : 4});`), '--expect-red', start);
  const good = await go('a', 'new'), bad = await go('b', 'keep'); assert.equal(good.code, 0, good.out); assert.equal(bad.code, 1); assert.match(bad.out, /\[expect-red\] is 7/); assert.match(bad.out, /\[expect-red\] n: /); assert.match(bad.out, /\[expect-red\] v=7: the start point has no/);
  const x = (need, name = 'x', ok = need === 'keep') => ({ name, ok, need }), why = (l) => expectRedProblems(l, l).map((p) => p.why.slice(0, 5)); assert.deepEqual([why([x('new')]), why([x('keep')]), why([x('new'), x()]), why([x('new'), x('new', 'y'), x('keep', 'y')])].map((l) => l.length), [0, 1, 2, 2]);
});
test('run-many: a test that ends the process costs its own cell only; the run is red; two files of one name are two rows', async (t) => {
  const d = tmp(t), p2 = path.join(d, 'p2'), out = path.join(d, 'o.json'); fs.cpSync(PROJECT, p2, { recursive: true });
  const good = testFile(d, 'a/same.mjs', 'return [{ name: "x", ok: true }];'), bad = testFile(d, 'b/same.mjs', 'process.exit(0);');
  const go = (tests, ...x) => run('run-many.mjs', '--tests', tests.join(), '--projects', [PROJECT, p2].join(), '--profile', 'example', '--jobs', '1', ...x);
  const r = await go([bad, good], '--out', out); assert.equal(r.code, 1, r.out); assert.match(r.out, /down 2/); assert.match(r.out, /green 2/); assert.equal(Object.keys(JSON.parse(fs.readFileSync(out))).length, 4);
  const none = testFile(d, 'none.mjs', 'return null;'), red = testFile(d, 'red.mjs', 'return [{ name: "x", ok: false }];'); assert.equal((await go([none])).code, 2); assert.equal((await go([none, good])).code, 0); const one = await go([good, red]); assert.equal(one.code, 1); assert.match(one.out, /red red.mjs @ project: x/);
  fs.writeFileSync(none, 'export const test = () => [];'); assert.match((await go([none])).out, /down 2/); await go([red], '--out', out + '2'); fs.writeFileSync(red, fs.readFileSync(red, 'utf8').replace('"x"', '"y"')); assert.equal((await go([red], '--compare', out + '2')).code, 1, 'another item is red');
  const again = await go([bad, good], '--compare', out); assert.equal(again.code, 0, again.out); fs.writeFileSync(bad, fs.readFileSync(good)); const changed = await go([bad, good], '--compare', out); assert.equal(changed.code, 1); assert.match(changed.out, /down → green/);
});
test('source layer: modules, clock and what the profile adds; a module that is missing or broken is listed as a shell', async (t) => {
  const d = tmp(t), p = path.join(d, 'p'); fs.mkdirSync(p + '/assets', { recursive: true }); fs.writeFileSync(p + '/assets/Top.ts', "require('./Gone'); require('./Bad'); exports.v = 1; // " + d); fs.writeFileSync(p + '/assets/Bad.ts', 'throw new Error("no");');
  const m = await run('run-src.mjs', testFile(d, 'm.mjs', `const g = a[0](); return [{ name: 'top', ok: g.load('Top').v === 1 }, { name: 'both listed', ok: g.stubbed.length === 2 && /Gone/.test(g.stubbed[0]) && /Bad/.test(g.stubbed[1]), detail: g.stubbed.join() }];`), p); assert.equal(m.code, 0, m.out);
  fs.writeFileSync(p + '/assets/Top.ts', 'exports.v = 2;'); const edited = await run('run-src.mjs', testFile(d, 'e.mjs', `return [{ name: 'the edited file', ok: a[0]().load('Top').v === 2 }];`), p); assert.equal(edited.code, 0, edited.out);
  const r = await src(testFile(d, 's.mjs', `const g = a[0](), h = a[0](); let at; g.box.setTimeout(() => { at = g.now(); }, 500); g.tick(1); const v = ['acme/Player', 'assets/acme/Player', 'db://assets/acme/Player'].map((p) => g.load(p).play()); 
    return [{ name: 'modules', ok: v.join() === '7,7,7', detail: v.join() }, { name: 'clock', ok: at === 0.5 }, { name: 'bus', ok: g.sent.length === 3 && h.sent.length === 0 }, { name: 'shells', ok: g.stubbed.length === 0 }];`)); assert.equal(r.code, 0, r.out);
});
test('build layer: the profile gets the game ready, in, and idle; its flags arrive; without it the reason is said', async (t) => {
  const f = testFile(tmp(t), 'b.mjs', `const { acme, cc, env, wait } = a[0], phase = acme.phase, n = cc.director.getTotalFrames(), at = env.clock.now; await wait(1); const t = env.clock.now, late = await a[0].until(() => false, 1); return [{ name: 'until', ok: late === false && Math.abs(env.clock.now - t - 1000) < 20 }, { name: 'idle', ok: phase === 'idle', detail: phase }, { name: 'user', ok: acme.user === 'ann', detail: acme.user }, { name: 'frames', ok: Math.abs(cc.director.getTotalFrames() - n - 120) <= 2 }, { name: 'clock', ok: Math.abs(t - at - 1000) < 20 }];`);
  const r = await build(f, '--user', 'ann'); assert.equal(r.code, 0, r.out);
  const plain = await run('run-build.mjs', testFile(tmp(t), 'p.mjs', 'return [{ name: "scene", ok: a[0].cc.director.getScene().name === "main" }, { name: "names", ok: !("acme" in a[0]) }];'), FIX + '/build', '--project', PROJECT, '--profile', 'none'); assert.equal(plain.code, 0, plain.out);
  const stuck = path.join(tmp(t), 'never.mjs'); fs.writeFileSync(stuck, "export default { kind: 'never', build: { ready: () => false, why: () => 'the door is shut' } };"); const s = await run('run-build.mjs', f, FIX + '/build', '--project', PROJECT, '--profile', stuck); assert.equal(s.code, 2); assert.match(s.out, /the door is shut/);
});
test('build layer: --strict and --expect-red count too, flags reach the start point, and a start point that can\'t run is red', async (t) => {
  const d = tmp(t), f = testFile(d, 'e.mjs', `return [{ name: 'ann', ok: a[0].acme.user === 'ann', need: 'keep' }, { name: 'new', ok: !!a[0].acme.fresh, need: 'new' }];`), fresh = path.join(d, 'now'); fs.cpSync(FIX + '/build', fresh, { recursive: true }); fs.writeFileSync(fresh + '/index.js', fs.readFileSync(fresh + '/index.js', 'utf8').replace("phase: 'boot'", "phase: 'boot', fresh: true"));
  const go = (...x) => run('run-build.mjs', f, fresh, '--project', PROJECT, '--profile', 'example', '--user', 'ann', ...x);
  const [good, same, gone, strict, scene] = await Promise.all([go('--expect-red', FIX + '/build'), go('--expect-red', fresh), go('--expect-red', d + '/nowhere'), go('--strict'), go('--scene', 'db://assets/x.scene')]);
  assert.equal(good.code, 0, good.out); assert.equal(same.code, 1); assert.match(same.out, /\[expect-red\] new/); assert.equal(gone.code, 1); assert.match(gone.out, /start point can't run/); assert.equal(strict.code, 1); assert.match(strict.out, /\[strict\] ann/); assert.equal(scene.code, 2, scene.out);
});
test('build layer: the same date and random numbers in every process', async (t) => {
  const f = testFile(tmp(t), 'n.mjs', 'return [{ name: [Date.now() - Math.floor(a[0].env.clock.now), Math.random(), Math.random()].join(), ok: true }];'), [x, y] = await Promise.all([build(f), build(f)]); const line = (r) => r.out.match(/^✓ (.*)$/m)[1]; assert.equal(line(x), line(y)); assert.match(line(x), /^1767225600000,/);
});
test('the profile that says a project is its own is found without a flag', async (t) => {
  const d = tmp(t); fs.cpSync(path.join(import.meta.dirname, '../profiles/example'), d + '/acme', { recursive: true }); fs.mkdirSync(d + '/tool'); assert.equal((await find(PROJECT, undefined, d)).kind, 'acme'); assert.equal(await find(FIX, undefined, d), null); await assert.rejects(find(PROJECT, 'nope', d), /acme/);
});
test('tsc-diff: only new errors are red; a compiler that died, or a syntax error, is exit 2', async (t) => {
  const d = tmp(t), side = (n, body) => { const p = path.join(d, n); fs.mkdirSync(p + '/assets', { recursive: true }); fs.mkdirSync(p + '/temp'); fs.writeFileSync(p + '/temp/tsconfig.cocos.json', '{"compilerOptions":{}}'); fs.writeFileSync(p + '/assets/x.ts', body); return p; };
  const old = side('old', 'TYPE a'), moved = side('moved', '\nTYPE a'), more = side('more', 'TYPE a\nTYPE b'), dies = side('dies', 'DIES'), syn = side('syn', 'SYNTAX\nTYPE b'), go = (a, b) => run('tsc-diff.mjs', a, b);
  const [same, added, dead, cut, link] = await Promise.all([go(old, moved), go(old, more), go(dies, dies), go(syn, syn), (fs.symlinkSync(d, d + '/l'), go(old, d + '/l/more'))]);
  assert.equal(same.code, 0, same.out); assert.match(same.out, /start point 1,/); assert.equal(added.code, 1); assert.match(added.out, /✗ assets\/x.ts:2 TS2322/); assert.equal(link.code, 1, link.out); assert.equal(dead.code, 2, dead.out); assert.equal(cut.code, 2, cut.out); assert.match(cut.out, /syntax errors/);
});

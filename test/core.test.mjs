import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { check, pick } from '../lib/profile.mjs'; import { findBridge, build, dirty, restoreMeta } from '../editor-build.mjs'; import { ROOT, tmp, run } from './helper.mjs';
const files = ['.', 'lib'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.(mjs|cjs)$/.test(f)).map((f) => path.join(d, f))), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('what is public is in English and knows Cocos only: frameworks, servers, toolkits live in profiles/', () => {
  const words = [];
  for (const d of fs.readdirSync(ROOT + '/profiles')) { const f = `profiles/${d}/words.txt`; if (d !== 'example') words.push(...(fs.existsSync(path.join(ROOT, f)) ? read(f).split('\n').filter(Boolean) : []), d); } // names of the private ones, only on the machine that has them
  assert.ok(files.length > 10); for (const f of [...files, 'README.md', 'CLAUDE.md', 'docs/RUNNING.md', 'docs/PROFILES.md', ...fs.readdirSync(ROOT + '/test').filter((x) => /mjs$/.test(x) && x !== 'core.test.mjs').map((x) => 'test/' + x)]) {
    assert.doesNotMatch(read(f), /[\u3000-\u9fff\uff00-\uffef]/, `${f} isn't in English`);
    const line = read(f).split('\n').findIndex((l) => words.some((w) => l.toLowerCase().includes(w.toLowerCase()))); assert.equal(line, -1, `${f}:${line + 1} names something that isn't Cocos: move it into a profile (docs/PROFILES.md)`); }
});
test('a profile with a field nobody reads is refused; two that claim one project are too', () => {
  assert.throws(() => check({ kind: 'x', build: { redy() {} } }, 'f'), /build\.redy.*ready/); assert.throws(() => check({ detect() {} }, 'f'), /kind/); assert.throws(() => check({ kind: 'x', src: { setup: 1 } }, 'f'), /src\.setup/);
  const p = (kind, y) => ({ kind, detect: () => y }); assert.equal(pick([p('a', false), p('b', true)], '/x').kind, 'b'); assert.equal(pick([p('a', false), { kind: 'c' }], '/x'), null); assert.throws(() => pick([p('a', true), p('b', true)], '/x'), /a, b/);
});
test('the docs list the fields and flags there are', async () => {
  const fields = [...read('docs/PROFILES.md').matchAll(/^\| `([\w.]+)`/gm)].map((m) => m[1]).sort(), shape = read('lib/profile.mjs').match(/const SHAPE = (\{[\s\S]*?\});\n/)[1], S = new Function('return ' + shape)();
  assert.deepEqual(fields, Object.entries(S).flatMap(([k, v]) => (typeof v === 'object' ? Object.keys(v).map((x) => k + '.' + x) : [k])).sort());
  const doc = read('docs/RUNNING.md'); for (const f of ['run-src.mjs', 'run-build.mjs', 'run-many.mjs', 'tsc-diff.mjs', 'editor-build.mjs']) for (const m of read(f).matchAll(/--([a-z-]+)/g)) if (!['json', 'worker', 'porcelain', 'pretty', 'verify'].includes(m[1])) assert.ok(doc.includes('--' + m[1]), `docs/RUNNING.md doesn't have --${m[1]} (${f})`);
});
test('editor-build: finds the editor of this project; 36 is a success whatever the bridge says, a missing script is counted', async (t) => {
  const project = path.join(tmp(t), 'projet é'), log = path.join(project, 'temp/builder/log'); fs.mkdirSync(log, { recursive: true }); let answer, seen; const page = path.join(project, 'build/out/index.html'); fs.mkdirSync(path.dirname(page), { recursive: true }); fs.writeFileSync(page, '');
  const serve = (p) => new Promise((ok) => { const s = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; if (q.url === '/ready') return r.end(JSON.stringify({ ready: true, project: p, token: 'T' })); if (answer.body === 'drop') return q.socket.destroy(); seen = { token: [q.headers['x-bridge-token'], q.headers['x-coir-token']], ...JSON.parse(b) }; fs.writeFileSync(log + '/new.log', answer.log ?? ''); r.end(JSON.stringify(answer.body)); }).listen(0, '127.0.0.1', () => ok(s.address().port)); t.after(() => s.close()); });
  const ports = [await serve('/another/project'), await serve(project)], b = await findBridge(project, ports); assert.equal(b.port, ports[1]); assert.equal(await findBridge(project, [ports[0]]), null);
  const go = (body, text) => { answer = { body, log: text }; return build(b, project, 'out', { md5Cache: true }, 0); };
  for (const [body, ok] of [[{ ok: true, code: 36 }, true], [{ ok: false, code: 36 }, true], [{ ok: false, code: 34 }, false], [{ error: 'bad token' }, false]]) assert.equal((await go(body, 'build')).ok, ok, JSON.stringify(body)); // coir's bridge says ok:false with 36
  assert.equal((await go({ ok: true, code: 36 })).ok, false, 'no log: missing scripts can\'t be seen'); fs.rmSync(page); assert.equal((await go({ code: 36 }, 'build')).ok, false, 'no page'); fs.writeFileSync(page, '');
  assert.match((await go({ code: 34 }, 'x - error: Error: hook failed\n')).error, /hook failed/);
  await go({ code: 36 }, 'build'); assert.deepEqual(seen, { token: ['T', 'T'], platform: 'web-mobile', wait: true, debug: true, options: { md5Cache: true, debug: true, outputName: 'out' } }); const lost = await go({ code: 36 }, 'x\nMissing class: abc\n'); assert.deepEqual([lost.missing, lost.ok], [1, false]);
  const main = (body, text) => { answer = { body, log: text }; return run('editor-build.mjs', project, 'out', '--port', String(ports[1])); };
  const done = await main({ code: 36 }, 'build'), failed = await main({ code: 34 }, 'build'), gone = await main('drop'); assert.equal(done.code, 0, done.out); assert.equal(failed.code, 1, failed.out); assert.equal(gone.code, 2, gone.out); assert.match(gone.out, /can't run/);
});
test('editor-build through a build server without an editor: 36 with no builder log is a success, broken references are left empty as the editor does, a missing class fails', async (t) => {
  const project = path.join(tmp(t), 'game'), page = path.join(project, 'build/out/index.html'); fs.mkdirSync(path.dirname(page), { recursive: true }); fs.writeFileSync(page, ''); let answer, seen;
  const s = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; if (q.url === '/ready') return r.end(JSON.stringify({ ready: true, project, token: 'T', buildDir: path.join(project, 'build') })); seen = JSON.parse(b); r.end(JSON.stringify(answer)); });
  const port = await new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port))); t.after(() => s.close()); const b = await findBridge(project, [port]);
  const go = (body) => { answer = body; return build(b, project, 'out', {}, 0); };
  const done = await go({ ok: true, code: 36, missing: [{ uuid: 'u', usedBy: 'db://assets/a.prefab' }], missingClasses: [] }); assert.deepEqual([done.ok, done.missingAssets, seen.options.allowMissing], [true, 1, true]);
  assert.equal((await go({ ok: true, code: 36, missingClasses: ['A'] })).ok, false, 'a class is missing'); assert.equal((await go({ ok: true, code: 0 })).ok, false, 'only 36 is a success'); assert.match((await go({ ok: false, code: 34, error: 'hook failed' })).error, /hook failed/);
  fs.rmSync(page); assert.equal((await go({ ok: true, code: 36 })).ok, false, 'no page');
});
test('editor-build puts back only the .png.meta the build changed', (t) => {
  const d = tmp(t), p = path.join(d, 'game'), git = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a]), w = (f, s) => fs.writeFileSync(path.join(p, f), s), r = (f) => fs.readFileSync(path.join(p, f), 'utf8');
  fs.mkdirSync(p); for (const f of ['é 1.png.meta', 'mine.png.meta', 'a.ts']) w(f, 'old'); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  w('mine.png.meta', 'mine'); const before = dirty(p); for (const f of ['é 1.png.meta', 'mine.png.meta', 'a.ts']) w(f, 'build');
  assert.equal(restoreMeta(p, before), 1); assert.deepEqual([r('é 1.png.meta'), r('mine.png.meta'), r('a.ts')], ['old', 'build', 'build']);
});

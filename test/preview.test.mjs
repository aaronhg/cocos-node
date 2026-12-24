import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http';
import { ROOT, tmp, testFile, run, PROJECT, BUILD } from './helper.mjs';

const CACHE = ROOT + '/.cache';
test('preview: the made-up game starts from a server too, and what is changed there is what the next run sees', async (t) => {
  // the page as Creator 3.8.6 writes it (builtin/preview/static/views/script.ejs)
  const files = { '/': '<script src="/engine/bin/.cache/dev/preview/import-map.json" type="systemjs-importmap"></script><script src="/engine/bundled/index.js"></script><script name="setting" src="settings.js?scene=open"></script>',
    '/engine/bin/.cache/dev/preview/import-map.json': '{"imports":{"cc":"./cc.js"}}', '/engine/bundled/index.js': '', '/settings.js?scene=open': 'globalThis._CCSettings = {};', '/engine/bin/.cache/dev/preview/cc.js': 'System.register([], (e) => ({ execute() { e("v", 1); } }));',
    '/preview-app/main.js': fs.readFileSync(BUILD + '/index.js', 'utf8').replace('return { execute', '_e("main", async function (ui) { ui.showLoading(); ui.hideSplash(); ui.hintEmptyScene(); ui.reportLoadProgress(1); ui.isFullscreen(); globalThis.toolbar = true; }); return { execute').replace('function () {', 'function (_e) {') }, asked = [];
  const s = http.createServer((q, r) => { asked.push(q.method); const b = files[q.url]; r.writeHead(b === undefined ? 404 : 200); r.end(b); }); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); t.after(() => { s.close(); for (const x of fs.readdirSync(CACHE)) if (x.includes('_' + port + '_')) fs.rmSync(CACHE + '/' + x); }); const { port } = s.address();
  const f = testFile(tmp(t), 'p.mjs', 'return [{ name: "user " + a[0].acme.user + (a[0].acme.fresh ? " fresh" : ""), ok: a[0].acme.phase === "idle" && globalThis.toolbar === true }];'), go = () => run('run-build.mjs', f, `http://127.0.0.1:${s.address().port}`, '--project', PROJECT, '--profile', 'example');
  const one = await go(); assert.equal(one.code, 0, one.out); files['/preview-app/main.js'] = files['/preview-app/main.js'].replace("phase: 'boot'", "phase: 'boot', fresh: true"); const two = await go(); assert.match(two.out, /✓ user guest fresh/); assert.deepEqual([...new Set(asked)], ['GET']);
  delete files['/preview-app/main.js']; const gone = await go(); assert.equal(gone.code, 2, gone.out);
});

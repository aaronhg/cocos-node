// Where the page comes from, and how it starts. Everything else (fake GL, clock, mock server, the test runner) is the same for both.
//   build(dir)     a web-mobile build on disk; starts like its index.html: System.import('./index.js')
//   preview(url)   the editor's preview (http://127.0.0.1:7456), read with GETs only; starts like its page: the engine bundle, settings.js, then preview-app/main.js.
//                  Its bootstrap (preview-app/index.js) is skipped: that part only opens the socket.io link the editor reloads the page through, and the toolbar UI.
// A source: { modBase, read(url) → Buffer, rel(url) → path under the page, page() → index.html, boot(env), hide(id) of the preview }
//   urls the page asks for are 'http://localhost/x', '/x' or 'x'; module ids are modBase + path
const fs = require('fs'), path = require('path');
const BASE = 'http://localhost/', isUrl = (s) => /^[a-z][a-z0-9+.-]*:/i.test(s);
const enoent = (u, why) => Object.assign(new Error(`ENOENT: ${u}${why ? ' (' + why + ')' : ''}`), { code: 'ENOENT' });

exports.build = (dir) => { const root = path.resolve(dir), modBase = 'file://' + root + '/';
  const toFile = (u) => { let p = String(u); if (p.startsWith('file://')) return decodeURIComponent(p.slice(7)); if (p.startsWith(BASE)) p = p.slice(BASE.length); return path.join(root, decodeURIComponent(p.split(/[?#]/)[0])); };
  const rel = (u) => { const f = path.relative(root, path.isAbsolute(String(u)) && String(u).startsWith(root) ? String(u) : toFile(u)); return f.startsWith('..') ? String(u) : f; };
  const read = (u) => fs.readFileSync(toFile(u));
  return { modBase, read, rel, page: () => (fs.existsSync(path.join(root, 'index.html')) ? read('index.html').toString() : ''), boot: (env) => env.System.import('./index.js') }; };

exports.preview = (origin, { scene = '' } = {}) => { origin = String(origin).replace(/\/+$/, ''); const get = require('./http-sync.cjs')(), modBase = BASE;
  // the files the last run asked for are fetched all at once when this one starts (http-sync prefetch); this run's list is kept for the next
  const list = path.join(__dirname, '../.cache', ('preview-' + origin + '-' + scene).replace(/\W+/g, '_') + '.json'), asked = []; // one list per server and scene
  try { get.prefetch(JSON.parse(fs.readFileSync(list, 'utf8'))); } catch {}
  process.on('exit', () => { try { fs.mkdirSync(path.dirname(list), { recursive: true }); fs.writeFileSync(list, JSON.stringify([...new Set(asked)])); } catch {} });
  const rel = (u) => { let s = String(u); if (s.startsWith(BASE)) return s.slice(BASE.length); if (s.startsWith(origin + '/')) return s.slice(origin.length + 1); if (isUrl(s)) return s; return s.replace(/^\/+/, ''); };
  const read = (u) => { const r = rel(u).split('#')[0]; if (isUrl(r)) throw enoent(u, 'not on the page'); asked.push(origin + '/' + r); const res = get(origin + '/' + r); if (res.status !== 200) throw enoent(u, 'GET ' + res.status + (res.error ? ' ' + res.error : '')); return Buffer.from(res.body.buffer, res.body.byteOffset, res.body.length); };
  let html; const page = () => (html ??= read('').toString());
  // what the page does before window.onload, then its onload with our own stand-in for the toolbar
  const boot = async (env) => { const h = page(), G = globalThis;
    const eng = /<script src="([^"]*bundled\/index\.js)"/.exec(h)?.[1]; let set = /<script[^>]*name="setting"[^>]*src="([^"]+)"/.exec(h)?.[1];
    // the page starts the scene open in the editor; scene: 'db://…scene' or a uuid starts another (a build starts its launch scene)
    if (scene && set) { const scenes = JSON.parse(read('assets/main/config.json').toString()).scenes || {}, uuid = scenes[scene] || scene; if (/^db:/.test(uuid)) throw new Error(`no scene ${scene}; there are ${Object.keys(scenes).join(', ')}`); set = set.replace(/scene=[^&]*/, 'scene=' + encodeURIComponent(uuid)); }
    if (!eng || !set) throw new Error('preview page: engine bundle or settings.js not found (is a scene open in the editor?)');
    env.runCode(read(eng), eng); env.runCode(read(set), set); const settings = G._CCSettings;
    // the toolbar the page's main() reads; set the way a debug build's application.js sets them
    const ui = { debugMode: settings.debug ? 'INFO' : 'ERROR', gameCanvas: 'GameCanvas', showFps: !!settings.debug, frameRate: 60, isFullscreen: () => !!settings.exactFitScreen,
      showError: (m) => console.error('[preview]', m), showLoading() {}, hideSplash() {}, hintEmptyScene() {}, reportLoadProgress() {}, bindEngine() {} };
    // the engine, as the page's bootstrap imports it before main(); tools written against a build find it by the build's path (cocos-js/cc.js), so it is listed under that name too,
    //   first in the list: they look it up by scanning the modules, and in a build cc.js comes first
    const cc = await env.System.import('cc'), id = modBase + 'cocos-js/cc.js', mods = env.System._mods, rest = [...mods];
    mods.clear(); mods.set(id, { id, ns: cc, ran: true, deps: [], importers: [] }); for (const [k, v] of rest) mods.set(k, v);
    const { main } = await env.System.import('/preview-app/main.js'); main(ui, { settings }).catch((e) => console.error('[preview] main', e)); };
  // the engine's own modules (q-bundled:…): in a build they are all inside cc.js, so they are left out of the module list tools scan (System._mods); the page still uses them
  return { modBase, read, rel, page, boot, hide: (id) => id.startsWith('q-bundled:') }; };

exports.from = (where, opts) => (/^https?:\/\//.test(String(where)) ? exports.preview(where, opts) : exports.build(where));
// import maps the page declares (<script type="systemjs-importmap" src>), composed the way SystemJS does: in order, each target resolved through the maps before it
exports.importMaps = (src) => { const out = { imports: {}, scopes: {} }, h = src.page();
  const through = (t, scope) => (scope && out.scopes[scope]?.[t]) || out.imports[t] || t;
  for (const m of h.matchAll(/<script[^>]*>/g)) { if (!/type="systemjs-importmap"/.test(m[0])) continue; const u = /src="([^"]+)"/.exec(m[0])?.[1]; if (!u) continue;
    const base = new URL(u, src.modBase).href, j = JSON.parse(src.read(u).toString()), tgt = (v) => through(/^\.{0,2}\//.test(v) ? new URL(v, base).href : v);
    for (const [k, v] of Object.entries(j.imports || {})) out.imports[k] = tgt(v);
    for (const [s, map] of Object.entries(j.scopes || {})) { const sk = new URL(s, base).href, o = (out.scopes[sk] ||= {}); for (const [k, v] of Object.entries(map)) o[k] = tgt(v); } }
  return out; };

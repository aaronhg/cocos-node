// Source layer: loads a project's real TypeScript in Node. No build, no browser, no editor. Cocos Creator 3.x only.
//   const g = loadGame(<project, or its assets folder>, profile)
//   g.load('scripts/Player')   the module's exports: a path under assets/ ('db://assets/…' and 'assets/…' work too)
//   g.tick(seconds), g.now()   the virtual clock: setTimeout, setInterval and the director's scheduler
//   g.stubbed                  modules that didn't load and are an empty shell now. Look at it, or you may be testing a shell
//   …and what the profile's src.setup returns
// cc is a shell: any property is there and any call works, but nothing happens (only the director's scheduler really runs). An answer is another shell, which is truthy
// (or undefined, for a call with three arguments: that is how decorators are called), so it proves nothing:
// what is on screen, animation and hit tests need the build layer (run-build.mjs).
import fs from 'fs'; import path from 'path'; import vm from 'vm'; import crypto from 'crypto'; import { fileURLToPath } from 'url';
import * as TS from './typescript.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
let tsLib = null; // loaded only when a file isn't in the cache
const jsCache = new Map();
const TS_OPTS = { module: 'commonjs', target: 'es2020', experimentalDecorators: true, useDefineForClassFields: false, esModuleInterop: true };
// Compiled files are kept in .cache/ts/<sha1(TypeScript version + options + source)>.js for the next process. Written under another name and renamed, so nobody reads half a file
const TS_CACHE = path.join(HERE, '../.cache/ts'), TS_KEY = (TS.version ?? '?') + JSON.stringify(TS_OPTS);
const compile = (f) => { const s = fs.readFileSync(f, 'utf8'), k = f + s; if (!jsCache.has(k)) {
  const disk = path.join(TS_CACHE, crypto.createHash('sha1').update(TS_KEY + '\0' + s).digest('hex') + '.js'); let js;
  try { js = fs.readFileSync(disk, 'utf8'); } catch {
    js = (tsLib ??= TS.load()).transpileModule(s, { compilerOptions: TS_OPTS }).outputText;
    try { fs.mkdirSync(TS_CACHE, { recursive: true }); const tmp = disk + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, js); fs.renameSync(tmp, disk); } catch { } }
  jsCache.set(k, js); } return jsCache.get(k); };
// Once per process: open() again takes them from here, so a file a test changes in between is not read again
const scripts = new Map(), script = (f) => { let x = scripts.get(f); if (!x) scripts.set(f, x = new vm.Script(`(function(module,exports,require){${compile(f)}\n})`, { filename: f })); return x; };
const foundIn = new Map(); // project → where a module name leads
/** An empty shell that takes anything: new, extends, use as a decorator */
function blank(name = 'blank') {
  const own = new Map(); const base = class { }; let p;
  p = new Proxy(base, { get(t, k) { if (k === 'prototype') return t.prototype; if (k === Symbol.toPrimitive) return () => 0; if (typeof k === 'symbol') return t[k]; if (k === 'then') return undefined; if (k === 'name' || k === 'NAME') return name; if (['call', 'apply', 'bind'].includes(k)) return t[k] && Function.prototype[k].bind(p); if (!own.has(k)) own.set(k, blank(String(k))); return own.get(k); }, set(t, k, v) { own.set(k, v); return true; }, has: () => true,
    apply(t, self, args) { return args.length === 3 ? undefined : (args.length === 1 && typeof args[0] === 'function' && !(/^(delay|call|then)/.test(name))) ? args[0] : blank(name + '()'); }, construct(t, args, nt) { return nt === p || nt === undefined ? blank(name) : Reflect.construct(t, args, nt); } });
  return p;
}
/** The folder modules are found from: <project>/assets, or the folder itself (a copy without the assets) */
function sourceRoot(dir) { dir = path.resolve(dir); const a = path.join(dir, 'assets'); if (fs.existsSync(a)) return a; if (fs.existsSync(dir)) return dir; throw new Error('no such project: ' + dir); }
export function loadGame(dir0, profile = null) {
  const dir = sourceRoot(dir0); const cache = {}, stubbed = [], timers = []; let now = 0, id = 0;
  const later = (fn, s) => { timers.push({ id: ++id, at: now + (s || 0), fn }); return id; }; const cancel = (i) => { const k = timers.findIndex((t) => t.id === i); if (k >= 0) timers.splice(k, 1); };
  const cc = blank('cc');
  // director.getScheduler() is a scheduler on the virtual clock, so a game's own timers on top of it work (delay 0 runs at once, as in the engine)
  const FOREVER = 2 ** 31 - 1; const sched = [];
  const scheduler = { schedule(cb, target, interval = 0, repeat = FOREVER, delay = 0, paused = false) { this.unschedule(cb, target); const e = { cb, target, left: repeat >= FOREVER ? Infinity : repeat }; sched.push(e); const fire = () => { if (!sched.includes(e)) return; cb.call(target, interval); if (!sched.includes(e)) return; if (e.left-- > 0) e.t = later(fire, Math.max(interval, 1 / 60)); else sched.splice(sched.indexOf(e), 1); }; e.t = later(fire, delay || interval); },
    unschedule(cb, target) { for (const e of sched.filter((x) => x.cb === cb && x.target === target)) { cancel(e.t); sched.splice(sched.indexOf(e), 1); } },
    unscheduleAllForTarget(target) { for (const e of sched.filter((x) => x.target === target)) this.unschedule(e.cb, target); },
    isScheduled(cb, target) { return sched.some((x) => x.cb === cb && x.target === target); }, enableForTarget() { } };
  cc.director = Object.assign(blank('director'), { getScheduler: () => scheduler, getTotalTime: () => now * 1000 }); cc.macro = Object.assign(blank('macro'), { REPEAT_FOREVER: FOREVER });
  const quiet = { log() { }, warn() { }, error() { }, info() { }, debug() { }, group() { }, groupEnd() { }, time() { }, timeEnd() { } };
  const box = { console: quiet, setTimeout: (f, ms) => later(f, ms / 1000), clearTimeout: cancel, setInterval: (f, ms) => { const e = { }; const go = () => { f(); e.t = later(go, ms / 1000); }; e.t = later(go, ms / 1000); return e; }, clearInterval: (e) => e && cancel(e.t), performance: { now: () => now * 1000 }, cc, CC_EDITOR: false, DEBUG: false };
  for (const k of ['document', 'navigator', 'localStorage', 'sessionStorage', 'location', 'spine', 'dragonBones', ...(profile?.src?.globals ?? [])]) box[k] = blank(k);
  box.window = box.globalThis = box.self = box; vm.createContext(box);
  const extra = profile?.src?.setup?.({ box, run: (file) => vm.runInContext(fs.readFileSync(file, 'utf8'), box, { filename: String(file) }) }) ?? {}; // what the framework needs before any module loads; what it returns is added to the game object
  const found = foundIn.get(dir) ?? foundIn.set(dir, new Map()).get(dir), find = (s, from) => { const k = s + '\0' + path.dirname(from); if (!found.has(k)) found.set(k, find0(s, from)); return found.get(k); };
  const find0 = (s, from) => { const own = s.replace(/^(db:\/\/)?assets\//, ''), b = s.startsWith('.') ? path.resolve(path.dirname(from), s) : own !== s || (/^[^/]+\//.test(s) && fs.existsSync(path.join(dir, s.split('/')[0]))) ? path.join(dir, own) : null; if (!b) return null; for (const e of ['', '.ts', '/index.ts']) if (fs.existsSync(b + e) && fs.statSync(b + e).isFile()) return b + e; return null; };
  const shell = () => new Proxy({}, { get: (t, k) => k === '__esModule' ? true : typeof k === 'symbol' ? undefined : (t[k] ??= blank(String(k))) });
  const req = (s, from) => { if (s === 'cc') return cc; const f = find(s, from); if (!f) { stubbed.push(s + ' (not found)'); return shell(); } return run(f); };
  const run = (f) => { if (cache[f]) return cache[f].exports; const m = cache[f] = { exports: {} };
    try { script(f).runInContext(box)(m, m.exports, (s) => req(s, f)); } catch (e) { stubbed.push(`${path.relative(dir, f)} (${String(e.message).slice(0, 90)})`); m.exports = Object.assign(shell(), {}); }
    return m.exports; };
  return { dir, now: () => now, cc, stubbed, box, ...extra, load: (s) => { const f = find(s, dir + '/x') ?? find('assets/' + s, dir + '/x'); if (!f) throw new Error('no module ' + s); return run(f); },
    tick(s) { const end = now + s; for (; ;) { const t = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0]; if (!t) break; timers.splice(timers.indexOf(t), 1); now = Math.max(now, t.at); t.fn(); } now = end; } };
}

// Minimal browser surface for a Cocos web-mobile build, no dependencies.
const vm = require('vm');
// source: where the page's files come from (source.cjs). audioDur(arrayBuffer) → seconds: the engine ends a clip with a timer of buffer.duration, so a made-up length changes what is still playing
module.exports = function install({ source: src, width, height, search = '', audioDur, onMessage }) {
  const G = globalThis;
  const def = (k, v) => Object.defineProperty(G, k, { value: v, writable: true, configurable: true });
  const base = 'http://localhost/';
  const pass = (u) => /^(blob|data):/.test(String(u));
  // ---- clock -------------------------------------------------------------
  const clock = { now: 0, q: [], id: 1, raf: new Map() };
  const soon = G.setImmediate; // the real one: files arrive in real time
  { const t0 = Date.UTC(2026, 0, 1); // the same date and the same random numbers in every process
    let q = 1; clock.draws = 0; Math.random = () => { clock.draws++; q = (q + 0x6d2b79f5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    performance.now = () => clock.now; Date.now = () => t0 + Math.floor(clock.now);
    const add = (fn, ms, rep, a) => { const id = clock.id++; clock.q.push({ id, at: clock.now + Math.max(0, +ms || 0), fn, rep: rep ? Math.max(1, +ms || 1) : 0, a }); return id; };
    def('setTimeout', (fn, ms, ...a) => add(fn, ms, false, a)); def('setInterval', (fn, ms, ...a) => add(fn, ms, true, a));
    const clr = (id) => { clock.q = clock.q.filter((t) => t.id !== id); }; def('clearTimeout', clr); def('clearInterval', clr);
  }
  def('requestAnimationFrame', (fn) => { const id = clock.id++; clock.raf.set(id, fn); return id; });
  def('cancelAnimationFrame', (id) => clock.raf.delete(id));
  const flush = () => new Promise((r) => soon(r));
  const frame = async (dt = 1000 / 60, instead = null) => { // instead: what runs in this frame in place of requestAnimationFrame
    clock.now += dt;
    const due = clock.q.filter((t) => t.at <= clock.now).sort((a, b) => a.at - b.at);
    for (const t of due) { if (!clock.q.includes(t)) continue; if (t.rep) t.at += t.rep; else clock.q.splice(clock.q.indexOf(t), 1); (0, t.fn)(...t.a); }
    if (instead) instead(); else { const cbs = [...clock.raf.values()]; clock.raf.clear(); for (const f of cbs) f(clock.now); }
    await flush();
  };
  // ---- events / dom ------------------------------------------------------
  class ET { constructor() { this._l = {}; }
    addEventListener(t, f) { (this._l[t] ||= []).push(f); }
    removeEventListener(t, f) { this._l[t] = (this._l[t] || []).filter((x) => x !== f); }
    dispatchEvent(e) { if (!e.target) Object.defineProperty(e, 'target', { value: this, configurable: true, writable: true }); const on = this['on' + e.type]; if (on) on.call(this, e); for (const f of [...(this._l[e.type] || [])]) (f.handleEvent || f).call(this, e); return true; } }
  const style = () => new Proxy({ setProperty() {}, removeProperty() {}, getPropertyValue: () => '' }, { get: (t, k) => (k in t ? t[k] : ''), set: (t, k, v) => (t[k] = v, true) });
  class Node_ extends ET {} class Element extends Node_ {
    constructor(tag) { super(); this.tagName = (tag || 'div').toUpperCase(); this.nodeName = this.tagName; this.children = []; this.childNodes = this.children; this.style = style(); this.attributes = {}; this.parentElement = null; this.classList = { add() {}, remove() {}, contains: () => false }; this.dataset = {}; }
    get parentNode() { return this.parentElement; }
    appendChild(c) { this.children.push(c); c.parentElement = this; if (c.tagName === 'SCRIPT') loadScript(c); return c; } insertBefore(c) { return this.appendChild(c); } append(...c) { c.forEach((x) => this.appendChild(x)); }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentElement = null; return c; } remove() { this.parentElement?.removeChild(this); } contains() { return true; }
    setAttribute(k, v) { this.attributes[k] = v; } getAttribute(k) { return this.attributes[k] ?? null; } hasAttribute(k) { return k in this.attributes; } removeAttribute(k) { delete this.attributes[k]; }
    getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, width, height, right: width, bottom: height }; }
    get clientWidth() { return width; } get clientHeight() { return height; } get offsetWidth() { return width; } get offsetHeight() { return height; }
    querySelector(q) { return this.innerHTML && this.innerHTML.includes('<' + q) ? (this._q ||= new HTMLElement(q)) : null; } querySelectorAll() { return []; } getElementsByTagName() { return []; } focus() {} blur() {} click() {} }
  class HTMLElement extends Element {}
  class HTMLCanvasElement extends HTMLElement { constructor() { super('canvas'); this.width = 300; this.height = 150; }
    getContext(t) { if (t === '2d') return (this._2d ||= ctx2d(this)); return (this._gl ||= fakeGL(this, t)); } toDataURL(t) { return t === 'image/webp' ? 'data:image/webp;base64,' : 'data:,'; } setPointerCapture() {} }
  const ctx2d = (canvas) => { const noop = () => {}; const st = { canvas, font: '40px Arial', measureText: (s) => { const m = /(\d+(?:\.\d+)?)px/.exec(st.font); const px = m ? +m[1] : 40; let w = 0; for (const ch of String(s)) w += ch.charCodeAt(0) > 0x2e80 ? px : px * 0.55; return { width: w, actualBoundingBoxAscent: px * .8, actualBoundingBoxDescent: px * .2 }; },
      getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), createLinearGradient: () => ({ addColorStop: noop }) };
    return new Proxy(st, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => (t[k] = v, true) }); };
  const imgSize = (b) => { if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
    if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (i < b.length) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + l; } }
    if (b.slice(0, 4).toString() === 'RIFF') { const f = b.slice(12, 16).toString(); if (f === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]; if (f === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; } return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; } return [2, 2]; };
  const blobs = new Map();
  class HTMLImageElement extends HTMLElement { constructor() { super('img'); this.width = 0; this.height = 0; this.complete = false; }
    set src(u) { this._src = u; if (!u) return; let b, err; if (!pass(u)) try { b = src.read(u); } catch (e) { err = e; } soon(async () => { try { if (err) throw err; if (blobs.has(u)) b = Buffer.from(await blobs.get(u).arrayBuffer()); else if (!b) b = Buffer.from(u.split(',')[1], 'base64'); [this.width, this.height] = imgSize(b); this.naturalWidth = this.width; this.naturalHeight = this.height; this.complete = true; this.dispatchEvent({ type: 'load' }); } catch (e) { this.dispatchEvent({ type: 'error', error: e }); } }); }
    get src() { return this._src; } decode() { return Promise.resolve(); } }
  class HTMLScriptElement extends HTMLElement { constructor() { super('script'); } get src() { return this._src || ''; } set src(u) { this._src = String(u); } } class HTMLVideoElement extends HTMLElement { canPlayType() { return ''; } } class HTMLAudioElement extends HTMLElement { constructor(u) { super('audio'); this.duration = 1; this.volume = 1; if (u) this.src = u; } set src(u) { this._src = u; if (!u || pass(u)) return; let err; try { src.read(u); } catch (e) { err = e; } soon(() => { for (const t of err ? ['error'] : ['loadedmetadata', 'canplay', 'canplaythrough']) this.dispatchEvent({ type: t }); }); } get src() { return this._src; } canPlayType() { return 'probably'; } play() { return Promise.resolve(); } pause() {} load() {} }
  const runCode = (b, u) => { const r = src.rel(u); return vm.runInThisContext(String(b), { filename: /^(\/|[a-z][a-z0-9+.-]*:)/i.test(r) ? String(u) : base + r }); }; // stacks name the page's URL, as in a browser
  const loadScript = (s) => { let b, err; try { b = src.read(s.src); } catch (e) { err = e; } soon(() => { try { if (err) throw err; runCode(b, s.src); s.dispatchEvent({ type: 'load' }); } catch (e) { G.console.error('script ' + s.src + ': ' + (e?.message ?? e)); s.dispatchEvent({ type: 'error', error: e }); } }); };
  const canvas = new HTMLCanvasElement();
  canvas.id = 'GameCanvas'; canvas.width = width; canvas.height = height; const wrap = new HTMLElement('div'); wrap.id = 'Cocos3dGameContainer'; wrap.appendChild(canvas); const gd = new HTMLElement('div'); gd.id = 'GameDiv'; gd.appendChild(wrap); gd.setAttribute('cc_exact_fit_screen', 'true');
  const ids = { GameCanvas: canvas, Cocos3dGameContainer: wrap, GameDiv: gd };
  for (const m of src.page().matchAll(/<(\w+)[^>]*\sid="([^"]+)"/g)) ids[m[2]] ||= Object.assign(new HTMLElement(m[1]), { id: m[2], contentWindow: { postMessage() {}, location: { replace() {} } } });
  const mk = (t) => { t = String(t).toLowerCase(); return t === 'canvas' ? new HTMLCanvasElement() : t === 'img' ? new HTMLImageElement() : t === 'script' ? new HTMLScriptElement() : t === 'video' ? new HTMLVideoElement() : t === 'audio' ? new HTMLAudioElement() : new HTMLElement(t); };
  const document = new HTMLElement('#document'); Object.assign(document, { body: new HTMLElement('body'), head: new HTMLElement('head'), documentElement: new HTMLElement('html'), createElement: mk, createElementNS: (n, t) => mk(t), createTextNode: (t) => ({ t }), getElementById: (i) => ids[i] || null, querySelector: (q) => (/^canvas/.test(q) ? canvas : ids[q.replace('#', '')] || null), hidden: false, visibilityState: 'visible', readyState: 'complete', cookie: '', baseURI: base, URL: base, fonts: { load: () => Promise.resolve([]), add() {}, ready: Promise.resolve() }, hasFocus: () => true, currentScript: null, fullscreenEnabled: false });
  Object.assign(document.documentElement, { onmouseup: null, onmousedown: null, ontouchstart: null, onwheel: null, onkeydown: null }); Object.assign(document, { onmouseup: null, ontouchstart: null });
  document.body.appendChild(gd);
  const W = new ET();
  for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) def(k, W[k].bind(W));
  const classes = { EventTarget: G.EventTarget, Node: Node_, Element, HTMLElement, HTMLCanvasElement, HTMLImageElement, HTMLScriptElement, HTMLVideoElement, HTMLAudioElement, HTMLDivElement: HTMLElement, HTMLInputElement: HTMLElement, Image: HTMLImageElement, Audio: HTMLAudioElement };
  for (const k in classes) def(k, classes[k]);
  for (const k of ['MouseEvent', 'TouchEvent', 'KeyboardEvent', 'WheelEvent', 'PointerEvent', 'DeviceMotionEvent', 'ImageBitmap', 'FontFace', 'Animation']) def(k, class { constructor(t, o) { this.type = t; Object.assign(this, o); } load() { return Promise.resolve(this); } preventDefault() {} stopPropagation() {} });
  def('window', G); def('self', G); def('top', G); def('parent', { postMessage: (m) => { let o; try { o = JSON.parse(m); } catch { o = { name: String(m) }; } onMessage(o.name, o.data); } });
  def('WebSocket', class extends ET { constructor(u) { super(); this.url = String(u); this.readyState = 0; } send() {} close() {} }); def('document', document);
  def('location', { href: base + search, origin: 'http://localhost', protocol: 'http:', host: 'localhost', hostname: 'localhost', pathname: '/', search, hash: '', reload() {}, replace() {}, toString: () => base + search });
  def('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', language: 'en', languages: ['en'], platform: 'Linux x86_64', appVersion: '5.0', maxTouchPoints: 0, getGamepads: () => [], onLine: true, hardwareConcurrency: 4 });
  Object.assign(G, { innerWidth: width, innerHeight: height, outerWidth: width, outerHeight: height, devicePixelRatio: 1, scrollX: 0, scrollY: 0, pageXOffset: 0, pageYOffset: 0 });
  def('screen', { width, height, availWidth: width, availHeight: height, orientation: { type: 'portrait-primary', angle: 0, addEventListener() {}, removeEventListener() {} } });
  def('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })); def('getComputedStyle', () => style()); def('scrollTo', () => {}); def('alert', () => {}); def('focus', () => {});
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(String(k)) ?? null, setItem: (k, v) => void m.set(String(k), String(v)), removeItem: (k) => void m.delete(String(k)), clear: () => m.clear(), get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null }; };
  def('localStorage', store()); def('sessionStorage', store());
  URL.createObjectURL = (b) => { const u = 'blob:x/' + blobs.size; blobs.set(u, b); return u; }; URL.revokeObjectURL = () => {};
  // ---- network = filesystem ---------------------------------------------
  class XMLHttpRequest extends ET { constructor() { super(); this.readyState = 0; this.status = 0; this.responseType = ''; } open(m, u) { this.url = u; } setRequestHeader() {} overrideMimeType() {} getResponseHeader() { return null; } getAllResponseHeaders() { return ''; } abort() {}
    send() { let b, err; try { b = src.read(this.url); } catch (e) { err = e; } soon(async () => { try { if (err) throw err; this.status = 200; this.readyState = 4; const t = this.responseType; this.response = t === 'json' ? JSON.parse(b.toString()) : t === 'arraybuffer' ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : t === 'blob' ? new Blob([b]) : b.toString(); if (!t || t === 'text') this.responseText = this.response; } catch (e) { this.status = 404; this.readyState = 4; this.response = null; }
      this.dispatchEvent({ type: 'readystatechange' }); this.dispatchEvent({ type: 'load' }); this.dispatchEvent({ type: 'loadend' }); }); } }
  def('XMLHttpRequest', XMLHttpRequest);
  def('fetch', async (u) => { u = u.url || u; const f = String(u).split(/[?#]/)[0]; try { const b = src.read(u); await flush(); return new Response(b, { status: 200, headers: { 'content-type': f.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' } }); } catch { return new Response('', { status: 404 }); } });
  // ---- audio -------------------------------------------------------------
  const anode = () => new Proxy({ gain: { value: 1, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }, playbackRate: { value: 1 } }, { get: (t, k) => (k in t ? t[k] : k === 'connect' ? (x) => x : () => {}), set: (t, k, v) => (t[k] = v, true) });
  class AudioContext extends ET { constructor() { super(); this.state = 'running'; this.destination = anode(); this.sampleRate = 44100; } get currentTime() { return clock.now / 1000; } createGain() { return anode(); } createBufferSource() { return anode(); } createBuffer(d = 1) { return { duration: d, length: Math.round(d * 44100), numberOfChannels: 2, sampleRate: 44100, getChannelData: () => new Float32Array(1) }; } decodeAudioData(b, ok) { const r = this.createBuffer(audioDur(b) || 1); ok?.(r); return Promise.resolve(r); } resume() { if (this.state !== 'running') { this.state = 'running'; this.dispatchEvent(new Event('statechange')); } return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); } close() { return Promise.resolve(); } }
  def('AudioContext', AudioContext); def('webkitAudioContext', AudioContext);
  // ---- fake GL -----------------------------------------------------------
  class WebGLRenderingContext {} class WebGL2RenderingContext {}
  def('WebGLRenderingContext', WebGLRenderingContext); def('WebGL2RenderingContext', WebGL2RenderingContext);
  const GLE = require('./glenum.json'); Object.assign(GLE, { DEPTH_BITS: 3414, STENCIL_BITS: 3415, RED_BITS: 3410, GREEN_BITS: 3411, BLUE_BITS: 3412, ALPHA_BITS: 3413, SAMPLES: 32937, VERSION: 7938, RENDERER: 7937, VENDOR: 7936 });
  const P = { 7936: 'fake', 7937: 'fake-gl (node)', 7938: 'WebGL 2.0', 35724: 'WebGL GLSL ES 3.00', 3379: 4096, 34076: 4096, 32883: 2048, 35071: 2048, 34921: 16, 36347: 1024, 36349: 1024, 34930: 16, 35660: 16, 35661: 32, 34024: 4096, 35374: 24, 35375: 36, 35376: 65536, 35380: 256, 36063: 8, 34852: 8, 36183: 4, 3410: 8, 3411: 8, 3412: 8, 3413: 8, 3414: 24, 3415: 8, 3386: [4096, 4096] };
  const fakeGL = (canvas, type) => { let n = 0; const fns = { getParameter: (p) => P[p] ?? 0, getExtension: () => null, getSupportedExtensions: () => [], getContextAttributes: () => ({ alpha: true, stencil: true, depth: true }), isContextLost: () => false, getError: () => 0, getShaderParameter: () => true, getProgramParameter: (p, k) => (k === 35714 || k === 35715 ? true : 0), getShaderInfoLog: () => '', getProgramInfoLog: () => '', getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), checkFramebufferStatus: () => 36053, getUniformLocation: () => ({}), getAttribLocation: () => 0, getUniformBlockIndex: () => 0, fenceSync: () => ({}), clientWaitSync: () => 0x911A, getActiveUniform: () => null };
    const proto = type === 'webgl2' ? WebGL2RenderingContext.prototype : WebGLRenderingContext.prototype;
    return new Proxy(Object.assign(Object.create(proto), { canvas, drawingBufferWidth: canvas.width, drawingBufferHeight: canvas.height }), { get(t, k) { if (k in t) return t[k]; if (typeof k !== 'string') return undefined; if (/^[A-Z0-9_]+$/.test(k)) return (t[k] = GLE[k] ?? 100000 + n++); const f = fns[k] || (k.startsWith('create') ? () => ({}) : () => {}); return (t[k] = f); }, set: (t, k, v) => (t[k] = v, true) }); };
  // ---- System (the subset a Cocos build uses) -----------------------------
  const reg = new Map(), mods = new Map(); let anon = null;
  const pub = src.hide ? new Map() : mods; // System._mods, what tools scan: a source can leave out modules a build doesn't have as modules of their own (the preview's engine internals)
  const imap = require('./source.cjs').importMaps(src), modBase = src.modBase, isUrl = (s) => /^[a-z][a-z0-9+.-]*:\/\//i.test(s || ''); // the page's import maps, composed (a build has one; the preview three, plus a scope per project chunk)
  const resolve = (id, parent) => { if (reg.has(id)) return id; const sc = parent && imap.scopes[parent]; if (sc && sc[id]) return sc[id]; if (imap.imports[id]) return imap.imports[id];
    if (/^\.\.?\//.test(id) || id.startsWith('/')) return new URL(id, isUrl(parent) ? parent : modBase).href; return id; };
  const inst = (id) => { if (mods.has(id)) return mods.get(id); const m = { id, ns: {}, importers: [] }; mods.set(id, m); if (pub !== mods && !src.hide(id)) pub.set(id, m);
    m.ready = (async () => { if (!reg.has(id)) { if (!id.startsWith(modBase) && !id.startsWith('file:')) throw new Error('System: unresolved ' + id);
      anon = null; runCode(src.read(id), id); reg.set(id, anon || [[], () => ({})]); anon = null; }
      const [deps, decl] = reg.get(id); const exp = (k, v) => { if (typeof k === 'object') Object.assign(m.ns, k); else m.ns[k] = v; for (const s of m.importers) s(m.ns); return v; };
      const d = decl(exp, { id, import: (x) => System.import(x, id), meta: { url: id, resolve: (x) => resolve(x, id) } }); m.exec = d.execute; m.deps = deps.map((x) => inst(resolve(x, id)));
      m.deps.forEach((dep, i) => { const s = d.setters?.[i]; if (s) { dep.importers.push(s); s(dep.ns); } }); })();
    return m; };
  const link = async (m, seen = new Set()) => { if (seen.has(m)) return; seen.add(m); await m.ready; for (const d of m.deps) await link(d, seen); };
  const exec = async (m, seen = new Set()) => { if (seen.has(m)) return; seen.add(m); if (m.done) return m.done; for (const d of m.deps) await exec(d, seen); return (m.done ||= (async () => { if (m.exec) await m.exec.call(undefined); m.ran = true; })()); };
  const System = { register(n, d, f) { if (typeof n === 'string') reg.set(n, [d, f]); else anon = [n, d]; }, async import(id, parent) { const m = inst(resolve(id, parent)); await link(m); await exec(m); return m.ns; }, resolve, _mods: pub, get(id) { const m = mods.get(id); return m?.ran ? m.ns : undefined; }, has(id) { return !!mods.get(id)?.ran; }, *entries() { for (const [id, m] of mods) yield [id, m.ns]; } }; // entries(): like SystemJS (tools look up module exports)
  def('System', System);
  return { clock, frame, canvas, runCode, System };
};

// Opens a Cocos web-mobile build (or the editor's preview) in this process: the real engine on a fake browser (shim.cjs), nothing drawn.
// One clock: a frame is 1/60 s, a message on a MessageChannel takes one frame. Date and Math.random are fixed, so a fresh process gives the same game every time.
// What the game needs besides the engine (server, page around it, login, when it can be played) comes from the profile's build part: docs/PROFILES.md.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const READY_FRAMES = 7200, SETTLE_FRAMES = 120; // 2 minutes of game time to get ready; 2 seconds more, for what a game still sets up after that

/**
 * @param o { where: build folder or preview URL, project, profile: from profile.mjs or null, flags: the profile's own, search, scene,
 *            verbose: the game's console too, keepLog(stack) → true: print this console.log, frameMs() → ms of the next frame }
 * @returns { env, cc, names: what the profile gives tests, wall(): real ms since the start, close() }
 */
export async function openGame({ where, project, profile = null, flags = {}, search, scene, verbose = false, keepLog = null, frameMs = null }) {
  const B = profile?.build ?? {}, perf = performance.now.bind(performance), t0 = perf(), wall = () => Math.round(perf() - t0), say = console.log.bind(console);
  if (!verbose) { console.info = console.debug = console.warn = console.time = console.timeEnd = console.group = console.groupEnd = () => {}; console.log = (...a) => { if (keepLog?.(new Error().stack || '')) say(...a); }; }
  const source = require('./source.cjs').from(where, { scene });
  const ctx = { project, flags, ready: false, env: null, get cc() { return globalThis.cc; }, later: null,
    /** a message from the page around the game */
    post: (data) => ctx.later(() => dispatchEvent({ type: 'message', origin: 'http://localhost', data: JSON.stringify(data) }), 1) };
  const env = ctx.env = require('./shim.cjs')({ source, audioDur: clipLength, search: search ?? B.search ?? '', width: 1280, height: 720,
    onMessage: (name, data) => B.message?.(name, data, ctx) });
  const posted = []; globalThis.MessageChannel = class { constructor() { this.port1 = { onmessage: null, close() {} }; this.port2 = { postMessage: (data) => posted.push(() => this.port1.onmessage?.({ data })), close() {} }; } };
  ctx.later = globalThis.setTimeout; // the clock's own, before a game or a tool wraps it
  await B.boot?.(ctx); await source.boot(env);
  const ready = () => (B.ready ? B.ready(ctx) : !!globalThis.cc?.director?.getScene());
  let n = 0; while (!ready() && n++ < READY_FRAMES) { B.frame?.(ctx); await env.frame(); }
  if (!ready()) throw new Error(`not ready after ${READY_FRAMES / 60} s of game time: ${B.why?.(ctx) ?? 'no scene was opened'}${profile ? '' : ' (no profile)'}`);
  for (let i = 0; i < SETTLE_FRAMES; i++) await env.frame();
  await B.enter?.(ctx);
  const at = { game: env.clock.now / 1000, real: wall() };
  let alive = true; (async () => { while (alive) await env.frame(frameMs?.() ?? 1000 / 60, posted.shift()); })();
  return { env, cc: globalThis.cc, wall, readyAt: at, idle: () => B.idle?.(ctx) ?? true, names: B.context?.(ctx) ?? {}, note: () => B.note?.(ctx), say, close: () => { alive = false; } };
}

/** How long a clip lasts as the browser decodes it: what still plays decides what a game does next */
const clipLength = (ab) => { const b = Buffer.from(ab), isMp3 = (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0); return isMp3 ? require('./mp3-dur.cjs')(b) : null; };
export const isUrl = (s) => /^https?:\/\//.test(s);
export const placeOf = (s) => { if (isUrl(s)) return s; const d = path.resolve(s); if (!fs.existsSync(d)) throw new Error('no such build: ' + d); return d; };

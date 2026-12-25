// node editor-build.mjs <project> <output name> [--profile …]: a debug web-mobile build through the editor that is open, into <project>/build/<output name>
//   needs a bridge in the editor: cocos-bridge, or coir's own. The profile adds the build options and the extensions to wait for (editorBuild)
//   a script missing from the build (an extension that wasn't up yet) → wait a minute, build again, 3 times at most. exit 0 built, 1 failed, 2 no editor, or it went away
//   a build changes .png.meta files; the ones that were clean before are put back
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
import { parse } from './lib/cli.mjs'; import { find } from './lib/profile.mjs';
const PORTS = Array.from({ length: 59 }, (_, i) => 3780 + i); // cocos-bridge and coir look for a free one in 3789–3838; some below, for older ones
const real = (d) => { try { return fs.realpathSync(d); } catch { return null; } }; // a project another editor has open may be gone from disk

export async function findBridge(project, ports = PORTS) {
  const all = await Promise.all(ports.map(async (port) => { try { return { port, ...(await (await fetch(`http://127.0.0.1:${port}/ready`, { method: 'POST', signal: AbortSignal.timeout(1000) })).json()) }; } catch { return null; } })); // nobody there, or not a bridge
  return all.find((r) => r?.ready && r.token && real(r.project) === real(project)) ?? null;
}
/** One build. code 36 is the builder's success (34 failed, 32 bad options); coir's bridge calls every code but 0 a failure, so `ok` isn't read.
 *  Missing scripts are only in the log: without one the build isn't known to be good. Nor is one whose page is gone when the editor has settled */
export async function build(bridge, project, outputName, options, settle = 2000) {
  // A build server without an editor (docs/RUNNING.md) says in /ready where it builds. It writes no builder log: the missing classes are in the answer.
  // The editor builds on at a broken reference and leaves it empty; allowMissing asks the server for the same.
  const server = 'buildDir' in bridge;
  const t0 = Date.now(), res = await (await fetch(`http://127.0.0.1:${bridge.port}/build`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bridge-Token': bridge.token, 'X-Coir-Token': bridge.token },
    body: JSON.stringify({ platform: 'web-mobile', wait: true, debug: true, options: { ...options, ...(server && { allowMissing: true }), debug: true, outputName } }), signal: AbortSignal.timeout(600000) })).json();
  if (server) { const page = fs.existsSync(path.join(project, 'build', outputName, 'index.html')), missing = res.missingClasses?.length ?? 0;
    return { ok: res.code === 36 && page && !missing, code: res.code, error: res.error ?? (res.code === 36 && !page ? 'it says it built, but there is no index.html' : undefined), log: null, missing, missingAssets: res.missing?.length ?? 0 }; }
  if (res.code === 36) await new Promise((ok) => setTimeout(ok, settle)); // 3.8.6, asked for another build within a second of this one's end, runs this one again and stops halfway: an empty folder
  const dir = path.join(project, 'temp/builder/log'), logs = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).mtimeMs >= t0).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs) : [];
  const text = logs[0] ? fs.readFileSync(logs[0], 'utf8') : '';
  // the last one is "module not found" from an editor set to Chinese
  const missing = (text.match(/Missing class|is missing or invalid|\u627e\u4e0d\u5230\u6a21\u5757/g) || []).length;
  const page = fs.existsSync(path.join(project, 'build', outputName, 'index.html')), built = res.code === 36;
  const error = res.error ?? (!built ? text.match(/error: ?(Error: .*)/)?.[1] : !text ? 'it built, but there is no log, so missing scripts can\'t be seen' : !page ? 'the editor says it built, but there is no index.html' : undefined);
  return { ok: built && !!text && page && !missing, code: res.code, error, log: logs[0] ?? null, missing };
}
const git = (project, ...a) => execFileSync('git', ['-C', project, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
export const dirty = (project) => { try { return new Set(git(project, 'status', '--porcelain', '-z').split('\0').filter(Boolean)); } catch { return null; } }; // not a git project: nothing to put back
export function restoreMeta(project, before) { const after = dirty(project); if (!before || !after) return 0; const f = [...after].filter((l) => !before.has(l) && l.startsWith(' M ') && l.endsWith('.png.meta')).map((l) => ':(top,literal)' + l.slice(3)); if (f.length) git(project, 'checkout', '-q', '--', ...f); return f.length; }

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const { flags, rest: [dir, name], die } = parse(process.argv.slice(2), { profile: 'value', port: 'value' }, 'usage: node editor-build.mjs <project> <output name> [--profile …] [--port <the bridge\'s>]'); if (!dir || !name) die('a project and an output name are needed');
  process.on('uncaughtException', (e) => { console.log('can\'t run: ' + String(e?.stack || e).split('\n').slice(0, 3).join(' | ')); process.exit(2); });
  const t0 = Date.now(), say = (...x) => console.log(Math.round((Date.now() - t0) / 1000) + 's', ...x), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const project = path.resolve(dir), E = (await find(project, flags.profile))?.editorBuild ?? {}, before = dirty(project);
  let bridge; for (let i = 0; i < 100 && !(bridge = await findBridge(project, flags.port ? [+flags.port] : PORTS)); i++) { if (!i) say('waiting for the editor\'s bridge (5 minutes at most)'); await sleep(3000); }
  if (!bridge) { console.log('✗ no editor has this project open, or it has no bridge'); process.exit(2); } say('bridge', bridge.port);
  // an extension's scripts are in the import map once it is up
  const maps = () => { const d = path.join(project, 'temp/programming/packer-driver/targets'); return fs.existsSync(d) ? fs.readdirSync(d).map((t) => path.join(d, t, 'import-map.json')).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n') : ''; };
  for (let i = 0; i < 100; i++) { const m = maps(), left = (E.extensions ?? []).filter((x) => !m.includes(x)); if (!left.length) break; if (i % 10 === 0) say('waiting for extensions', left.join(', ')); await sleep(6000); }
  let ok = false; try { for (let k = 1; k <= 3; k++) { say(`build starts (try ${k})`); const r = await build(bridge, project, name, E.options?.(project) ?? {});
      say(r.ok ? 'build ok' : 'build failed', 'code', r.code, r.error ?? '', 'missing scripts', r.missing, r.log ?? '(no log)', r.missingAssets ? `; ${r.missingAssets} broken references left empty, as the editor does` : ''); if (r.ok) { ok = true; break; } if (!r.missing) break; // failed for another reason: again gives the same
      if (k < 3) { say('scripts are missing: building again in 60 s'); await sleep(60000); } } } finally { const n = restoreMeta(project, before); if (n) say(`put back ${n} .png.meta the build changed`); }
  process.exit(ok ? 0 : 1);
}

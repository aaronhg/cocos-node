// Finding the profile of a project. Everything that isn't Cocos itself (the game framework, its server, the page around it, editor extensions) is told here
// by a profile: profiles/<name>/index.mjs, reference in docs/PROFILES.md. Without one, a plain Cocos project still runs.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../profiles');

const SHAPE = { kind: 'string', detect: 'function', flags: 'object',
  build: { search: 'string', boot: 'function', message: 'function', frame: 'function', ready: 'function', why: 'function', enter: 'function', idle: 'function', context: 'function', note: 'function' },
  src: { globals: 'object', setup: 'function' }, editorBuild: { extensions: 'object', options: 'function' } };
/** a key nobody reads is a hook that never runs, so it is refused */
export function check(p, where, shape = SHAPE, at = '') {
  if (!p || typeof p !== 'object') throw new Error(`profile ${where}${at ? ': ' + at : ': the default export'} must be an object`);
  for (const [k, v] of Object.entries(p)) { const want = shape[k];
    if (!want) throw new Error(`profile ${where}: there is no field ${at}${k}; there are ${Object.keys(shape).join(', ')}`);
    if (typeof want === 'object') check(v, where, want, at + k + '.'); else if (typeof v !== want) throw new Error(`profile ${where}: ${at}${k} must be a ${want}`); }
  if (!at && !p.kind) throw new Error(`profile ${where}: kind is missing`);
  return p;
}
const load = async (file) => check((await import(pathToFileURL(file))).default, file);

/** All installed profiles (the example is only a format, it is never picked by itself). A folder without index.mjs is something else that is private to this machine */
export async function installed(dir = DIR) {
  const out = []; for (const d of fs.readdirSync(dir).sort()) { const f = path.join(dir, d, 'index.mjs'); if (d !== 'example' && fs.existsSync(f)) out.push(await load(f)); } return out;
}
/** want: a name under profiles/, a path, or 'none'; left out: the one whose detect(project) is true. Returns null for a plain Cocos project */
export function pick(list, project) {
  const hit = list.filter((p) => p.detect?.(project));
  if (hit.length > 1) throw new Error(`${hit.length} profiles claim ${project}: ${hit.map((p) => p.kind).join(', ')}; choose with --profile`);
  return hit[0] ?? null;
}
export async function find(project, want, dir = DIR) {
  if (want === 'none') return null; if (!want) return pick(await installed(dir), project);
  const at = [path.join(dir, want, 'index.mjs'), path.resolve(want, 'index.mjs'), path.resolve(want)].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  if (!at) throw new Error(`no profile ${want}; installed: ${fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'index.mjs'))).join(', ')}`);
  return load(at);
}

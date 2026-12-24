import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
for (const k in process.env) if (k.startsWith('GIT_')) delete process.env[k]; // inside a git hook these point the tests' git at this repo
export const ROOT = path.resolve(import.meta.dirname, '..'), FIX = path.join(import.meta.dirname, 'fixture'), PROJECT = FIX + '/project', BUILD = FIX + '/build';
export const tmp = (t) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cocos-node-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
/** runs a script of this repo, with the fixture's compiler: no editor, no real project */
export const run = (file, ...args) => new Promise((ok) => { const c = spawn(process.execPath, [path.join(ROOT, file), ...args], { env: { ...process.env, COCOS_CREATOR: FIX + '/creator' }, timeout: 30000 }); let out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => (out += d)); c.on('close', (code) => ok({ code, out })); });
/** a test file with this body; `open` or the build layer's names are in `a` */
export const testFile = (dir, name, body) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `export const test = async (...a) => { ${body} };\n`); return f; };
export const src = (f, ...x) => run('run-src.mjs', f, PROJECT, '--profile', 'example', ...x);
export const build = (f, ...x) => run('run-build.mjs', f, BUILD, '--project', PROJECT, '--profile', 'example', ...x);

// Type check that reports only new errors. Usage: docs/RUNNING.md
//   The source layer compiles without checking types; this does. A project may have hundreds of type errors already, so both sides are checked and only what the later one has more of is listed.
//   Two errors are the same when file, code and message are; line numbers move. One more of the same is one new error, with the later side's line.
//   Cocos' type declarations are in temp/, which the editor writes (not in git): taken from the side that has temp/tsconfig.cocos.json, or from --decl.
//   Changes no file of the project: its config goes to a temp folder that is removed. Exit 0 nothing new, 1 something new, 2 can't run
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
import { parse } from './lib/cli.mjs'; import { need, load } from './lib/typescript.mjs';
const { flags, rest: [from, to, ...more], die } = parse(process.argv.slice(2), { decl: 'value' }, 'usage: node tsc-diff.mjs <start point> <now> [--decl <a project with temp/>]');
if (!to || more.length) die('two folders are needed: the start point and now');
let TS, ts; try { TS = need(); ts = load(); } catch (e) { console.error('can\'t run: ' + e.message); process.exit(2); }
for (const d of [from, to]) if (!fs.existsSync(d)) die('no such project: ' + d);
const before = fs.realpathSync(from), after = fs.realpathSync(to); // tsc prints real paths; through a link every error would look like another project's
const hasDecl = (d) => d && fs.existsSync(path.join(d, 'temp/tsconfig.cocos.json'));
const decl = [flags.decl && fs.existsSync(flags.decl) && fs.realpathSync(flags.decl), after, before].find(hasDecl);
if (!decl) { console.error('can\'t run: neither side has temp/tsconfig.cocos.json (the editor writes it): add --decl <a copy of the project the editor has opened>'); process.exit(2); }
const readJson = (f) => { const r = ts.readConfigFile(f, ts.sys.readFile); if (r.error) throw new Error(f + ': ' + ts.flattenDiagnosticMessageText(r.error.messageText, ' ')); return r.config; };
const cocos = readJson(path.join(decl, 'temp/tsconfig.cocos.json')).compilerOptions || {};

async function check(dir) {
  const own = fs.existsSync(path.join(dir, 'tsconfig.json')) ? readJson(path.join(dir, 'tsconfig.json')).compilerOptions || {} : {};
  const paths = {}; // paths like db://assets/* lead into the decl project: point them here. The project's own are relative to baseUrl, this folder
  for (const [k, v] of Object.entries(cocos.paths || {})) paths[k] = v.map((p) => (p.startsWith(decl + '/') ? dir + p.slice(decl.length) : p));
  Object.assign(paths, own.paths || {});
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-diff-'));
  const cfg = { compilerOptions: { ...cocos, ...own, baseUrl: dir, paths, noEmit: true, types: (cocos.types || []).map((t) => path.join(decl, t)) },
    include: [path.join(dir, 'assets/**/*.ts'), path.join(dir, 'extensions/*/assets/**/*.ts')], exclude: ['node_modules', 'library', 'temp', 'build'].map((x) => path.join(dir, '**', x)) };
  fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify(cfg));
  const r = await new Promise((ok) => { const r = { stdout: '', stderr: '' }, c = spawn(process.execPath, [path.join(TS, 'bin/tsc'), '-p', path.join(tmp, 'tsconfig.json'), '--pretty', 'false'], { cwd: dir }); for (const k of ['stdout', 'stderr']) c[k].setEncoding('utf8').on('data', (d) => (r[k] += d)); c.on('error', (error) => ok({ ...r, error })).on('close', (status, signal) => ok({ ...r, status, signal })); }); // tsc prints paths relative to cwd
  fs.rmSync(tmp, { recursive: true, force: true });
  if (r.error) throw r.error;
  if (r.signal || r.status > 2) throw new Error(`tsc died while checking ${dir} (${r.signal ?? 'exit ' + r.status}): ${r.stderr.split('\n').find((l) => l.trim())?.slice(0, 160) ?? ''}`); // it exits 0–2 when it got to the end
  const errs = [];
  for (const line of (r.stdout + r.stderr).split('\n')) { const m = line.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/); if (!m) continue;
    const file = path.relative(dir, path.resolve(dir, m[1])); if (file.startsWith('..')) continue; // declarations of the decl project and the engine don't count
    errs.push({ file, line: +m[2], code: m[4], msg: m[5], key: file + '|' + m[4] + '|' + m[5] }); }
  // with a syntax error in any file, tsc leaves out the type check of all of them
  const broken = [...new Set(errs.filter((e) => /^TS1\d{3}$/.test(e.code)).map((e) => e.file))].filter((f) => ts.createSourceFile(f, fs.readFileSync(path.join(dir, f), 'utf8'), 99).parseDiagnostics.length);
  if (broken.length) throw new Error(`${dir} has syntax errors, so tsc checks no types: ${errs.filter((e) => broken.includes(e.file)).slice(0, 5).map((e) => `${e.file}:${e.line} ${e.msg}`).join('; ')}`);
  const general = (r.stdout + r.stderr).split('\n').filter((l) => /^error TS\d+/.test(l)); // errors of the config, in no file
  if (r.status && !errs.length && !general.length && !/error TS\d+/.test(r.stdout)) throw new Error(`tsc failed on ${dir} (exit ${r.status}) with no error this can read`);
  return { errs, general };
}

const t0 = Date.now(); let A, B;
try { const both = await Promise.allSettled([check(before), check(after)]); for (const x of both) if (x.reason) throw x.reason; [A, B] = both.map((x) => x.value); } catch (e) { console.error('can\'t run: ' + e.message); process.exit(2); }
const left = new Map(); for (const e of A.errs) left.set(e.key, (left.get(e.key) || 0) + 1);
const added = []; for (const e of B.errs) { const n = left.get(e.key) || 0; if (n > 0) left.set(e.key, n - 1); else added.push(e); }
const fixed = [...left.values()].reduce((s, n) => s + n, 0);
console.log(`type errors: start point ${A.errs.length}, now ${B.errs.length}; new ${added.length}, gone ${fixed} (declarations from ${decl}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
for (const e of added) console.log(`✗ ${e.file}:${e.line} ${e.code} ${e.msg}`);
const newGeneral = B.general.filter((l) => !A.general.includes(l)); for (const l of newGeneral) console.log('✗ ' + l);
process.exit(added.length || newGeneral.length ? 1 : 0);

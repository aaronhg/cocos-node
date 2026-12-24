// The TypeScript that comes with Cocos Creator, so nothing has to be installed. COCOS_CREATOR=<…/CocosCreator.app> picks one; otherwise the newest installed.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const ROOT = '/Applications/Cocos/Creator', IN = 'Contents/Resources/resources/3d/engine/node_modules/typescript';
const newest = () => { try { return fs.readdirSync(ROOT).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((v) => path.join(ROOT, v, 'CocosCreator.app')); } catch { return []; } }; // not there: said below
const TS_DIR = (process.env.COCOS_CREATOR ? [process.env.COCOS_CREATOR] : newest()).map((a) => path.join(a, IN)).find((d) => fs.existsSync(d)) ?? null;
export const version = TS_DIR && JSON.parse(fs.readFileSync(path.join(TS_DIR, 'package.json'), 'utf8')).version;
export const need = () => { if (!TS_DIR) throw new Error(`no TypeScript of a Cocos Creator in ${process.env.COCOS_CREATOR || ROOT}; say where with COCOS_CREATOR=<…/CocosCreator.app>`); return TS_DIR; };
export const load = () => createRequire(import.meta.url)(need());

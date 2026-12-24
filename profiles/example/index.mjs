// The FORMAT of a profile, on a made-up framework ("Acme"). Copy the folder to profiles/<name>/ (git-ignored) and write your own. Every field is optional but kind.
// Reference: docs/PROFILES.md. The tests run this one on a made-up build (test/fixture), so what it shows works.
import fs from 'node:fs'; import path from 'node:path';
export default {
  kind: 'acme',
  // is this project built on it? The first look at a project, so it must be cheap and change nothing
  detect: (project) => fs.existsSync(path.join(project, 'assets/acme')),
  // flags run-build.mjs takes besides its own; the values arrive in ctx.flags
  flags: { user: 'who logs in (default: guest)' },
  build: {
    search: '?lang=en',                                   // the page's query, when --search isn't given
    // before the page's own scripts: a server in place of the real one, what the page around the game defines
    boot(ctx) { globalThis.ACME_USER = ctx.flags.user ?? 'guest'; },
    // the game told the page around it something (parent.postMessage): answer with ctx.post
    message(name, data, ctx) { if (name === 'acme.hello') ctx.post({ name: 'acme.welcome', data: { user: globalThis.ACME_USER } }); if (name === 'acme.ready') ctx.ready = true; },
    ready: (ctx) => ctx.ready,                            // it can be entered now
    why: () => 'no acme.ready from the game',             // said when that never comes
    enter() { globalThis.acme.start(); },                 // past the title screen
    idle: () => globalThis.acme.phase === 'idle',         // waiting for the player: the test starts here
    context: () => ({ acme: globalThis.acme }),           // names added to what the test gets
  },
  src: {
    globals: ['AcmeSDK'],                                 // globals the scripts mention: empty shells
    setup: ({ box }) => { const sent = []; box.acmeBus = { emit: (name) => sent.push(name) }; return { sent }; }, // added to the game object
  },
  editorBuild: { extensions: [], options: () => ({ packages: {} }) },
};

# cocos-node

Runs a Cocos Creator 3.x game in Node, without a browser, to test what it does: its TypeScript as it is, or a web-mobile build with
the real engine and nothing drawn. For AI agents and scripts. No dependencies; Node 22.15 or newer.

```bash
node run-src.mjs   <test.mjs> <project>                      # the source, no build
node run-build.mjs <test.mjs> <build> --project <project>    # a build, or the open editor's preview
```

Working on the code: [`CLAUDE.md`](CLAUDE.md). Writing and running tests: [`docs/RUNNING.md`](docs/RUNNING.md). A game on a framework
of its own: [`docs/PROFILES.md`](docs/PROFILES.md). MIT.

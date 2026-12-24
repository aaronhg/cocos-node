// Arguments of every runner. A flag nobody reads is refused: a mistyped --strict would switch the check off and nobody would see it.
//   spec: { name: 'bool' | 'value' }; usage: printed with the error. Returns { flags: { name: true | string }, rest: [positional…] }
export function parse(argv, spec, usage) {
  const flags = {}, rest = [];
  const die = (why) => { console.error(`✗ ${why}\nflags: ${Object.keys(spec).map((k) => '--' + k).join(', ')}\n${usage}`); process.exit(2); };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]; if (!a.startsWith('--')) { rest.push(a); continue; }
    const k = a.slice(2); if (!Object.hasOwn(spec, k)) die(`there is no flag ${a}`);
    if (spec[k] === 'bool') { flags[k] = true; continue; }
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) die(`${a} needs a value`);
    flags[k] = argv[++i];
  }
  return { flags, rest, die };
}
/** flags back into arguments, for a second process; `without` are left out */
export const toArgs = (flags, without = []) => Object.entries(flags).filter(([k]) => !without.includes(k)).flatMap(([k, v]) => (v === true ? ['--' + k] : ['--' + k, v]));

const { helper } = require('acme/helper'); // "TypeScript" for the made-up compiler below, which changes nothing
exports.play = () => { acmeBus.emit('play'); return helper(); };

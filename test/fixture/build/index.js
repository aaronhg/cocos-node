// A made-up build: enough of an engine for the runner (a scene, frames) and a made-up framework that needs its profile to get ready
System.register([], function () { return { execute: function () {
  var scene = null, frames = 0; globalThis.cc = { director: { getScene: function () { return scene; }, getTotalFrames: function () { return frames; } } };
  globalThis.acme = { phase: 'boot', user: null, start: function () { setTimeout(function () { acme.phase = 'idle'; }, 500); } };
  addEventListener('message', function (e) { var m = JSON.parse(e.data); if (m.name === 'acme.welcome') { acme.user = m.data.user; acme.phase = 'title'; parent.postMessage(JSON.stringify({ name: 'acme.ready' })); } });
  parent.postMessage(JSON.stringify({ name: 'acme.hello' }));
  (function loop() { frames++; if (frames === 3) scene = { name: 'main' }; requestAnimationFrame(loop); })();
} }; });

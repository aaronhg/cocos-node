// Synchronous GET for the preview source: a worker does the fetch, this thread waits on it (Atomics.wait).
// The page asks for files the way a build reads them from disk: in the middle of the game's frame, with the game's clock stopped while it waits.
// prefetch(urls): the worker starts these GETs at once (8 at a time) and keeps the answers; a later get() of one of them takes its answer instead of asking again.
//   Only a speed-up: what the page gets is still what the server answered during this run, and the page still asks for each file at its own moment.
const { Worker, MessageChannel, receiveMessageOnPort } = require('node:worker_threads');
module.exports = function httpSync() {
  const { port1, port2 } = new MessageChannel(), flag = new Int32Array(new SharedArrayBuffer(4));
  const w = new Worker(`const { workerData: { port, flag } } = require('node:worker_threads'); const kept = new Map();
    const one = async (u) => { let err; for (let k = 0; k < 4; k++) { try { const res = await fetch(u); return { status: res.status, body: new Uint8Array(await res.arrayBuffer()) }; } catch (e) { err = e; if (k < 3) await new Promise((r) => setTimeout(r, 150 * (k + 1) ** 2)); } } return { status: 0, error: String(err) + (err && err.cause ? ' (' + (err.cause.code || err.cause) + ')' : '') }; }; // connection-level failure (status 0): retried 3 times, 0.15/0.6/1.35 s apart — a Mac up for weeks runs out of local ports (TIME_WAIT) and a GET fails now and then
    port.on('message', async (m) => { if (m.prefetch) { const q = m.prefetch.map((u) => { let p; const start = () => (p ??= one(u)); kept.set(u, start); return start; });
        await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) await q.shift()(); })); return; }
      const start = kept.get(m.get); kept.delete(m.get); const r = await (start ? start() : one(m.get)); // asked for before its turn in the queue: get it now
      port.postMessage(r, r.body ? [r.body.buffer] : []); Atomics.store(flag, 0, 1); Atomics.notify(flag, 0); });`, { eval: true, workerData: { port: port2, flag }, transferList: [port2] });
  w.unref(); port1.unref();
  const get = (u) => { Atomics.store(flag, 0, 0); port1.postMessage({ get: u }); if (Atomics.wait(flag, 0, 0, 30000) === 'timed-out') throw new Error('GET timed out: ' + u);
    return receiveMessageOnPort(port1).message; };
  get.prefetch = (urls) => port1.postMessage({ prefetch: urls });
  return get;
};

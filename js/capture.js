// The page side of a capture file: hand the bytes to the worker, wait for the
// rows, and give up after a while with a message a person can read.
//
//   const res = await runCapture(file, (text) => say(text));
//   res.csv / res.rows / res.links / res.line
export function runCapture(file, onStatus = () => {}, { limit = 400, timeout = 180000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error('no file')); return; }
    if (!/\.(pcap|pcapng|cap)$/i.test(file.name || '')) {
      reject(new Error('choose a .pcap or .pcapng file'));
      return;
    }
    let worker;
    try {
      worker = new Worker(new URL('./capture-worker.js', import.meta.url), { type: 'module' });
    } catch (err) {
      reject(new Error(`the capture worker did not start (${err.message})`));
      return;
    }
    let done = false;
    const stop = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker.terminate();
      fn(value);
    };
    const timer = setTimeout(() => stop(reject, new Error('the capture took too long; try a smaller file')), timeout);
    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === 'status') { onStatus(String(msg.text || '')); return; }
      if (msg.type === 'done') { stop(resolve, msg.result); return; }
      if (msg.type === 'error') stop(reject, new Error(msg.message || 'the capture failed'));
    };
    worker.onerror = (event) => stop(reject, new Error(event.message || 'the capture worker failed'));
    file.arrayBuffer()
      .then((buf) => worker.postMessage({ bytes: buf, name: file.name, limit }, [buf]))
      .catch((err) => stop(reject, err));
  });
}

// WBcraft engine — JavaScript glue for the Rust/WASM build (alpha).
//
// The wasm has no imports and a tiny ABI: JSON in and out through linear
// memory. This module hides alloc/dealloc and exposes a small class.
//
//   import { loadEngine } from './engine.js';
//   const engine = await loadEngine();            // fetches ./wbcraft_engine.wasm
//   engine.load({ items: [] });
//   engine.apply('add', { type: 'note', text: 'hi' });
//   const scene = engine.scene();                  // board + links + bounds
//
// In Node, pass bytes so nothing has to fetch:
//   const engine = await loadEngine(readFileSync(new URL('./wbcraft_engine.wasm', import.meta.url)));

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class Engine {
  constructor(instance) {
    this.instance = instance;
    this.wasm = instance.exports;
    if (!this.wasm.memory) throw new Error('engine wasm has no memory export');
  }

  get version() {
    return this.info().version;
  }

  // Write a JS value into wasm memory; caller must free with _free.
  _write(value) {
    const bytes = encoder.encode(typeof value === 'string' ? value : JSON.stringify(value));
    const ptr = this.wasm.alloc(bytes.length);
    new Uint8Array(this.wasm.memory.buffer, ptr, bytes.length).set(bytes);
    return { ptr, len: bytes.length };
  }

  _free(handle) {
    this.wasm.dealloc(handle.ptr, handle.len);
  }

  _read() {
    const ptr = this.wasm.out_ptr();
    const len = this.wasm.out_len();
    const bytes = new Uint8Array(this.wasm.memory.buffer, ptr, len);
    return JSON.parse(decoder.decode(bytes));
  }

  _call(fn, payload) {
    const handle = this._write(payload);
    let status;
    try {
      status = this.wasm[fn](handle.ptr, handle.len);
    } finally {
      this._free(handle);
    }
    const out = this._read();
    if (status !== 0 || out.ok === false) {
      throw new Error(out.error || `engine call ${fn} failed`);
    }
    return out;
  }

  load(board) {
    return this._call('load', typeof board === 'string' ? JSON.parse(board) : board);
  }

  apply(cmd, args = {}) {
    return this._call('apply', { cmd, args });
  }

  // Convenience: the command surface without the wrapper object.
  add(item) {
    return this.apply('add', item).item;
  }

  update(id, patch) {
    return this.apply('update', { id, ...patch }).item;
  }

  move(id, dx, dy) {
    return this.apply('move', { id, dx, dy });
  }

  resize(id, w, h) {
    return this.apply('resize', { id, w, h });
  }

  remove(id) {
    return this.apply('rm', { id });
  }

  info() {
    return this._call('apply', { cmd: 'info', args: {} });
  }

  state() {
    this.wasm.state();
    return this._read();
  }

  scene() {
    this.wasm.scene_out();
    return this._read();
  }
}

export async function loadEngine(source) {
  if (source instanceof WebAssembly.Instance) return new Engine(source);
  const input =
    source === undefined
      ? await fetch(new URL('./wbcraft_engine.wasm', import.meta.url)).then((r) => {
          if (!r.ok) throw new Error(`could not load wasm: ${r.status}`);
          return r.arrayBuffer();
        })
      : source instanceof ArrayBuffer || ArrayBuffer.isView(source)
        ? source
        : await fetch(source).then((r) => r.arrayBuffer());
  const { instance } = await WebAssembly.instantiate(input, {});
  return new Engine(instance);
}

export const createEngine = loadEngine;
export { Engine };

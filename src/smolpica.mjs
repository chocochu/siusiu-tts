// Both single-speaker GGUFs use voice index 0. Their checked syllable policies differ.
export const sampleRate = 24000;
const models = {
  hk_m1: "d6a675e7b393ea687ee8834a928cbd100efb1b97147934d6fc70328a0e9a5f99",
  hk_f1: "2f18fb16778da2d2e77cb3bca75a56d36b4ba81ea517201a9cb4ce66ccc9c8be",
};

async function fetchFile(name) {
  const response = await fetch(new URL("../runtime/" + name, import.meta.url));
  if (!response.ok) throw new Error("Could not load runtime/" + name + " (" + response.status + ")");
  return new Uint8Array(await response.arrayBuffer());
}

// Keep only pointers across WASM calls. Growing memory invalidates typed-array views.
function temporary(wasm, run) {
  const blocks = [];
  function alloc(size) {
    const ptr = wasm.blood_alloc(size, 16) >>> 0;
    if (!ptr) throw new Error("WebAssembly ran out of memory.");
    blocks.push([ptr, size]);
    return ptr;
  }
  function copy(bytes) {
    const ptr = alloc(bytes.byteLength);
    new Uint8Array(wasm.memory.buffer, ptr, bytes.byteLength).set(bytes);
    return [ptr, bytes.byteLength];
  }
  try {
    return run(alloc, copy);
  } finally {
    for (const [ptr, size] of blocks.reverse()) wasm.blood_free(ptr, size);
  }
}

async function instantiate(bytes, entry, ...args) {
  const { instance } = await WebAssembly.instantiate(bytes);
  const wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  const handle = temporary(wasm, (_, copy) => wasm[entry](...args.flatMap(copy)));
  if (handle === 0n) throw new Error(entry + " failed. Check the runtime files.");
  return { wasm, handle };
}

function query({ wasm, handle }, entry, text, ...params) {
  return temporary(wasm, (alloc, copy) => {
    const input = copy(new TextEncoder().encode(text));
    const size = alloc(4);
    let capacity = 16384;
    for (;;) {
      const output = alloc(capacity);
      const rc = wasm[entry](handle, ...input, ...params, output, capacity, size);
      const length = new DataView(wasm.memory.buffer).getUint32(size, true);
      if (rc === -3 && length > capacity) {
        capacity = length;
        continue;
      }
      if (rc !== 0) throw new Error("Enter a short sentence in Cantonese or English.");
      const bytes = new Uint8Array(wasm.memory.buffer, output, length);
      return JSON.parse(new TextDecoder().decode(bytes));
    }
  });
}

// The v2.5 models allow 3,000 frames of 256 samples each.
const maxSamples = 3000 * 256;

function render({ wasm, handle }, { ids, tones }, seed) {
  if (ids.length > 512) throw new Error("Too many speech tokens. Split the text into shorter sentences.");
  return temporary(wasm, (alloc) => {
    const n = ids.length;
    const phones = alloc(n * 4);
    const pitch = alloc(n * 4);
    const output = alloc(maxSamples * 4);
    const count = alloc(4);
    new Uint32Array(wasm.memory.buffer, phones, n).set(ids);
    new Uint32Array(wasm.memory.buffer, pitch, n).set(tones);
    const rc = wasm.chibi_tts_synthesize_pcm(
      handle, phones, n, pitch, n, 0, 0, // predicted durations
      0, 1, 0, 1, seed,                 // speaker, speed, pitch shift, pitch range, seed
      output, maxSamples, count, 0, 0,
    );
    if (rc !== 0) throw new Error("Synthesis failed. Try a shorter sentence.");
    const length = new DataView(wasm.memory.buffer).getUint32(count, true);
    const pcm = new Float32Array(wasm.memory.buffer, output, length).slice();
    let peak = 0;
    for (const x of pcm) peak = Math.max(peak, Math.abs(x));
    if (!Number.isFinite(peak) || peak === 0) throw new Error("No usable audio was generated.");
    // Apply one gain to the whole utterance only when it approaches full scale.
    if (peak > 0.99) {
      const gain = 0.99 / peak;
      for (let i = 0; i < pcm.length; i++) pcm[i] *= gain;
    }
    return pcm;
  });
}

/** Load once and reuse the returned function. read(name) supplies a Uint8Array. */
export async function loadVoice(voice, read = fetchFile) {
  if (!Object.hasOwn(models, voice)) throw new Error("Choose hk_m1 or hk_f1.");
  const [model, engine, frontend, yue, en] = await Promise.all([
    voice + ".gguf", "chibi_tts.wasm", "yue_frontend.wasm", "yue_lexicon.bin.zlib", "en_cmudict.bin.zlib",
  ].map(name => read(name)));
  if (!globalThis.crypto?.subtle) throw new Error("Open the example on localhost or over HTTPS.");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", model));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  if (hash !== models[voice]) throw new Error("Wrong or damaged model file for " + voice + ".");

  const [tts, fe] = await Promise.all([
    instantiate(engine, "chibi_tts_load", model),
    instantiate(frontend, "yue_frontend_load", yue, en),
  ]);
  const { result } = query(tts, "chibi_tts_synthesize_json", "{}");
  const policy = ["split_closures", "atomic_unclamped"].indexOf(result.closure_policy);
  if (policy < 0 || result.voices.length !== 1 || result.voices[0] !== voice) {
    throw new Error("Unexpected model metadata.");
  }
  return function speak(text, seed = 0) {
    if (typeof text !== "string" || !text.trim()) throw new Error("Enter some text first.");
    if (text.length > 2048) throw new Error("Split the text into shorter sentences.");
    const input = query(fe, "yue_frontend_process_json", text.trim(), policy);
    return render(tts, input, seed);
  };
}

/** Convert the speech samples to a mono 16-bit PCM WAV. */
export function encodeWav(pcm) {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (offset, text) => bytes.set(new TextEncoder().encode(text), offset);
  tag(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, bytes.length - 44, true);
  for (let i = 0; i < pcm.length; i++) {
    const x = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, Math.round(x * 32767), true);
  }
  return bytes;
}

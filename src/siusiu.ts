/// <reference lib="dom" />

export const sampleRate = 24000;
export const modelNames = Object.freeze({
  "F-micro": "siusiu-f-micro",
  "M-micro": "siusiu-m-micro",
  "M-nano": "siusiu-m-nano",
});
export type Voice = keyof typeof modelNames;

const checksums: Record<Voice, string> = {
  "F-micro": "d65b5af6fff32f8a00830995d7301c51d355f9f4009d48f9290b336a8442759c",
  "M-micro": "a180267ad389dc478acea63e410060cef31054d3184cf739f2128aadaf3b4093",
  "M-nano": "067f8aa40d3ad8c3deb5c40fe7a7ee44aebcbb105b734598487a71f85ce2b0c6",
};

type Bytes = Uint8Array<ArrayBuffer>;
type ReadFile = (name: string) => Bytes | Promise<Bytes>;
type Block = [ptr: number, size: number];
type Alloc = (size: number) => number;
type Copy = (bytes: Uint8Array) => Block;

type Heap = {
  memory: WebAssembly.Memory;
  blood_alloc(size: number, alignment: number): number;
  blood_free(ptr: number, size: number): void;
  __wasm_call_ctors?(): void;
};

// Blood passes byte slices as pointer/length pairs and opaque u64 handles as bigints.
type Call = (handle: bigint, ...args: number[]) => number;
type Modules = {
  siusiu_load: { siusiu_synthesize_json: Call; siusiu_synthesize_pcm: Call };
  yue_frontend_load: { yue_frontend_process_json: Call };
};
type Loaded<T> = { wasm: Heap & T; handle: bigint };
type Tokens = { ids: number[]; tones: number[] };
type Responses = {
  siusiu_synthesize_json: { result: { voices: string[]; closure_policy: string } };
  yue_frontend_process_json: Tokens;
};

async function fetchFile(name: string): Promise<Bytes> {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error("Could not load runtime/" + name + " (" + response.status + ")");
  return new Uint8Array(await response.arrayBuffer());
}

// Keep only pointers across WASM calls. Growing memory invalidates typed-array views.
function temporary<T>(wasm: Heap, run: (alloc: Alloc, copy: Copy) => T): T {
  const blocks: Block[] = [];
  function alloc(size: number) {
    const ptr = wasm.blood_alloc(size, 16) >>> 0;
    if (!ptr) throw new Error("WebAssembly ran out of memory.");
    blocks.push([ptr, size]);
    return ptr;
  }
  function copy(bytes: Uint8Array): Block {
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

async function instantiate<K extends keyof Modules>(
  bytes: Bytes, entry: K, ...args: Bytes[]
): Promise<Loaded<Modules[K]>> {
  const { instance } = await WebAssembly.instantiate(bytes);
  const wasm = instance.exports as Heap & Modules[K] & Record<K, (...args: number[]) => bigint>;
  wasm.__wasm_call_ctors?.();
  const handle = temporary(wasm, (_, copy) => wasm[entry](...args.flatMap(copy)));
  if (handle === 0n) throw new Error(entry + " failed. Check the runtime files.");
  return { wasm, handle };
}

function query<K extends keyof Responses>(
  { wasm, handle }: Loaded<Record<K, Call>>, entry: K, text: string, ...params: number[]
): Responses[K] {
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

function render({ wasm, handle }: Loaded<Modules["siusiu_load"]>, { ids, tones }: Tokens, seed: number) {
  if (ids.length > 512) throw new Error("Too many speech tokens. Split the text into shorter sentences.");
  return temporary(wasm, (alloc) => {
    const n = ids.length;
    const phones = alloc(n * 4);
    const pitch = alloc(n * 4);
    const output = alloc(maxSamples * 4);
    const count = alloc(4);
    new Uint32Array(wasm.memory.buffer, phones, n).set(ids);
    new Uint32Array(wasm.memory.buffer, pitch, n).set(tones);
    const rc = wasm.siusiu_synthesize_pcm(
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
export async function loadVoice(voice: Voice, read: ReadFile = fetchFile) {
  if (!Object.hasOwn(modelNames, voice)) throw new Error("Choose F-micro, M-micro or M-nano.");
  const [model, engine, frontend, yue, en] = await Promise.all([
    modelNames[voice] + ".gguf", "siusiu.wasm", "yue_frontend.wasm", "yue_lexicon.bin.zlib", "en_cmudict.bin.zlib",
  ].map(name => read(name)));
  if (!globalThis.crypto?.subtle) throw new Error("Open the example on localhost or over HTTPS.");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", model));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  if (hash !== checksums[voice]) throw new Error("Wrong or damaged model file for " + voice + ".");

  const [tts, fe] = await Promise.all([
    instantiate(engine, "siusiu_load", model),
    instantiate(frontend, "yue_frontend_load", yue, en),
  ]);
  const { result } = query(tts, "siusiu_synthesize_json", "{}");
  const policy = ["split_closures", "atomic_unclamped"].indexOf(result.closure_policy);
  if (policy < 0 || result.voices.length !== 1 || result.voices[0] !== voice[0]) {
    throw new Error("Unexpected model metadata.");
  }
  return function speak(text: string, seed = 0) {
    if (typeof text !== "string" || !text.trim()) throw new Error("Enter some text first.");
    if (text.length > 2048) throw new Error("Split the text into shorter sentences.");
    const input = query(fe, "yue_frontend_process_json", text.trim(), policy);
    return render(tts, input, seed);
  };
}

/** Convert the speech samples to a mono 16-bit PCM WAV. */
export function encodeWav(pcm: Float32Array) {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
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

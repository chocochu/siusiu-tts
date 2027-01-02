/// <reference lib="dom" />

export const sampleRate = 24000;
// Vite finds these files through the URLs. The offline page embeds them.
const voices = {
  "F-micro": new URL("../models/siusiu-f-micro.gguf", import.meta.url).href,
  "F-nano": new URL("../models/siusiu-f-nano.gguf", import.meta.url).href,
  "M-micro": new URL("../models/siusiu-m-micro.gguf", import.meta.url).href,
  "M-nano": new URL("../models/siusiu-m-nano.gguf", import.meta.url).href,
};
const engine = new URL("../wasm/siusiu.wasm", import.meta.url).href;
export type Voice = keyof typeof voices;

type Bytes = Uint8Array<ArrayBuffer>;
type Block = [ptr: number, size: number];
type Alloc = (size: number) => number;
type Copy = (bytes: Uint8Array) => Block;

// Blood passes byte slices as pointer/length pairs and opaque u64 handles as bigints.
type Engine = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  blood_alloc(size: number, alignment: number): number;
  blood_free(ptr: number, size: number): void;
  siusiu_load(voice: number, size: number): bigint;
  siusiu_speak(
    handle: bigint, text: number, size: number,
    speed: number, pitchShift: number, pitchRange: number, seed: number,
    output: number, capacity: number, count: number,
  ): number;
};

async function read(url: string): Promise<Bytes> {
  const response = await fetch(url).catch(() => undefined);
  if (!response?.ok) throw new Error("Could not load the voice. Reload the page and try again.");
  return new Uint8Array(await response.arrayBuffer());
}

// Keep only pointers across WASM calls. Growing memory invalidates typed-array views.
function temporary<T>(wasm: Engine, run: (alloc: Alloc, copy: Copy) => T): T {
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

// The longest result is 3,000 frames of 256 samples each.
const maxSamples = 3000 * 256;
const errors: Record<number, string> = {
  [-2]: "Enter a short sentence in Cantonese or English.",
  [-4]: "Too many speech tokens. Split the text into shorter sentences.",
};

/** Load once and reuse the returned function. */
export async function loadVoice(voice: Voice) {
  const [model, code] = await Promise.all([voices[voice], engine].map(read));
  const { instance } = await WebAssembly.instantiate(code);
  const wasm = instance.exports as Engine;
  wasm.__wasm_call_ctors();
  const handle = temporary(wasm, (_, copy) => wasm.siusiu_load(...copy(model)));
  if (!handle) throw new Error("Could not load the voice. Reload the page and try again.");

  return function speak(text: string, seed = 0) {
    if (typeof text !== "string" || !text.trim()) throw new Error("Enter some text first.");
    if (text.length > 2048) throw new Error("Split the text into shorter sentences.");
    return temporary(wasm, (alloc, copy) => {
      const input = copy(new TextEncoder().encode(text.trim()));
      const output = alloc(maxSamples * 4);
      const count = alloc(4);
      // Natural speed, pitch shift and pitch range.
      const rc = wasm.siusiu_speak(handle, ...input, 1, 0, 1, seed, output, maxSamples, count);
      if (rc !== 0) throw new Error(errors[rc] ?? "Synthesis failed. Try a shorter sentence.");
      const length = new DataView(wasm.memory.buffer).getUint32(count, true);
      return new Float32Array(wasm.memory.buffer, output, length).slice();
    });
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

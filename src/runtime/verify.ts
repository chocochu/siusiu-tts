#!/usr/bin/env bun
// Inspect the WebAssembly runtime with a JSON request on stdin.
type VerifyRequest = {
  gguf_path: string;
  ids?: number[];
  stress?: number[];
  voice?: number;
  speed?: number;
  pitch_shift?: number;
  pitch_range?: number;
  seed?: number;
  noise?: number[] | null;
  phase_white?: number[] | null;
  durations?: number[] | null;
};

type Verifier = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?(): void;
  blood_alloc(size: number, alignment: number): number;
  blood_free(ptr: number, size: number): void;
  smolpica_verify_json(
    model: number, modelSize: number, request: number, requestSize: number,
    output: number, capacity: number, length: number,
  ): number;
};

const wasmPath = Bun.env.SMOLPICA_WASM || new URL("../../runtime/smolpica.wasm", import.meta.url);
const req: VerifyRequest = await Bun.stdin.json();
const ggufBytes = await Bun.file(req.gguf_path).bytes();
const synthReq = {
  ids: req.ids ?? [],
  stress: req.stress ?? [],
  voice: req.voice ?? 0,
  speed: req.speed ?? 1.0,
  pitch_shift: req.pitch_shift ?? 0.0,
  pitch_range: req.pitch_range ?? 1.0,
  seed: req.seed ?? 0,
  noise: req.noise ?? null,
  phase_white: req.phase_white ?? null,
  durations: req.durations ?? null,
};
const reqBuf = Buffer.from(JSON.stringify(synthReq), "utf8");
const wasmBytes = await Bun.file(wasmPath).bytes();

const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const e = instance.exports as Verifier;
e.__wasm_call_ctors?.();

const allocCopy = (buf: Uint8Array) => {
  if (buf.length === 0) return 0;
  const ptr = e.blood_alloc(buf.length, 16) >>> 0;
  if (!ptr) throw new Error(`blood_alloc(${buf.length}) failed`);
  new Uint8Array(e.memory.buffer, ptr, buf.length).set(buf);
  return ptr;
};

const gPtr = allocCopy(ggufBytes);
const rPtr = allocCopy(reqBuf);
const lenPtr = e.blood_alloc(4, 4) >>> 0;

let outCap = 4 * 1024 * 1024;
let outPtr = e.blood_alloc(outCap, 16) >>> 0;
let rc = e.smolpica_verify_json(gPtr, ggufBytes.length, rPtr, reqBuf.length, outPtr, outCap, lenPtr);
let outLen = new DataView(e.memory.buffer).getUint32(lenPtr, true);

if (rc === -3) {
  e.blood_free(outPtr, outCap);
  outCap = outLen + 1024;
  outPtr = e.blood_alloc(outCap, 16) >>> 0;
  rc = e.smolpica_verify_json(gPtr, ggufBytes.length, rPtr, reqBuf.length, outPtr, outCap, lenPtr);
  outLen = new DataView(e.memory.buffer).getUint32(lenPtr, true);
}

const jsonStr = Buffer.from(e.memory.buffer, outPtr, outLen).toString("utf8");
e.blood_free(outPtr, outCap);
e.blood_free(lenPtr, 4);
if (rPtr) e.blood_free(rPtr, reqBuf.length);
if (gPtr) e.blood_free(gPtr, ggufBytes.length);

console.log(jsonStr);

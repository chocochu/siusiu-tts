#!/usr/bin/env node
// Node.js runner for the pure-Blood `runtime/chibi_tts.wasm` module (zero imports, SIMD128).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = process.env.SMOLPICA_CHIBI_WASM || path.resolve(here, "..", "runtime", "chibi_tts.wasm");

const raw = fs.readFileSync(0, "utf8");
const req = JSON.parse(raw);
const ggufBytes = fs.readFileSync(req.gguf_path);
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
const wasmBytes = fs.readFileSync(wasmPath);

const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const e = instance.exports;
if (typeof e.__wasm_call_ctors === "function") e.__wasm_call_ctors();

const allocCopy = (buf) => {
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
let rc = e.chibi_tts_verify_json(gPtr, ggufBytes.length, rPtr, reqBuf.length, outPtr, outCap, lenPtr);
let outLen = new DataView(e.memory.buffer).getUint32(lenPtr, true);

if (rc === -3) {
  e.blood_free(outPtr, outCap);
  outCap = outLen + 1024;
  outPtr = e.blood_alloc(outCap, 16) >>> 0;
  rc = e.chibi_tts_verify_json(gPtr, ggufBytes.length, rPtr, reqBuf.length, outPtr, outCap, lenPtr);
  outLen = new DataView(e.memory.buffer).getUint32(lenPtr, true);
}

const jsonStr = Buffer.from(e.memory.buffer, outPtr, outLen).toString("utf8");
e.blood_free(outPtr, outCap);
e.blood_free(lenPtr, 4);
if (rPtr) e.blood_free(rPtr, reqBuf.length);
if (gPtr) e.blood_free(gPtr, ggufBytes.length);

process.stdout.write(jsonStr + "\n");

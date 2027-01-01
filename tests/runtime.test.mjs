import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { encodeWav, loadVoice, sampleRate } from "../runtime/smolpica.mjs";

const read = name => readFile(new URL("../runtime/" + name, import.meta.url));
const sentence = "下晝一齊去飲杯 coffee，好唔好？";

for (const id of ["hk_f1", "hk_m1"]) {
  test(id + " produces the published sample and recovers after bad inputs", async () => {
    const speak = await loadVoice(id, read);
    const first = speak(sentence);
    const wav = Buffer.from(encodeWav(first));
    assert.equal(wav.readUInt32LE(24), sampleRate);
    assert.equal(wav.readUInt32LE(40), first.length * 2);
    const example = await readFile(new URL("../assets/examples/" + id + ".wav", import.meta.url));
    assert.ok(wav.equals(example), "Example WAV differs from the generated speech");
    assert.throws(() => speak("   "), /text/);
    assert.throws(() => speak("🌧️"), /sentence/);
    assert.throws(() => speak("香港".repeat(160)), /tokens/);
    assert.throws(() => speak("a".repeat(2049)), /shorter/);
    assert.ok(first.every(Number.isFinite));
    assert.ok(speak("今日開會，記得帶 laptop。").length > sampleRate);
    assert.ok(Buffer.from(encodeWav(speak(sentence))).equals(wav));
    assert.ok(Buffer.from(encodeWav(first)).equals(wav), "Returned samples must outlive the next synthesis");
  });
}

test("loud transients leave headroom in the exported speech", async () => {
  const speak = await loadVoice("hk_f1", read);
  const pcm = speak("請打 9123 4567。", 4);
  const peak = pcm.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  assert.ok(peak > 0.98 && peak < 1);
});

test("unknown and swapped voices are rejected before inference", async () => {
  await assert.rejects(loadVoice("unknown", read), /Choose/);
  await assert.rejects(loadVoice("hk_f1", name => read(name === "hk_f1.gguf" ? "hk_m1.gguf" : name)), /Wrong/);
});

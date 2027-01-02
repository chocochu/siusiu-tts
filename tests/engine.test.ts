import { expect, test } from "bun:test";
import { encodeWav, loadVoice, sampleRate } from "../site/engine.ts";

const sentence = "下晝一齊去飲杯 coffee，好唔好？";

for (const [id, model] of [
  ["F-micro", "siusiu-f-micro"],
  ["F-nano", "siusiu-f-nano"],
  ["M-micro", "siusiu-m-micro"],
  ["M-nano", "siusiu-m-nano"],
] as const) {
  test(model + " produces the published sample and recovers after bad inputs", async () => {
    const speak = await loadVoice(id);
    const first = speak(sentence);
    const wav = encodeWav(first);
    const view = new DataView(wav.buffer);
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint32(40, true)).toBe(first.length * 2);
    const example = await Bun.file(`${import.meta.dir}/../assets/examples/${model}.wav`).bytes();
    expect(wav).toEqual(example);
    expect(() => speak("   ")).toThrow(/text/);
    expect(() => speak("🌧️")).toThrow(/sentence/);
    expect(() => speak("香港".repeat(160))).toThrow(/tokens/);
    expect(() => speak("a".repeat(2049))).toThrow(/shorter/);
    expect(first.every(Number.isFinite)).toBe(true);
    expect(speak("今日開會，記得帶 laptop。").length).toBeGreaterThan(sampleRate);
    expect(encodeWav(speak(sentence))).toEqual(wav);
    // Previously returned samples must survive the next synthesis.
    expect(encodeWav(first)).toEqual(wav);
  });
}

test("loud transients leave headroom in the exported speech", async () => {
  const speak = await loadVoice("F-micro");
  const pcm = speak("請打 9123 4567。", 4);
  const peak = pcm.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  expect(peak).toBeGreaterThan(0.98);
  expect(peak).toBeLessThan(1);
});

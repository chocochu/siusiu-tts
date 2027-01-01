import { readFile, writeFile } from "node:fs/promises";
import { encodeWav, loadVoice, modelNames, sampleRate, type Voice } from "#siusiu";

const [voice, text, filename] = process.argv.slice(2);
const known = (name: string): name is Voice => Object.hasOwn(modelNames, name);
if (!voice || !text || process.argv.length > 5) {
  console.error('Usage: bun examples/speak.ts F-micro "今日開會，記得帶 laptop。" [output.wav]');
  process.exitCode = 1;
} else if (!known(voice)) {
  console.error("Choose F-micro, M-micro or M-nano.");
  process.exitCode = 1;
} else {
  const output = filename ?? modelNames[voice] + ".wav";
  try {
    const speak = await loadVoice(voice, name => readFile(new URL("../runtime/" + name, import.meta.url)));
    const pcm = speak(text);
    await writeFile(output, encodeWav(pcm), { flag: "wx" });
    console.log(`${output} · ${(pcm.length / sampleRate).toFixed(2)} s · ${sampleRate} Hz`);
  } catch (error) {
    const failure: NodeJS.ErrnoException = error instanceof Error ? error : new Error(String(error));
    if (failure.code === "ENOENT" && failure.syscall === "open" && failure.path?.endsWith(".gguf")) {
      console.error("Missing voice. Run `bun run build` first.");
    } else if (failure.code === "EEXIST") {
      console.error("File already exists. Choose a different output path.");
    } else {
      console.error(failure.message);
    }
    process.exitCode = 1;
  }
}

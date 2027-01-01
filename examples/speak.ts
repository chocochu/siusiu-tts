import { readFile, writeFile } from "node:fs/promises";
import { encodeWav, loadVoice, sampleRate } from "#smolpica";

const [voice, text, output = "speech.wav"] = process.argv.slice(2);
if (!voice || !text || process.argv.length > 5) {
  console.error('Usage: bun examples/speak.ts hk_f1 "今日開會，記得帶 laptop。" [output.wav]');
  process.exitCode = 1;
} else if (voice !== "hk_f1" && voice !== "hk_m1") {
  console.error("Choose hk_m1 or hk_f1.");
  process.exitCode = 1;
} else {
  try {
    const speak = await loadVoice(voice, name => readFile(new URL("../runtime/" + name, import.meta.url)));
    const pcm = speak(text);
    await writeFile(output, encodeWav(pcm), { flag: "wx" });
    console.log(`${output} · ${(pcm.length / sampleRate).toFixed(2)} s · ${sampleRate} Hz`);
  } catch (error) {
    const failure: NodeJS.ErrnoException = error instanceof Error ? error : new Error(String(error));
    if (failure.code === "ENOENT" && failure.syscall === "open" && failure.path?.endsWith(".gguf")) {
      console.error("Missing voice. Copy the Q8 model into runtime/ as " + voice + ".gguf.");
    } else if (failure.code === "EEXIST") {
      console.error("File already exists. Choose a different output path.");
    } else {
      console.error(failure.message);
    }
    process.exitCode = 1;
  }
}

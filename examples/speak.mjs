import { readFile, writeFile } from "node:fs/promises";
import { encodeWav, loadVoice, sampleRate } from "../runtime/smolpica.mjs";

const [voice, text, output = "speech.wav"] = process.argv.slice(2);
if (!voice || !text || process.argv.length > 5) {
  console.error('Usage: node examples/speak.mjs hk_f1 "今日開會，記得帶 laptop。" [output.wav]');
  process.exitCode = 1;
} else {
  try {
    const speak = await loadVoice(voice, name => readFile(new URL("../runtime/" + name, import.meta.url)));
    const pcm = speak(text);
    await writeFile(output, encodeWav(pcm), { flag: "wx" });
    console.log(`${output} · ${(pcm.length / sampleRate).toFixed(2)} s · ${sampleRate} Hz`);
  } catch (error) {
    if (error.code === "ENOENT" && error.syscall === "open" && error.path.endsWith(".gguf")) {
      console.error("Missing voice. Copy the Q8 model into runtime/ as " + voice + ".gguf.");
    } else if (error.code === "EEXIST") {
      console.error("File already exists. Choose a different output path.");
    } else {
      console.error(error.message);
    }
    process.exitCode = 1;
  }
}

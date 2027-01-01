import { encodeWav, loadVoice } from "../src/smolpica.mjs";

const voices = new Map();
self.onmessage = async ({ data: { voice, text } }) => {
  try {
    if (!voices.has(voice)) voices.set(voice, await loadVoice(voice));
    const wav = encodeWav(voices.get(voice)(text));
    self.postMessage({ wav }, [wav.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

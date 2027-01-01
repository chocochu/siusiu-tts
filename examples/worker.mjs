import { encodeWav, loadVoice } from "../runtime/smolpica.mjs";

// The standalone HTML embeds the assets. The hosted example uses the default fetch reader.
const read = self.assets && (name => Uint8Array.from(atob(self.assets[name]), c => c.charCodeAt(0)));
const voices = new Map();
self.onmessage = async ({ data: { voice, text } }) => {
  try {
    if (!voices.has(voice)) voices.set(voice, await loadVoice(voice, read));
    const wav = encodeWav(voices.get(voice)(text));
    self.postMessage({ wav }, [wav.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

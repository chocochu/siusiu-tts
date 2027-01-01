/// <reference lib="dom" />
import { encodeWav, loadVoice, type Voice } from "#smolpica";

type Request = { voice: Voice; text: string };
declare const self: Pick<Worker, "onmessage" | "postMessage"> & {
  assets?: Record<string, string>;
};

// Only the standalone HTML embeds the assets. Hosted workers use the default fetch reader.
const { assets } = self;
const read = assets && ((name: string) => Uint8Array.from(atob(assets[name]), c => c.charCodeAt(0)));
const voices = new Map<Voice, Awaited<ReturnType<typeof loadVoice>>>();

self.onmessage = async ({ data: { voice, text } }: MessageEvent<Request>) => {
  try {
    let speak = voices.get(voice);
    if (!speak) {
      speak = await loadVoice(voice, read);
      voices.set(voice, speak);
    }
    const wav = encodeWav(speak(text));
    self.postMessage({ wav }, [wav.buffer]);
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};

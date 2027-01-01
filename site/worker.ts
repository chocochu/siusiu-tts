/// <reference lib="dom" />
import { encodeWav, loadVoice, type Voice } from "./engine.ts";

// Omit the text to load a voice before it is needed.
type Request = { voice: Voice; text?: string };
declare const self: Pick<Worker, "onmessage" | "postMessage">;

const voices = new Map<Voice, ReturnType<typeof loadVoice>>();

self.onmessage = async ({ data: { voice, text } }: MessageEvent<Request>) => {
  try {
    let loading = voices.get(voice);
    if (!loading) {
      loading = loadVoice(voice);
      voices.set(voice, loading);
      // Let the next request try again.
      loading.catch(() => voices.delete(voice));
    }
    const speak = await loading;
    if (text === undefined) return;
    const wav = encodeWav(speak(text));
    self.postMessage({ wav, model: "siusiu-" + voice.toLowerCase() }, [wav.buffer]);
  } catch (error) {
    if (text === undefined) return;
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};

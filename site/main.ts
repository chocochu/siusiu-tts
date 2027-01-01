/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/// <reference types="vite/client" />
import { write } from "./language.ts";
import { stopComparison } from "./comparison.ts";

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const form = $<HTMLFormElement>("form");
const text = $<HTMLTextAreaElement>("textarea");
const player = $<HTMLAudioElement>("#result audio");
const download = $<HTMLAnchorElement>("#result a");
const status = $("#status");
const generate = $<HTMLButtonElement>("#generate");
const examples = [text.value, "今日開會，記得帶 laptop。", "行完山之後，我哋去邊度食飯呀？", "Let's meet at the coffee shop."];
let index = 0;
let worker: Worker | undefined;

function update() {
  $("#count").textContent = text.value.length + " / " + text.maxLength;
  player.pause();
  $("#result").hidden = true;
  write(status, "");
}
$("#next").onclick = () => {
  index = (index + 1) % examples.length;
  text.value = examples[index];
  update();
};
form.oninput = update;
player.onplay = stopComparison;
update();

function busy(loading: boolean) {
  for (const control of form.elements) (control as HTMLInputElement).disabled = loading;
  write($("#generate span"), loading ? "Generating…" : "Generate speech");
}

function finish({ wav, model, error }: { wav?: BlobPart; model?: string; error?: string }) {
  busy(false);
  if (!wav) {
    write(status, error ?? "No audio was generated.");
    return;
  }
  if (player.src) URL.revokeObjectURL(player.src);
  player.src = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
  download.href = player.src;
  download.download = model + ".wav";
  $("#result strong").textContent = model!;
  $("#result").hidden = false;
  player.play().catch(() => { write(status, "Press play to listen."); });
}

function startWorker() {
  // The offline page carries the worker, with the voices inside it, in a script tag.
  const embedded = document.querySelector("#worker")?.textContent;
  return embedded
    ? new Worker(URL.createObjectURL(new Blob([embedded], { type: "text/javascript" })))
    : new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
}

function send(text?: string) {
  if (!worker) {
    worker = startWorker();
    worker.onmessage = event => finish(event.data);
    worker.onerror = () => {
      worker?.terminate();
      worker = undefined;
      // A voice that fails to load early gets another try on submit.
      if (generate.disabled) finish({ error: "Could not load the voice. Reload the page and try again." });
    };
  }
  worker.postMessage({ voice: $<HTMLInputElement>("form input:checked").value, text });
}

// Start the download as soon as someone shows interest, so that less of it is left on submit.
text.onfocus = form.onchange = () => send();

form.onsubmit = event => {
  event.preventDefault();
  update();
  busy(true);
  try {
    send(text.value);
  } catch {
    finish({ error: "Could not load the voice. Reload the page and try again." });
  }
};

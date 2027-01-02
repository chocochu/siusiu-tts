import { write } from "./language.ts";

type Rows = [id: string, kind: string, text: string][];
type Models = [clip: string, name: string, size: string][];

const koelony: Rows = [
  ["everyday", "Everyday Cantonese", "你頭先去咗邊呀？我喺樓下等咗你成個鐘喇，搞到我肚都餓埋。"],
  ["mixed", "Cantonese with English", "聽日個 meeting 改咗三點，你記得 send 返份 PowerPoint 畀我 check 吓先。"],
  ["readings", "Characters with more than one reading", "佢長大之後做咗校長，話功課唔好重複做，最緊要重視理解。"],
  ["numbers", "Numbers", "呢部電話原價五千八百八十八蚊，而家打八五折，仲有兩年保養。"],
];
const ours: Rows = [
  ["bookshop", "Everyday Cantonese", "行過旺角間舊書局，見到門口擺咗好多特價香港歷史書。"],
  ["demo", "Cantonese into English", "佢對呢個項目好上心，she caught two subtle bugs before the demo。"],
  ["ramen", "English into Cantonese", "If you're free after work tonight，不如一齊去銅鑼灣食拉麵啦。"],
];
const siusiu: Models = [
  ["siusiu-F-micro", "F-micro", "2.6 MB"],
  ["siusiu-F-nano", "F-nano", "1.4 MB"],
  ["siusiu-M-micro", "M-micro", "2.6 MB"],
  ["siusiu-M-nano", "M-nano", "1.4 MB"],
];
const clips = import.meta.glob<string>("./audio/*.mp3", { eager: true, query: "?url", import: "default" });

const section = document.querySelector<HTMLElement>("#compare")!;
const status = section.querySelector<HTMLElement>("#compare-status")!;
const player = new Audio();
let current: HTMLButtonElement | undefined;

export function stopComparison() {
  player.pause();
  current?.classList.remove("playing");
  current?.style.removeProperty("--played");
  current = undefined;
}

function play(button: HTMLButtonElement, url: string) {
  const again = button === current;
  stopComparison();
  write(status, "");
  if (again) return;
  for (const audio of document.querySelectorAll("audio")) audio.pause();
  current = button;
  button.classList.add("playing");
  player.src = url;
  player.play().catch((error: DOMException) => {
    // Starting another clip aborts this one, which is not a failure.
    if (error.name === "AbortError") return;
    stopComparison();
    write(status, "Could not play this clip. Try again.");
  });
}

function clip(source: string, model: string, size: string, id: string, text: string) {
  const cell = document.createElement("td");
  cell.innerHTML = `<button class="clip" type="button">
    <b><span></span><small>${size}</small></b>
    <svg class="play" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>
    <svg class="pause" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zm6 0h3v11h-3z"/></svg>
    <i></i>
  </button>`;
  const button = cell.querySelector("button")!;
  write(cell.querySelector("span")!, model);
  button.ariaLabel = `${model}: ${text}`;
  button.onclick = () => play(button, clips[`./audio/${id}-${source}.mp3`]);
  return cell;
}

function fill(selector: string, models: Models, rows: Rows) {
  const table = section.querySelector(selector)!;
  table.querySelector("thead tr")!.append(...models.map(([, model, size]) => {
    const head = document.createElement("th");
    const name = document.createElement("span");
    const small = document.createElement("small");
    head.scope = "col";
    small.textContent = size;
    write(name, model);
    head.append(name, small);
    return head;
  }));
  table.querySelector("tbody")!.append(...rows.map(([id, kind, text]) => {
    const row = document.createElement("tr");
    const head = document.createElement("th");
    const name = document.createElement("div");
    const sentence = document.createElement("span");
    head.scope = "row";
    sentence.textContent = text;
    sentence.lang = "zh-HK";
    write(name, kind);
    head.append(name, sentence);
    row.append(head, ...models.map(([source, model, size]) => clip(source, model, size, id, text)));
    return row;
  }));
}
// Koelony's published clips use one speaker. Ours use the voices that siusiu learned.
fill("#koelony", [["pica", "Pica", "4.54 GB"], ...siusiu], koelony);
fill("#ours", [["pica-F", "Pica F", "4.54 GB"], ["pica-M", "Pica M", "4.54 GB"], ...siusiu], ours);

function progress() {
  current?.style.setProperty("--played", String(player.currentTime / player.duration || 0));
  if (current) requestAnimationFrame(progress);
}
player.onplaying = progress;
player.onended = stopComparison;

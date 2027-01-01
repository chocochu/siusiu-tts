// English text in the page doubles as the key for its Cantonese version.
const cantonese: Record<string, string> = {
  "siusiu-tts · Cantonese text to speech": "siusiu-tts · 廣東話文字轉語音",
  "Cantonese text to speech": "廣東話文字轉語音",
  "Write in Hong Kong Cantonese, English, or a mix of both.": "打香港廣東話、英文，或者中英夾雜都得。",
  "Text to speak": "要讀嘅文字",
  "Another example": "換個例句",
  "Voice": "聲線",
  "Generate speech": "生成語音",
  "Generating…": "生成緊…",
  "Generated speech": "生成咗嘅語音",
  "Download WAV ↓": "下載 WAV ↓",
  "Listen and compare": "聽吓有咩分別",
  "siusiu learned from": "siusiu 嘅師傅係",
  ", a much larger Cantonese model. Hear them read the same sentences.": "，一個大好多嘅廣東話模型。聽吓佢哋讀同一句。",
  "Sentence": "句子",
  "Everyday Cantonese": "日常廣東話",
  "Cantonese with English": "中英夾雜",
  "Characters with more than one reading": "多音字",
  "Numbers": "數字",
  "English into Cantonese": "英文轉廣東話",
  "Cantonese into English": "廣東話轉英文",
  "The sentences and Pica’s recordings are from": "句子同 Pica 嘅錄音嚟自",
  ", in a different speaker’s voice.": "，Pica 用嘅係另一把聲。",
  "Download": "下載",
  "Use siusiu in your own app, in any language that can run WebAssembly. You need one voice and the engine.": "喺你自己嘅 app 用 siusiu，用邊種程式語言都得，行到 WebAssembly 就可以。你需要一把聲，同埋個引擎。",
  "Voices": "聲線",
  "Female": "女聲",
  "Male": "男聲",
  "Engine": "引擎",
  "Turns text into audio, with Cantonese and English dictionaries built in": "將文字轉做聲音，內置廣東話同英文字典",
  "How to use them": "點樣用",
  "Load a voice into siusiu.wasm.": "將一把聲載入 siusiu.wasm。",
  "Give it your text. It returns 24 kHz mono audio.": "將文字交畀佢，佢會畀返 24 kHz 單聲道嘅聲音你。",
  "Full instructions": "完整說明",
  "How we trained siusiu": "siusiu 係點訓練出嚟",
  "We designed one female and one male voice with AI, then had Pica read thousands of sentences in each. After removing misread clips, we trained siusiu on the remaining 16 hours of speech. No human voice recordings went into training.":
    "我哋用 AI 設計咗一把女聲同一把男聲，再叫 Pica 用每把聲讀幾千句。剔走讀錯嘅錄音之後，就用剩低嗰 16 個鐘嘅語音訓練 siusiu。訓練冇用過真人錄音。",
  "Thank you to the projects siusiu builds on:": "多謝呢幾個項目，siusiu 係喺佢哋嘅基礎上整出嚟：",
  "Training details and full credits": "訓練詳情同完整鳴謝",
  "In the same voice": "同一把聲",
  "These are from our own test set. Pica uses the two voices siusiu learned. It also got pronunciation hints for some characters.":
    "呢幾句嚟自我哋自己嘅測試集，Pica 用返 siusiu 學嘅兩把聲。Pica 仲有部分字加咗讀音提示。",
  "On Koelony’s sentences": "Koelony 嘅句子",
  "None of these sentences were used in training. We matched the volume of every clip. Sizes are for the model files only.":
    "訓練嗰陣冇用過呢啲句子。所有錄音都調到一樣大聲。大細只計模型檔案。",
  "24 kHz mono · Your text stays on this device.": "24 kHz 單聲道 · 你打嘅字唔會離開呢部機。",
  "License": "授權條款",
  "Credits": "鳴謝",
  "Press play to listen.": "撳播放掣就聽到。",
  "Could not play this clip. Try again.": "播唔到呢段錄音，再試多次啦。",
  "Could not load the voice. Reload the page and try again.": "載入唔到把聲，重新載入網頁再試啦。",
  "No audio was generated.": "生成唔到語音。",
  // Messages from the speech engine.
  "Enter some text first.": "打啲字先啦。",
  "Enter a short sentence in Cantonese or English.": "打一句短啲嘅廣東話或者英文啦。",
  "Too many speech tokens. Split the text into shorter sentences.": "太長喇，拆開做幾句短啲嘅啦。",
  "Synthesis failed. Try a shorter sentence.": "生成唔到，試吓短啲嘅句子啦。",
};

const root = document.documentElement;
const button = document.querySelector<HTMLButtonElement>("#language")!;
const title = document.title;
const isCantonese = () => root.lang === "zh-HK";

export const translate = (english: string) => (isCantonese() && cantonese[english]) || english;

/** Show text that follows the language switch. */
export function write(element: HTMLElement, english: string) {
  element.dataset.t = english;
  element.textContent = translate(english);
}
export function label(element: HTMLElement, english: string) {
  element.dataset.label = english;
  element.ariaLabel = translate(english);
}

for (const element of document.querySelectorAll<HTMLElement>("[data-t]")) element.dataset.t ||= element.textContent!.trim();

function use(lang: string) {
  root.lang = lang;
  document.title = translate(title);
  for (const element of document.querySelectorAll<HTMLElement>("[data-t]")) write(element, element.dataset.t!);
  for (const element of document.querySelectorAll<HTMLElement>("[data-label]")) label(element, element.dataset.label!);
  button.textContent = isCantonese() ? "English" : "廣東話";
  button.lang = isCantonese() ? "en" : "zh-HK";
}

// Storage can be blocked, for example in some private windows.
function saved() {
  try { return localStorage.getItem("language"); } catch { return null; }
}
button.onclick = () => {
  use(isCantonese() ? "en" : "zh-HK");
  try { localStorage.setItem("language", root.lang); } catch {}
};
use(saved() ?? (/^(zh|yue)\b/i.test(navigator.language) ? "zh-HK" : "en"));

<img src="assets/icon.svg" width="54" height="54" alt="">

# siusiu-tts

Hong Kong Cantonese text to speech with English code-switching. Both voices run locally in a browser, Bun or Node.js.

The two Q8 model files total **3.79 MiB** on disk, or **5.28 MiB** with the shared WebAssembly modules and dictionaries.

> 下晝一齊去飲杯 coffee，好唔好？

| Voice | Q8 model | Raw GGUF size | With shared files | Sample |
| --- | --- | ---: | ---: | --- |
| `F` · Female | `siusiu-f-micro.gguf` | **2.49 MiB** (2,607,040 bytes) | 3.98 MiB | [WAV · 2.89 s](assets/examples/siusiu-f-micro.wav) |
| `M` · Male | `siusiu-m-nano.gguf` | **1.30 MiB** (1,363,232 bytes) | 2.80 MiB | [WAV · 2.72 s](assets/examples/siusiu-m-nano.wav) |

The voices share two WebAssembly modules and **0.82 MiB** of compressed Cantonese and English dictionaries.

## Try it offline

Open **`siusiu-tts-2.5.0.html`** (7.09 MiB) in a browser with WebAssembly SIMD support. The page includes both voices. Choose one, enter a sentence and select **Generate speech**. You can play the result or save it as a 24 kHz mono WAV.

## Use the source

Clone the repository or unpack **`siusiu-tts-2.5.0-source.zip`** (1.13 MiB). Extract **`siusiu-tts-2.5.0-runtime.zip`** (4.72 MiB) into `siusiu-tts/` so `runtime/` sits alongside `src/`. The runtime includes both models, WebAssembly modules, dictionaries, JavaScript, TypeScript declarations, checksums and licenses.

From the repository root, use Bun 1.5.0 to save a WAV or start the [browser example](examples/index.html). Neither command needs a build or package install.

```sh
bun examples/speak.ts F "今日開會，記得帶 laptop。" meeting.wav
bun run dev
```

Use `F` or `M` to select a voice. If you omit the output path, the CLI saves `siusiu-f-micro.wav` or `siusiu-m-nano.wav`.

Open [127.0.0.1:8000/examples/](http://127.0.0.1:8000/examples/) after starting the demo. The browser synthesizes speech in a worker. It never sends your text to the server.

### JavaScript

The same module works in a browser, Bun and Node.js. For a browser deployment, serve the `runtime/` directory on localhost or HTTPS. Load a voice once and reuse it for short utterances.

```js
import { loadVoice, encodeWav } from "./runtime/siusiu.mjs";

const speak = await loadVoice("M");
const pcm = speak("今晚去邊度食飯呀？"); // Float32Array, 24 kHz mono
const wav = new Blob([encodeWav(pcm)], { type: "audio/wav" });
```

Use the JavaScript loader, WebAssembly modules, dictionaries and GGUF files from the same build. The frontend expects a matching dictionary format. The loader verifies the selected Q8 model's SHA-256 and reads its pronunciation policy. Both models have one speaker at index 0. The frontend keeps checked syllables together for `M` and splits their final closures for `F`.

## Build and test

Use Bun 1.5.0 and [Blood](https://github.com/anomalyco/blood) 0.0.26. Blood uses Clang to link the native tools on macOS. The build and native tests work without model files.

```sh
bun run build
blood test
target/blood/yue-frontend --text "今日開會，記得帶 laptop。"
```

The [build script](scripts/build.ts) checks the speech symbol contract and compiles the [TypeScript wrapper](src/siusiu.ts) and [browser worker](examples/worker.ts) into `runtime/siusiu.mjs`, `runtime/siusiu.d.mts` and `runtime/worker.mjs`. After editing [the contract](contracts/yue_l1_1.json), run `bun run codegen` to regenerate both Blood files. Use `bun run codegen --check` to check them without writing.

Blood compiles [`src/frontend/`](src/frontend/) and [`src/runtime/`](src/runtime/) into WebAssembly modules in `runtime/` and native tools in `target/blood/`. Existing voice files stay in place. The native frontend prints pronunciation data. The `siusiu-verify` CLI accepts JSON on standard input for stage-by-stage inspection.

With both voice files in `runtime/`, run the integration tests or build the full release.

```sh
bun test
bun run package
```

The [packager](scripts/package.ts) rebuilds the runtime, runs both test suites and writes the standalone HTML demo, runtime ZIP, source ZIP and `SHA256SUMS` to `dist/`. The runtime ZIP includes checksums for its individual files.

To type-check the whole project, including examples and tests, run `bun install --frozen-lockfile` once for Bun’s type definitions, then `bun check`.

## Scope and limitations

- The [frontend](src/frontend/text.blood) converts Cantonese and English text into speech tokens. The [acoustic model](src/runtime/model.blood) and [vocoder](src/runtime/audio.blood) turn those tokens into audio. Both packages use the [same 136-symbol contract](contracts/yue_l1_1.json).
- Each call supports up to 512 speech tokens and 3,000 acoustic frames (32 seconds). Split longer passages at sentence boundaries.
- Listen back to names, telephone numbers, floor labels and mixed time formats. For example, spelling out a number digit by digit can prevent it being read as a single quantity.
- The JavaScript wrapper scales down the entire utterance if the waveform peak exceeds 0.99. Direct float PCM callers should check peaks before converting to an integer format.

## Voices and credits

Both voices are synthetic. We generated speaker seeds with [Qwen VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) and used [Koelony Pica](https://huggingface.co/koelony/Pica-Qwen3-TTS-1.7B-Cantonese-HK-Preview) to produce Cantonese references and training speech. The original runs did not record the exact upstream weight revisions. Pica's model card does not list all of its fine-tuning data.

The project code and weights use [Apache 2.0](LICENSE). The compiled dictionaries include [Rime Cantonese](https://github.com/rime/rime-cantonese) under CC BY 4.0 and [CMUdict](src/frontend/data/CMUDICT_LICENSE.txt) under BSD-2-Clause. Keep the [third-party notices](NOTICE), license and CMUdict terms with redistributed runtimes.

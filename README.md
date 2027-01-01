<img src="site/icon.svg" width="54" height="54" alt="">

# siusiu-tts

Hong Kong Cantonese text to speech with English code-switching. The voices run locally in a browser, Bun or Node.js.

The three Q8 model files total **6.27 MiB** on disk, or **7.77 MiB** with the shared WebAssembly modules and dictionaries.

> 下晝一齊去飲杯 coffee，好唔好？

| Voice | Q8 model | Raw GGUF size | With shared files | Sample |
| --- | --- | ---: | ---: | --- |
| `F-micro` · Female | [`siusiu-f-micro.gguf`](models/siusiu-f-micro.gguf) | **2.49 MiB** (2,607,040 bytes) | 3.98 MiB | [WAV · 2.89 s](assets/examples/siusiu-f-micro.wav) |
| `M-micro` · Male | [`siusiu-m-micro.gguf`](models/siusiu-m-micro.gguf) | **2.49 MiB** (2,607,040 bytes) | 3.98 MiB | [WAV · 2.65 s](assets/examples/siusiu-m-micro.wav) |
| `M-nano` · Male | [`siusiu-m-nano.gguf`](models/siusiu-m-nano.gguf) | **1.30 MiB** (1,363,232 bytes) | 2.80 MiB | [WAV · 2.72 s](assets/examples/siusiu-m-nano.wav) |

The voices share two WebAssembly modules and **0.82 MiB** of compressed Cantonese and English dictionaries.

**[Try it in your browser](https://siusiu.chocology.dev)**

## JavaScript

The same module works in a browser, Bun and Node.js. [Build the runtime](#build-and-test) first. For a browser deployment, serve the `runtime/` directory on localhost or HTTPS. Load a voice once and reuse it for short utterances.

```js
import { loadVoice, encodeWav } from "./runtime/siusiu.mjs";

const speak = await loadVoice("M-nano");
const pcm = speak("今晚去邊度食飯呀？"); // Float32Array, 24 kHz mono
const wav = new Blob([encodeWav(pcm)], { type: "audio/wav" });
```

Use the JavaScript loader, WebAssembly modules, dictionaries and GGUF files from the same build. The frontend expects a matching dictionary format. The loader verifies the selected Q8 model's SHA-256 and reads its pronunciation policy. Each model has one speaker at index 0. The frontend keeps checked syllables together for `M-nano` and splits their final closures for `F-micro` and `M-micro`.

## Build and test

Use Bun 1.5.0 and [Blood](https://github.com/anomalyco/blood) 0.0.26. Blood uses Clang to link the native tools on macOS.

```sh
bun run build
blood test
target/blood/yue-frontend --text "今日開會，記得帶 laptop。"
```

The [build script](scripts/build.ts) checks the speech symbol contract and compiles the [TypeScript wrapper](src/siusiu.ts) and [browser worker](examples/worker.ts) into `runtime/siusiu.mjs`, `runtime/siusiu.d.mts` and `runtime/worker.mjs`. After editing [the contract](contracts/yue_l1_1.json), run `bun run codegen` to regenerate both Blood files. Use `bun run codegen --check` to check them without writing.

Blood compiles [`src/frontend/`](src/frontend/) and [`src/runtime/`](src/runtime/) into WebAssembly modules in `runtime/` and native tools in `target/blood/`. The build copies the voices from [`models/`](models/). The native frontend prints pronunciation data. The `siusiu-verify` CLI accepts JSON on standard input for stage-by-stage inspection.

After building, run the integration tests or package the full release.

```sh
bun install --frozen-lockfile
bun test
bun run package
```

The [packager](scripts/package.ts) rebuilds the runtime, runs both test suites and writes the standalone HTML demo, runtime ZIP, source ZIP and `SHA256SUMS` to `dist/`. The runtime ZIP includes checksums for its individual files.

To type-check the whole project, including the site, examples and tests, run `bun check` after installing packages.

### Website

The [site](site/) uses Vite. Build the runtime first.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [127.0.0.1:8000](http://127.0.0.1:8000/). The browser synthesizes speech in a worker. It never sends your text to the server.

`bun run site` builds the site into `dist/site/`, including everything in `runtime/`. Upload that folder to any static host with HTTPS. `bun run preview` serves the built copy locally.

## Scope and limitations

- The [frontend](src/frontend/text.blood) converts Cantonese and English text into speech tokens. The [acoustic model](src/runtime/model.blood) and [vocoder](src/runtime/audio.blood) turn those tokens into audio. Both packages use the [same 136-symbol contract](contracts/yue_l1_1.json).
- Each call supports up to 512 speech tokens and 3,000 acoustic frames (32 seconds). Split longer passages at sentence boundaries.
- Listen back to names, telephone numbers, floor labels and mixed time formats. For example, spelling out a number digit by digit can prevent it being read as a single quantity.
- The JavaScript wrapper scales down the entire utterance if the waveform peak exceeds 0.99. Direct float PCM callers should check peaks before converting to an integer format.

## Voices and credits

The voices are synthetic. `M-nano` and `M-micro` share one speaker but were trained separately. We generated speaker seeds with [Qwen VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) and used [Koelony Pica](https://huggingface.co/koelony/Pica-Qwen3-TTS-1.7B-Cantonese-HK-Preview) to produce Cantonese references and training speech. The original runs did not record the exact upstream weight revisions. Pica's model card does not list all of its fine-tuning data.

The project code and weights use [Apache 2.0](LICENSE). The compiled dictionaries include [Rime Cantonese](https://github.com/rime/rime-cantonese) under CC BY 4.0 and [CMUdict](src/frontend/data/CMUDICT_LICENSE.txt) under BSD-2-Clause. Keep the [third-party notices](NOTICE), license and CMUdict terms with redistributed runtimes.

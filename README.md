<img src="site/icon.svg" width="54" height="54" alt="">

# siusiu-tts

Hong Kong Cantonese text to speech with English code-switching. The voices run locally, in a browser or anywhere else that runs WebAssembly.

The three Q8 model files total **6.27 MiB** on disk, or **7.77 MiB** with the shared WebAssembly modules and dictionaries.

> 下晝一齊去飲杯 coffee，好唔好？

| Voice | Q8 model | Raw GGUF size | With shared files | Sample |
| --- | --- | ---: | ---: | --- |
| `F-micro` · Female | [`siusiu-f-micro.gguf`](models/siusiu-f-micro.gguf) | **2.49 MiB** (2,607,040 bytes) | 3.98 MiB | [WAV · 2.89 s](assets/examples/siusiu-f-micro.wav) |
| `M-micro` · Male | [`siusiu-m-micro.gguf`](models/siusiu-m-micro.gguf) | **2.49 MiB** (2,607,040 bytes) | 3.98 MiB | [WAV · 2.65 s](assets/examples/siusiu-m-micro.wav) |
| `M-nano` · Male | [`siusiu-m-nano.gguf`](models/siusiu-m-nano.gguf) | **1.30 MiB** (1,363,232 bytes) | 2.80 MiB | [WAV · 2.72 s](assets/examples/siusiu-m-nano.wav) |

The voices share two WebAssembly modules and **0.82 MiB** of compressed Cantonese and English dictionaries.

**[Try it in your browser](https://siusiu.chocology.dev)**

## Use the files

Download a voice from the table above and these four shared files:

| File | Purpose |
| --- | --- |
| [`yue_frontend.wasm`](wasm/yue_frontend.wasm) | Turns text into speech tokens |
| [`yue_lexicon.bin.zlib`](src/frontend/data/yue_lexicon.bin.zlib) | Cantonese dictionary |
| [`en_cmudict.bin.zlib`](src/frontend/data/en_cmudict.bin.zlib) | English dictionary |
| [`siusiu.wasm`](wasm/siusiu.wasm) | Turns speech tokens into audio |

Take all the files from the same commit. The WebAssembly modules have no imports. Call `__wasm_call_ctors` once after instantiating each one.

1. Pass both dictionaries to `yue_frontend_load` and the voice to `siusiu_load`. Each returns a handle, or `0` if it fails.
2. Pass your text to `yue_frontend_process_json`. Use policy `0` for `F-micro` and `M-micro`, and `1` for `M-nano`. It writes JSON with `ids` and `tones`.
3. Pass `ids` and `tones` to `siusiu_synthesize_pcm` as 32-bit integers, with voice `0`, speed `1`, pitch shift `0` and pitch range `1`. It writes 24 kHz mono float samples.

Pass each array as a pointer and a length. Reserve memory with `blood_alloc(size, 16)` and release it with `blood_free(pointer, size)`. Calls can grow the memory, so create new views after each one. The exports in [the frontend](src/frontend/wasm.blood) and [the speech engine](src/runtime/wasm.blood) document every argument and return code. The website's [`engine.ts`](site/engine.ts) is a working example.

## Build and test

Use Bun 1.5.0 and [Blood](https://github.com/anomalyco/blood) 0.0.26. Blood uses Clang to link the native tools on macOS.

```sh
bun run build
blood test
target/blood/yue-frontend --text "今日開會，記得帶 laptop。"
```

The [build script](scripts/build.ts) checks the speech symbol contract. After editing [the contract](contracts/yue_l1_1.json), run `bun run codegen` to regenerate both Blood files. Use `bun run codegen --check` to check them without writing.

Blood compiles [`src/frontend/`](src/frontend/) and [`src/runtime/`](src/runtime/) into WebAssembly modules in [`wasm/`](wasm/) and native tools in `target/blood/`. Commit the rebuilt modules with your source changes, because the website uses them as they are. The native frontend prints pronunciation data. The `siusiu-verify` CLI accepts JSON on standard input for stage-by-stage inspection.

After building, run the integration tests or package the full release.

```sh
bun install --frozen-lockfile
bun test
bun run package
```

The [packager](scripts/package.ts) rebuilds the modules, runs both test suites and writes the standalone HTML demo, source ZIP and `SHA256SUMS` to `dist/`.

To type-check the whole project, including the site and tests, run `bun check` after installing packages.

### Website

The [site](site/) uses Vite and the files in `models/` and `wasm/`, so it needs Bun but not Blood.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [127.0.0.1:8000](http://127.0.0.1:8000/). The browser synthesizes speech in a worker. It never sends your text to the server.

`bun run site` builds the site into `dist/site/`. Upload that folder to any static host with HTTPS. `bun run preview` serves the built copy locally. Pushing to `main` updates [siusiu.chocology.dev](https://siusiu.chocology.dev).

## Scope and limitations

- The [frontend](src/frontend/text.blood) converts Cantonese and English text into speech tokens. The [acoustic model](src/runtime/model.blood) and [vocoder](src/runtime/audio.blood) turn those tokens into audio. Both packages use the [same 136-symbol contract](contracts/yue_l1_1.json).
- Each call supports up to 512 speech tokens and 3,000 acoustic frames (32 seconds). Split longer passages at sentence boundaries.
- Listen back to names, telephone numbers, floor labels and mixed time formats. For example, spelling out a number digit by digit can prevent it being read as a single quantity.
- Samples can exceed full scale. Check the peak before converting to an integer format. The website scales the whole utterance down if it exceeds 0.99.

## How we trained the voices

siusiu learned from recordings made by a much larger model, a process called distillation. No human voice recordings went into training.

1. **Design two voices.** [Qwen VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) generated one male and one female speaker.
2. **Write the script.** We combined sentences from [Common Voice](https://commonvoice.mozilla.org/) and [HKCanCor](https://github.com/fcbond/hkcancor) with our own Cantonese, English and mixed prompts.
3. **Record the teacher.** [Pica](https://github.com/koelony/koel-tts-pica), a 4.54 GB Cantonese model, read the script in both voices.
4. **Filter the recordings.** We used [Koelony's Cantonese speech recognizer](https://huggingface.co/koelony/Qwen3-ASR-1.7B-Cantonese-HK) to drop misread clips, along with any that drifted from the intended voice. This left 9.8 hours of male speech and 6.2 hours of female speech.
5. **Train the small models.** [Montreal Forced Aligner](https://github.com/MontrealCorpusTools/Montreal-Forced-Aligner) matched each sound to its place in the audio. Each model then trained for 80,000 steps and was compressed to 8-bit weights. `M-nano` trained on the male voice alone. `F-micro` and `M-micro` come from one model trained on both voices.

The original runs did not record the exact versions of the Qwen and Pica weights. Pica's model card does not list all of its fine-tuning data.

## Credits

siusiu builds on the work of these projects:

- [chibi-tts](https://github.com/simulacra-inc/chibi-tts) by Sakasegawa and simulacra-inc, for the small speech model, vocoder and model file format, and [chibi-runtime](https://github.com/simulacra-inc/chibi-runtime), for the inference engine we ported to Blood.
- [mili-tts](https://github.com/kevinzhow/mili-tts) and [chibi_tts_flutter](https://github.com/kevinzhow/chibi_tts_flutter) by Kevin Zhou, for bringing that design to Mandarin and for the reference runtime.
- [tiny-voca](https://github.com/n4ze3m/tiny-voca) by Muhammed Nazeem, the codebase chibi-tts began from.
- [Pica](https://github.com/koelony/koel-tts-pica) by Koelony, our teacher model.
- [Rime Cantonese](https://github.com/rime/rime-cantonese) by CanCLID and [CMUdict](https://github.com/cmusphinx/cmudict), for the pronunciation dictionaries.

The project code and weights use [Apache 2.0](LICENSE). The compiled dictionaries include [Rime Cantonese](https://github.com/rime/rime-cantonese) under CC BY 4.0 and [CMUdict](src/frontend/data/CMUDICT_LICENSE.txt) under BSD-2-Clause. Keep the [third-party notices](NOTICE), license and CMUdict terms with redistributed runtimes.

#!/usr/bin/env bash
# Build the two WebAssembly modules and the native command-line tools.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p runtime target/blood
for package in yue_frontend chibi_tts; do
    blood build "$package" --target wasm32-unknown-unknown --emit cdylib --release -o "runtime/$package.wasm"
done
blood build yue_frontend.cli.main --release -o target/blood/yue-frontend
blood build chibi_tts.verify.main --release -o target/blood/chibi-tts-verify

cp yue_frontend/data/{yue_lexicon,en_cmudict}.bin.zlib runtime/
for dir in runtime target/blood; do
    cp LICENSE NOTICE yue_frontend/data/CMUDICT_LICENSE.txt "$dir/"
done

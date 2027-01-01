#!/usr/bin/env bash
# Build the JavaScript module, WebAssembly modules and native tools.
set -euo pipefail
cd "$(dirname "$0")/.."

bun_version=1.5.0
if [[ "$(bun --version)" != "$bun_version" ]]; then
    echo "Use Bun $bun_version to build smolpica.mjs." >&2
    exit 1
fi

mkdir -p runtime target/blood
bun build src/smolpica.ts --check --dts --target=browser --format=esm \
    --outdir=target/bun --entry-naming='[name].mjs'
cp target/bun/smolpica.{mjs,d.mts} runtime/

for package in yue_frontend smolpica; do
    blood build "$package" --target wasm32-unknown-unknown --emit cdylib --release -o "runtime/$package.wasm"
done
blood build yue_frontend.cli.main --release -o target/blood/yue-frontend
blood build smolpica.cli.main --release -o target/blood/smolpica-verify

cp src/frontend/data/{yue_lexicon,en_cmudict}.bin.zlib runtime/
for dir in runtime target/blood; do
    cp LICENSE NOTICE src/frontend/data/CMUDICT_LICENSE.txt "$dir/"
done

import { $ } from "bun";
import { generate } from "../contracts/codegen.ts";
import { packageManager } from "../package.json" with { type: "json" };

export const dictionaries = ["en_cmudict.bin.zlib", "yue_lexicon.bin.zlib"];
const modules = { smolpica: "smolpica-verify", yue_frontend: "yue-frontend" };
export const assets = [
  ...Object.keys(modules).map(name => name + ".wasm"),
  "hk_f1.gguf", "hk_m1.gguf", ...dictionaries,
];
export const credits = ["LICENSE", "NOTICE", "CMUDICT_LICENSE.txt"];
export const runtime = ["smolpica.mjs", "smolpica.d.mts", "worker.mjs", ...assets, ...credits];

export async function build() {
  if (`bun@${Bun.version}` !== packageManager) {
    throw new Error(`Build with ${packageManager}, found bun@${Bun.version}`);
  }
  process.chdir(import.meta.dir + "/..");
  await generate("check");

  const api = await Bun.build({
    entrypoints: ["src/smolpica.ts"],
    target: "browser",
    format: "esm",
    naming: "[name].mjs",
    check: true,
    dts: true,
  });
  for (const file of api.outputs) {
    if (file.kind === "entry-point" || file.kind === "declaration") {
      await Bun.write("runtime/" + file.path, file);
    }
  }

  // The hosted demo imports the same module that ships with the runtime.
  const worker = await Bun.build({
    entrypoints: ["examples/worker.ts"],
    target: "browser",
    format: "esm",
    check: true,
    plugins: [{
      name: "runtime",
      setup(builder) {
        builder.onResolve({ filter: /^#smolpica$/ }, () => ({ path: "./smolpica.mjs", external: true }));
      },
    }],
  });
  await Bun.write("runtime/worker.mjs", worker.outputs[0]);

  for (const name of dictionaries) await Bun.write("runtime/" + name, Bun.file("src/frontend/data/" + name));
  for (const name of credits) {
    const source = Bun.file(name === "CMUDICT_LICENSE.txt" ? "src/frontend/data/" + name : name);
    await Bun.write("runtime/" + name, source);
    await Bun.write("target/blood/" + name, source);
  }
  for (const [pkg, tool] of Object.entries(modules)) {
    await $`blood build ${pkg} --target wasm32-unknown-unknown --emit cdylib --release -o runtime/${pkg}.wasm`;
    await $`blood build ${pkg}.cli.main --release -o target/blood/${tool}`;
  }
}

if (import.meta.main) await build();

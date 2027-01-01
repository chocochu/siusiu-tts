import { $ } from "bun";
import { generate } from "../contracts/codegen.ts";
import { packageManager } from "../package.json" with { type: "json" };

const modules = { siusiu: "siusiu-verify", yue_frontend: "yue-frontend" };
export const credits = {
  LICENSE: "LICENSE",
  NOTICE: "NOTICE",
  "CMUDICT_LICENSE.txt": "src/frontend/data/CMUDICT_LICENSE.txt",
};

export async function build() {
  if (`bun@${Bun.version}` !== packageManager) {
    throw new Error(`Build with ${packageManager}, found bun@${Bun.version}`);
  }
  process.chdir(import.meta.dir + "/..");
  await generate("check");
  for (const [name, path] of Object.entries(credits)) await Bun.write("target/blood/" + name, Bun.file(path));
  for (const [pkg, tool] of Object.entries(modules)) {
    await $`blood build ${pkg} --target wasm32-unknown-unknown --emit cdylib --release -o wasm/${pkg}.wasm`;
    await $`blood build ${pkg}.cli.main --release -o target/blood/${tool}`;
  }
}

if (import.meta.main) await build();

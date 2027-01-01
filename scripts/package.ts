import { $ } from "bun";
import { name, version } from "../package.json" with { type: "json" };
import { assets, build, credits, dictionaries, runtime } from "./build.ts";

const release = `${name}-${version}`;
type Files = Record<string, Uint8Array<ArrayBuffer>>;

async function read(paths: string[]): Promise<Files> {
  const files: Files = {};
  for (const path of paths) files[path] = await Bun.file(path).bytes();
  return files;
}

function checksums(files: Files) {
  return Object.entries(files).map(([path, data]) => `${Bun.SHA256.hash(data, "hex")}  ${path}\n`).join("");
}

async function zip(files: Files, prefix = "") {
  // A fixed timestamp and entry order make the ZIP independent of local file dates.
  const entries: Record<string, File> = {};
  for (const path of Object.keys(files).sort()) {
    entries[prefix + path] = new File([files[path]], path, { lastModified: 0 });
  }
  return new Bun.Archive(entries, { format: "zip" }).bytes();
}

function inline(page: string, pattern: string, value: string) {
  if (page.indexOf(pattern) < 0 || page.indexOf(pattern) !== page.lastIndexOf(pattern)) {
    throw new Error(`Expected exactly one ${pattern} in the browser example`);
  }
  return page.replace(pattern, () => value);
}

async function offlinePage(files: Files) {
  // A classic worker can run from a local file with an opaque origin.
  const { outputs } = await Bun.build({
    entrypoints: ["examples/worker.mjs"],
    target: "browser",
    format: "iife",
    define: { "import.meta.url": "self.location.href" },
  });
  const base64 = (path: string) => Buffer.from(files["runtime/" + path]).toString("base64");
  const data = Object.fromEntries(assets.map(path => [path, base64(path)]));
  const worker = `self.assets = ${JSON.stringify(data)};\n${await outputs[0].text()}`;
  const blob = `URL.createObjectURL(new Blob([${JSON.stringify(worker)}], {type: "text/javascript"}))`;
  let page = await Bun.file("examples/index.html").text();
  page = inline(page, '"./worker.mjs", { type: "module" }', blob);
  const icon = Buffer.from(await Bun.file("assets/icon.svg").arrayBuffer()).toString("base64");
  page = page.replaceAll("../assets/icon.svg", "data:image/svg+xml;base64," + icon);
  for (const path of credits) {
    const url = "data:text/plain;charset=utf-8;base64," + base64(path);
    page = inline(page, `href="../runtime/${path}"`, `download="${path}" href="${url}"`);
  }
  if (/\.\.\/(assets|runtime|src)\/|\.\/worker\.mjs/.test(page)) throw new Error("Unresolved file in offline demo");
  return new TextEncoder().encode(page);
}

await build();
await $`blood test`;
await $`${process.execPath} test ./tests`;

// Include only public sources and fixtures, even in a checkout with local build outputs.
const sources = [
  ".gitignore", "LICENSE", "NOTICE", "README.md", "bun.lock", "package.json", "tsconfig.json", "workspace.blood",
  "assets/icon.svg", "assets/examples/hk_f1.wav", "assets/examples/hk_m1.wav",
  "contracts/codegen.ts", "contracts/yue_l1_1.json",
  "examples/index.html", "examples/speak.mjs", "examples/worker.mjs",
  "scripts/build.ts", "scripts/package.ts", "scripts/serve.ts",
  "src/smolpica.ts", "src/runtime/verify.mjs",
  ...new Bun.Glob("src/{frontend,runtime}/*.blood").scanSync(),
  "src/frontend/data/CMUDICT_LICENSE.txt", "src/frontend/data/compile_report.json",
  ...dictionaries.map(path => "src/frontend/data/" + path),
  "tests/runtime.test.mjs", "tests/fixtures/adversarial.txt",
];

const files = await read(runtime.map(path => "runtime/" + path));
files["runtime/SHA256SUMS"] = new TextEncoder().encode(checksums(files));
const downloads: Files = {
  [release + ".html"]: await offlinePage(files),
  [release + "-runtime.zip"]: await zip(files),
  [release + "-source.zip"]: await zip(await read(sources), name + "/"),
};
for (const [path, bytes] of Object.entries(downloads)) await Bun.write("dist/" + path, bytes);
await Bun.write("dist/SHA256SUMS", checksums(downloads));
console.log(`Packaged ${release} in dist/`);

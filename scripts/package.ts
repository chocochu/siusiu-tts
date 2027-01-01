import { $ } from "bun";
import { build as buildSite, type Rolldown } from "vite";
import { name, version } from "../package.json" with { type: "json" };
import { assets, build, credits, dictionaries, models, runtime } from "./build.ts";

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
    throw new Error(`Expected exactly one ${pattern} in the site`);
  }
  return page.replace(pattern, () => value);
}

async function offlinePage(files: Files) {
  // A classic worker can run from a local file with an opaque origin.
  const { outputs } = await Bun.build({
    entrypoints: ["runtime/worker.mjs"],
    target: "browser",
    format: "iife",
    define: { "import.meta.url": "self.location.href" },
  });
  const base64 = (path: string) => Buffer.from(files["runtime/" + path]).toString("base64");
  const data = Object.fromEntries(assets.map(path => [path, base64(path)]));
  const worker = `self.assets = ${JSON.stringify(data)};\n${await outputs[0].text()}`;

  const site = await buildSite({
    root: "site",
    logLevel: "warn",
    publicDir: false,
    build: { write: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER },
  }) as Rolldown.RolldownOutput;
  let page = "";
  const icons: [path: string, url: string][] = [];
  const tags: [pattern: RegExp, tag: string][] = [];
  for (const file of site.output) {
    if (file.type === "chunk") {
      tags.push([/<script type="module"[^>]* src="[^"]*"><\/script>/, `<script type="module">${file.code}</script>`]);
    } else if (file.fileName === "index.html") {
      page = String(file.source);
    } else if (file.fileName.endsWith(".css")) {
      tags.push([/<link rel="stylesheet"[^>]*>/, `<style>${file.source}</style>`]);
    } else {
      // Vite keeps favicons as files at any inline limit.
      const url = `data:${Bun.file(file.fileName).type};base64,${Buffer.from(file.source).toString("base64")}`;
      icons.push([`./${file.fileName}`, url]);
    }
  }
  for (const [path, url] of icons) page = inline(page, path, url);
  for (const path of credits) {
    const url = "data:text/plain;charset=utf-8;base64," + base64(path);
    page = inline(page, `href="./${path}"`, `download="${path}" href="${url}"`);
  }
  if (/<\/script/i.test(worker)) throw new Error("The worker would end its script tag early");
  tags.push([/<\/body>/, `<script type="text/plain" id="worker">${worker}</script>\n</body>`]);
  for (const [pattern, tag] of tags) page = inline(page, page.match(pattern)?.[0] ?? String(pattern), tag);
  if (/(src|href)="\.{0,2}\//.test(page)) throw new Error("Unresolved file in offline demo");
  return new TextEncoder().encode(page);
}

await build();
await $`blood test`;
await $`${process.execPath} test ./tests`;

// Include only public sources and fixtures, even in a checkout with local build outputs.
const sources = [
  ".gitignore", "LICENSE", "NOTICE", "README.md", "bun.lock", "package.json", "tsconfig.json", "workspace.blood",
  "site/icon.svg", ...models.flatMap(model => [`models/${model}.gguf`, `assets/examples/${model}.wav`]),
  "contracts/codegen.ts", "contracts/yue_l1_1.json",
  "examples/speak.ts", "examples/worker.ts",
  "scripts/build.ts", "scripts/package.ts", "scripts/vercel.sh", "vercel.json",
  ...new Bun.Glob("site/*.{html,css,ts,png}").scanSync(), ...new Bun.Glob("site/audio/*.mp3").scanSync(),
  "src/siusiu.ts", "src/runtime/verify.ts",
  ...new Bun.Glob("src/{frontend,runtime}/*.blood").scanSync(),
  "src/frontend/data/CMUDICT_LICENSE.txt", "src/frontend/data/compile_report.json",
  ...dictionaries.map(path => "src/frontend/data/" + path),
  "tests/runtime.test.ts", "tests/fixtures/adversarial.txt",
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

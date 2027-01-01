import { $ } from "bun";
import { build as buildSite, type Rolldown } from "vite";
import { name, version } from "../package.json" with { type: "json" };
import { build, credits } from "./build.ts";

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

async function offlinePage() {
  const site = await buildSite({
    root: "site",
    logLevel: "warn",
    publicDir: false,
    build: { write: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER },
  }) as Rolldown.RolldownOutput;
  let page = "";
  let worker = "";
  const icons: [path: string, url: string][] = [];
  const tags: [pattern: RegExp, tag: string][] = [];
  for (const file of site.output) {
    if (file.type === "chunk") {
      tags.push([/<script type="module"[^>]* src="[^"]*"><\/script>/, `<script type="module">${file.code}</script>`]);
    } else if (file.fileName === "index.html") {
      page = String(file.source);
    } else if (file.fileName.endsWith(".css")) {
      tags.push([/<link rel="stylesheet"[^>]*>/, `<style>${file.source}</style>`]);
    } else if (/worker.*\.js$/.test(file.fileName)) {
      // A classic worker can run from a local file with an opaque origin.
      worker = String(file.source);
    } else {
      // Vite keeps favicons as files at any inline limit.
      const url = `data:${Bun.file(file.fileName).type};base64,${Buffer.from(file.source).toString("base64")}`;
      icons.push([`./${file.fileName}`, url]);
    }
  }
  for (const [path, url] of icons) page = inline(page, path, url);
  for (const [name, path] of Object.entries(credits)) {
    const url = "data:text/plain;charset=utf-8;base64," + Buffer.from(await Bun.file(path).bytes()).toString("base64");
    page = inline(page, `href="./${name}"`, `download="${name}" href="${url}"`);
  }
  if (!worker) throw new Error("The site has no worker");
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
  ...["models/*.gguf", "wasm/siusiu.wasm", "assets/examples/*.wav"].flatMap(files => [...new Bun.Glob(files).scanSync()]),
  "contracts/codegen.ts", "contracts/yue_l1_1.json",
  "scripts/build.ts", "scripts/package.ts", "vercel.json",
  ...new Bun.Glob("site/*.{html,css,ts,png,svg}").scanSync(), ...new Bun.Glob("site/audio/*.mp3").scanSync(),
  ...Object.keys(credits).map(name => "site/public/" + name), "site/public/og.png", "src/runtime/verify.ts",
  ...[...new Bun.Glob("src/{frontend,runtime}/*.blood").scanSync()].filter(path => !path.endsWith("/data_generated.blood")),
  "src/frontend/data/CMUDICT_LICENSE.txt", "src/frontend/data/compile_report.json",
  "src/frontend/data/en_cmudict.bin.zlib", "src/frontend/data/yue_lexicon.bin.zlib",
  "tests/engine.test.ts", "tests/fixtures/adversarial.txt",
];

const downloads: Files = {
  [release + ".html"]: await offlinePage(),
  [release + "-source.zip"]: await zip(await read(sources), name + "/"),
};
for (const [path, bytes] of Object.entries(downloads)) await Bun.write("dist/" + path, bytes);
await Bun.write("dist/SHA256SUMS", checksums(downloads));
console.log(`Packaged ${release} in dist/`);

"""Build the runtime ZIP and a self-contained copy of the browser example."""

import base64
import hashlib
import json
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
NAME = "smolpica-tts-2.5.0"
ASSETS = (
    "chibi_tts.wasm",
    "yue_frontend.wasm",
    "hk_f1.gguf",
    "hk_m1.gguf",
    "en_cmudict.bin.zlib",
    "yue_lexicon.bin.zlib",
)
CREDITS = ("LICENSE", "NOTICE", "CMUDICT_LICENSE.txt")


def b64(data):
    return base64.b64encode(data).decode("ascii")


def inline(source, pattern, replacement):
    if source.count(pattern) != 1:
        raise ValueError(f"Expected one copy of {pattern!r} in the browser example")
    return source.replace(pattern, replacement)


def portable_page(files):
    # Inline only local code and data so a file:// page needs no server or network.
    page = (ROOT / "examples/index.html").read_text(encoding="utf-8")
    worker = (ROOT / "examples/worker.mjs").read_text(encoding="utf-8")
    module = (ROOT / "src/smolpica.mjs").read_text(encoding="utf-8")
    # Classic blob workers also run when a browser gives local files an opaque origin.
    module = module.replace("export ", "").replace("import.meta.url", "self.location.href")
    worker = inline(worker, 'import { encodeWav, loadVoice } from "../src/smolpica.mjs";', module)
    worker = inline(worker, "loadVoice(voice)", "loadVoice(voice, readFile)")
    assets = {name: b64(files[name]) for name in ASSETS}
    worker += f"\nconst assets = {json.dumps(assets)};\n"
    worker += "function readFile(name) { return Uint8Array.from(atob(assets[name]), c => c.charCodeAt(0)); }"
    blob = "URL.createObjectURL(new Blob([" + json.dumps(worker) + '], {type: "text/javascript"}))'
    page = inline(page, '"./worker.mjs", { type: "module" }', blob)
    page = page.replace(
        "../assets/icon.svg", "data:image/svg+xml;base64," + b64((ROOT / "assets/icon.svg").read_bytes())
    )
    for name in CREDITS:
        url = "data:text/plain;charset=utf-8;base64," + b64(files[name])
        page = inline(page, f'href="../runtime/{name}"', f'download="{name}" href="{url}"')
    if any(ref in page for ref in ("../assets/", "./worker.mjs", 'href="../runtime/', "../src/")):
        raise ValueError("Unresolved file in offline demo")
    return page


def main():
    subprocess.run(["node", "--test", "tests/runtime.test.mjs"], cwd=ROOT, check=True)
    files = {name: (ROOT / "runtime" / name).read_bytes() for name in (*ASSETS, *CREDITS)}
    for name, data in files.items():
        if name.endswith((".wasm", ".gguf")):
            continue
        directory = ROOT if name in {"LICENSE", "NOTICE"} else ROOT / "yue_frontend/data"
        if data != (directory / name).read_bytes():
            raise ValueError(f"Stale {name}. Rebuild the runtime first.")
    page = portable_page(files)
    checksums = "".join(f"{hashlib.sha256(data).hexdigest()}  runtime/{name}\n" for name, data in files.items())
    DIST.mkdir(exist_ok=True)
    with ZipFile(DIST / f"{NAME}-runtime.zip", "w") as archive:
        for name, data in files.items():
            archive.writestr(ZipInfo("runtime/" + name), data, compress_type=ZIP_DEFLATED)
        archive.writestr(ZipInfo("runtime/SHA256SUMS"), checksums)
    (DIST / f"{NAME}.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    main()

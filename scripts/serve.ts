import { runtime } from "./build.ts";

// Only serve the demo and the files that ship with it.
const files = new Set([
  "examples/index.html", "examples/worker.mjs", "assets/icon.svg",
  ...runtime.map(path => "runtime/" + path),
]);

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 8000,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/examples") {
      return Response.redirect(new URL("/examples/", url));
    }
    const path = url.pathname === "/examples/" ? "examples/index.html" : url.pathname.slice(1);
    if (files.has(path)) {
      const file = Bun.file(`${import.meta.dir}/../${path}`);
      if (await file.exists()) return new Response(file);
    }
    return new Response("Not found", { status: 404 });
  },
});
console.log(new URL("/examples/", server.url).href);

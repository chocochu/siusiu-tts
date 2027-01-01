import { defineConfig } from "vite";

export default defineConfig({
  // Relative URLs let the built site sit in any folder of a host.
  base: "./",
  // Serve the voices, WebAssembly, dictionaries and licenses as they ship.
  publicDir: "../runtime",
  build: { outDir: "../dist/site", emptyOutDir: true },
  server: { host: "127.0.0.1", port: 8000 },
  preview: { host: "127.0.0.1", port: 8000 },
});

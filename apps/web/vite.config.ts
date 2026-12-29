/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

/**
 * Sonner injects its stylesheet as an inline <style>, which our Content-Security-Policy blocks.
 * We import the same file as CSS (components/ui.tsx), so the injection is switched off.
 */
const sonnerWithoutInlineStyle: Plugin = {
  name: "sonner-without-inline-style",
  transform(code, id) {
    if (/sonner[\\/]dist[\\/]index\.mjs/.test(id)) return code.replace("function __insertCSS(code) {", "function __insertCSS(code) {\n  return;");
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), sonnerWithoutInlineStyle],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: 5173,
    // The API and the web app share one origin in development, as they do behind nginx in
    // production, so session cookies stay first-party.
    proxy: { "/api": process.env.API_PROXY ?? "http://localhost:8080" },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
});

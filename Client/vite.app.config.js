// The phone app: app.html and app/, built into Mobile/www. The website's build
// (vite.config.js) never includes it.
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import interfaceWords from "./vite.interfaceWords.js";
import appResolve, { MOBILE } from "./app/vitePlugin.js";

const LIVE_API = "https://api.paysso.et";
const at = (...parts) => path.resolve(__dirname, ...parts);

export default defineConfig(({ command, mode }) => {
  const api = process.env.VITE_API_URL ?? (command === "build" && mode === "production" ? LIVE_API : "");
  const proxy = { target: process.env.API_PROXY_TARGET || "http://localhost:5002", changeOrigin: true };
  return {
    plugins: [appResolve(), interfaceWords(), react()],
    // No .env files: the app's one setting comes from the command line.
    envDir: false,
    publicDir: false,
    define: { "import.meta.env.VITE_API_URL": JSON.stringify(api) },
    resolve: { alias: { "@": at("src") }, dedupe: ["react", "react-dom", "html5-qrcode"] },
    build: { outDir: path.join(MOBILE, "www"), emptyOutDir: true, rollupOptions: { input: at("app.html") } },
    server: { proxy: { "/api": proxy, "/uploads": proxy }, fs: { allow: [at(".."), at("../Server/utils")] } },
    preview: { proxy: { "/api": proxy, "/uploads": proxy } },
  };
});

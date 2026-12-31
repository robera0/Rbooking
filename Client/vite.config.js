import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import netlify from "@netlify/vite-plugin";
import eventFiles from "./vite.eventFiles.js";
import interfaceWords from "./vite.interfaceWords.js";
import telegramDevSignIn from "./telegram/devPlugin.js";

export default defineConfig({
  // The Netlify plugin follows public/_redirects, which forwards /api to the
  // LIVE backend. Only load it on Netlify, so local work stays local.
  plugins: [
    react(),
    tailwindcss(),
    telegramDevSignIn(),
    eventFiles(),
    interfaceWords(),
    ...(process.env.NETLIFY ? [netlify({ edgeFunctions: { enabled: false } })] : []),
  ],

  // The website, and the Telegram mini app as a second small page.
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        telegram: path.resolve(__dirname, "telegram.html"),
      },
    },
  },

  optimizeDeps: {
    include: ["react", "react-dom"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
    dedupe: ["react", "react-dom"],
  },
  server: {
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET || "http://localhost:5002",
        changeOrigin: true,
      },
    },
  },
});

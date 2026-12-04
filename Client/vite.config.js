import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import netlify from "@netlify/vite-plugin";

export default defineConfig({
  // The Netlify plugin follows public/_redirects, which forwards /api to the
  // LIVE backend. Only load it on Netlify, so local work stays local.
  plugins: [
    react(),
    tailwindcss(),
    ...(process.env.NETLIFY ? [netlify({ edgeFunctions: { enabled: false } })] : []),
  ],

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
        target: "http://localhost:5002",
        changeOrigin: true,
      },
    },
  },
});

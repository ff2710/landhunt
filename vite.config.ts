/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { VitePWA } from "vite-plugin-pwa";
import pkg from "./package.json" with { type: "json" };

// Auf GitHub Pages liegt die App in einem Unterordner. Den Namen setzt der Workflow.
const base = process.env.BASE_PATH ?? "/";

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    // Die Kamera gibt es am iPhone nur über HTTPS, deshalb ein Test-Zertifikat für „npm run dev“.
    basicSsl(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        globPatterns: ["**/*.{js,mjs,css,html}"],
        // Kleine Bilder der Kartenwahl behalten, damit sie auch ohne Netz da sind
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cards\.scryfall\.io\/small\//,
            handler: "CacheFirst",
            options: { cacheName: "rahmenbilder", expiration: { maxEntries: 40 } },
          },
          {
            urlPattern: /^https:\/\/svgs\.scryfall\.io\/sets\//,
            handler: "CacheFirst",
            options: { cacheName: "setsymbole", expiration: { maxEntries: 300 } },
          },
        ],
      },
      manifest: {
        name: "Landhunt",
        short_name: "Landhunt",
        description: "Basic Lands mit der Kamera jagen",
        lang: "de",
        start_url: base,
        scope: base,
        display: "standalone",
        orientation: "portrait",
        background_color: "#000000",
        theme_color: "#000000",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
        ],
      },
    }),
  ],
  test: { environment: "node" },
});

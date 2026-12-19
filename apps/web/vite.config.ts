import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "BaanBill · สมุดค่าน้ำค่าไฟ",
        short_name: "BaanBill",
        description: "แบ่งบิลค่าน้ำค่าไฟระหว่างเจ้าของและลูกบ้าน ตรงบิลทุกสตางค์",
        lang: "th",
        theme_color: "#EA580C",
        background_color: "#FFFFFF",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        runtimeCaching: [
          { urlPattern: /^\/api\/(months|settings|me)/, handler: "NetworkFirst", options: { cacheName: "api", networkTimeoutSeconds: 4 } },
        ],
      },
    }),
  ],
  server: {
    proxy: { "/api": "http://localhost:8787" },
  },
});

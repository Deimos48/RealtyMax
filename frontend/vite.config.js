import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  server: {
    open: true,
    proxy: {
      "/api": {
        target: process.env.REALTYMAX_API_TARGET || "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
});

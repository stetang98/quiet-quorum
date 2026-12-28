import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 19500 },
  optimizeDeps: {
    exclude: ["@nymproject/mix-fetch", "@nymproject/mix-tunnel"],
  },
});

import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// The Worker that serves the whole site. Values the owner sets on the Worker
// itself (never here, this repo is public) are listed in .env.example.
export default defineConfig({
  worker: defineWorker({
    name: "united-web",
    entrypoint: "./src/worker/index.ts",
    compatibilityDate: "2026-12-17",
    workersDev: true,
    previewUrls: false,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      // Everything passes the Worker first, so every answer gets its headers;
      // only the hashed build files are served directly (public/_headers).
      runWorkerFirst: ["/*", "!/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // The finished snapshot of the resources library.
      RESOURCES: bindings.r2({ name: "united-web-beta", jurisdiction: "eu" }),
    },
    triggers: [triggers.scheduled({ schedule: "*/10 * * * *" })],
    observability: { enabled: true },
  }),
});

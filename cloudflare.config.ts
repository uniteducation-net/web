import {
  bindings,
  defineConfig,
  defineWorker,
  exports,
  triggers,
} from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

const rateLimit = (namespace: string, limit: number) =>
  bindings.rateLimit({ namespace, simple: { limit, period: 60 } });

// The Worker that serves the whole site. Values the owner sets on the Worker
// itself (never here, this repo is public) are listed in .env.example.
export default defineConfig({
  worker: defineWorker({
    name: "united-web",
    entrypoint,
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

      // The free assistant. The model names are the only place to change it:
      // "@cf/…" runs on Workers AI, "author/model" comes from the catalog.
      AI: bindings.ai(),
      AI_GATEWAY_ID: bindings.text("united-web-beta"),
      AI_MODEL: bindings.text("@cf/google/gemma-4-26b-a4b-it"),
      AI_DECISION_MODEL: bindings.text("@cf/cloudflare/clef-flash"),

      // Requests a minute per person and route (src/lib/request-guard.ts).
      RATE_TIGHT: rateLimit("7301", 5),
      RATE_NORMAL: rateLimit("7302", 20),
      RATE_WIDE: rateLimit("7303", 60),

      // Without these two nothing works; they are already on the Worker. The
      // optional ones (.env.example) are read from process.env.
      SESSION_SECRET: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
    },
    exports: {
      UsageCounter: exports.durableObject({ storage: "sqlite" }),
      SessionRegistry: exports.durableObject({ storage: "sqlite" }),
    },
    triggers: [triggers.scheduled({ schedule: "*/10 * * * *" })],
    observability: { enabled: true },
  }),
});

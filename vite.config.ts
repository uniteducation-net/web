import { cloudflare } from "@cloudflare/vite-plugin";
import mdx from "@mdx-js/rollup";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import { bindings } from "cf/config";
import { defineConfig, type Plugin } from "vite";
import vinext from "vinext";

const mdxPlugin = mdx({
  remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter, remarkGfm],
}) as Plugin;

const compile = mdxPlugin.transform as (
  this: unknown,
  value: string,
  id: string,
) => unknown;

/** The framework writes the full path of a source file into the bundle. */
const hideBuildPath: Plugin = {
  name: "hide-build-path",
  apply: "build",
  renderChunk: {
    order: "post",
    handler: (code) =>
      code.includes(import.meta.dirname)
        ? { code: code.replaceAll(import.meta.dirname, ""), map: null }
        : null,
  },
};

/** Set on the Worker when there is a value (.env.example explains each). */
const OPTIONAL_SECRETS = [
  "ALLOWED_HOSTS",
  "GITHUB_APP_ID",
  "GITHUB_APP_SLUG",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GITHUB_WORKSPACE_TEMPLATE",
  "CF_WEB_ANALYTICS_TOKEN",
];

/**
 * `--mode e2e` (tests/e2e): the same Worker, but every GitHub address leads to
 * a stand-in on this machine and the AI binding to a scripted one. Never
 * publish that build; scripts/check-output.mjs refuses it.
 */
const E2E_GITHUB = "http://localhost:4010";
const localGitHub: Plugin = {
  name: "local-github",
  apply: "build",
  renderChunk: {
    order: "post",
    handler: (code) => ({
      code: code
        .replaceAll("https://api.github.com", `${E2E_GITHUB}/api`)
        .replaceAll("https://github.com/login", `${E2E_GITHUB}/login`)
        .replaceAll("https://github.com/apps", `${E2E_GITHUB}/apps`)
        .replaceAll("https://codeload.github.com", `${E2E_GITHUB}/codeload`)
        .replaceAll("https://raw.githubusercontent.com", `${E2E_GITHUB}/raw`),
      map: null,
    }),
  },
};

export default defineConfig(({ mode, command }) => ({
  plugins: [
    hideBuildPath,
    mode === "e2e" && localGitHub,
    {
      ...mdxPlugin,
      enforce: "pre",
      // src/lib/content.ts also reads the plain text of an article (?raw).
      transform(value: string, id: string) {
        return id.includes("?raw") ? undefined : compile.call(this, value, id);
      },
    } as Plugin,
    vinext({ react: { compiler: true } }), // reads next.config.ts
    cloudflare({
      // The AI binding has no local version. With AI_REMOTE=1 and a Cloudflare
      // login it uses the real one, otherwise the chats answer "unavailable".
      remoteBindings: process.env.AI_REMOTE === "1",
      config: (config) => {
        if (!config.worker || !("env" in config.worker)) return config;
        const env = (config.worker.env ??= {});
        // .dev.vars only reaches the Worker for declared names. Published, the
        // optional ones stay undeclared, or it couldn't start without them.
        if (mode === "e2e" || command === "serve") {
          for (const name of OPTIONAL_SECRETS) env[name] = bindings.secret();
        }
        if (mode === "e2e") {
          env.AI = bindings.worker({ worker: "ai-stub" });
          // The stand-in is called over RPC, the real binding isn't.
          config.worker.compatibilityFlags = [
            ...(config.worker.compatibilityFlags ?? []),
            "enable_abortsignal_rpc",
          ];
        }
        return config;
      },
      ...(mode === "e2e" && {
        persistState: { path: ".cloudflare/e2e-state" },
        auxiliaryWorkers: [
          {
            config: {
              name: "ai-stub",
              entrypoint: "./tests/e2e/support/ai-stub.ts",
              compatibilityDate: "2026-12-17",
              compatibilityFlags: ["enable_abortsignal_rpc"],
            },
          },
        ],
      }),
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    }),
  ],
}));

import { cloudflare } from "@cloudflare/vite-plugin";
import mdx from "@mdx-js/rollup";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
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

export default defineConfig({
  plugins: [
    hideBuildPath,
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
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    }),
  ],
});

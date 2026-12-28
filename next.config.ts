import type { NextConfig } from "next";

// vinext reads this file (see vite.config.ts). Security headers are not set
// here but in src/worker/index.ts, because the script policy needs a fresh
// nonce for every answer.
const nextConfig: NextConfig = {
  pageExtensions: ["ts", "tsx", "md", "mdx"],
  experimental: {
    // No single root layout exists (route groups + [lang] dynamic segment),
    // so unmatched URLs are served by src/app/global-not-found.tsx.
    globalNotFound: true,
  },
  // Pages are rendered per request and fast: keep title and description in
  // the head for everyone instead of streaming them in later.
  htmlLimitedBots: /.*/,
  async redirects() {
    return [
      {
        source: "/workspace/demo",
        destination: "/workspace/template",
        permanent: false,
      },
      // Preview pictures of links that were shared before December 2026.
      {
        source: "/:lang(en|de)/opengraph-image-:id",
        destination: "/media/share/:lang.png",
        permanent: true,
      },
      {
        source: "/resources/opengraph-image-:id",
        destination: "/media/share/resources.png",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

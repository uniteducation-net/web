// Entry point of the Worker: security headers around everything the site
// answers. The pages themselves are vinext's (the Next.js app in src/app).

import app from "vinext/server/fetch-handler";
import {
  applySecurityHeaders,
  contentSecurityPolicy,
} from "../lib/security-headers";
import { refreshResources } from "./refresh-resources";

export { SessionRegistry } from "./session-registry";
export { UsageCounter } from "./usage-counter";

const MEDIA_CACHE = "public, max-age=86400, stale-while-revalidate=604800";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    let response: Response;
    if (url.pathname.startsWith("/media/")) {
      response = await env.ASSETS.fetch(request);
      response = new Response(response.body, response);
      if (response.ok) response.headers.set("Cache-Control", MEDIA_CACHE);
    } else {
      // The renderer reads the nonce from the request's own policy header.
      const nonce = btoa(
        String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
      );
      const policy = contentSecurityPolicy(nonce, import.meta.env.DEV);
      const headers = new Headers(request.headers);
      headers.set("Content-Security-Policy", policy);
      response = await app.fetch(new Request(request, { headers }), env, ctx);
      response = new Response(response.body, response);
      response.headers.set("Content-Security-Policy", policy);
    }

    applySecurityHeaders(response.headers, url.host);
    return response;
  },

  async scheduled(_controller, env) {
    await refreshResources(env.RESOURCES);
  },
} satisfies ExportedHandler<Env>;

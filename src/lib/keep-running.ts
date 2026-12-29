// Server-only module — never import from client components.

import { waitUntil } from "cloudflare:workers";

/**
 * For routes that save something: a page that is left meanwhile must not stop
 * the save. Cloudflare may cancel a request when the browser hangs up, except
 * for what waitUntil holds (up to 30 seconds more). The local runtime finishes
 * the work even without this, so no browser test can show that it is needed.
 */
export const keepRunning =
  <R extends Request>(handler: (request: R) => Promise<Response>) =>
  (request: R): Promise<Response> => {
    const answer = handler(request);
    waitUntil(answer.catch(() => {}));
    return answer;
  };

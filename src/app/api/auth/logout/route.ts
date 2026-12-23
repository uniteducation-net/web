// Logout: ends the session on the server and clears the cookie. With
// { "everywhere": true } it ends this person's sessions on every device.
// The GitHub App stays installed; the UI links to GitHub's own settings for
// that (https://github.com/settings/installations).

import { signOut } from "@/lib/session";
import { readJson } from "@/lib/read-json";
import { guardRequest } from "@/lib/request-guard";

export async function POST(request: Request) {
  const refused = await guardRequest(request, { route: "logout", rate: "normal" });
  if (refused) return refused;
  const body = (await readJson(request, 1_000)) as { everywhere?: unknown } | null;
  await signOut({ everywhere: body?.everywhere === true });
  return Response.json({ ok: true });
}

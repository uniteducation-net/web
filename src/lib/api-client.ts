// Calls from the pages to our own writing routes. Browser only.

import { HUMAN_CHECK_HEADER } from "./human-check";

interface ApiError {
  error?: string;
  message?: string;
}

const readError = async (response: Response): Promise<ApiError> =>
  ((await response
    .clone()
    .json()
    .catch(() => null)) as ApiError | null) ?? {};

/** fetch, plus the human check when the server asks for it (once an hour). */
export async function apiFetch(
  path: string,
  init: RequestInit,
): Promise<Response> {
  const response = await fetch(path, init);
  if (response.status !== 403) return response;
  if ((await readError(response)).error !== "human_check_required") {
    return response;
  }
  const { solveHumanCheck } = await import("./turnstile");
  const headers = new Headers(init.headers);
  headers.set(HUMAN_CHECK_HEADER, await solveHumanCheck());
  return fetch(path, { ...init, headers });
}

export const postJson = (path: string, body: unknown): Promise<Response> =>
  apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** For the chats: they show `error.message`, so an error answer becomes the
 *  sentence the server wrote for people. */
export const chatFetch: typeof fetch = async (input, init) => {
  const path = input instanceof Request ? input.url : String(input);
  const response = await apiFetch(path, init ?? {});
  if (response.ok) return response;
  throw new Error(
    (await readError(response)).message ??
      "Something went wrong — please try sending that again.",
  );
};

// Calls from the pages to our own writing routes. Browser only.

import { HUMAN_CHECK_HEADER, WORKSPACE_HEADER } from "./human-check";

interface ApiError {
  error?: string;
  message?: string;
}

const readError = async (response: Response): Promise<ApiError> =>
  ((await response
    .clone()
    .json()
    .catch(() => null)) as ApiError | null) ?? {};

/** The workspace this tab shows. It goes along with every write, so that a
 *  tab still showing another one can't write into it. */
let shownWorkspace: string | null = null;
export const showWorkspace = (repo: { owner: string; name: string }) => {
  shownWorkspace = `${repo.owner}/${repo.name}`;
};

/** fetch, plus the human check when the server asks for it (once an hour). */
export async function apiFetch(
  path: string,
  request: RequestInit,
): Promise<Response> {
  const init = { ...request, headers: new Headers(request.headers) };
  if (shownWorkspace) init.headers.set(WORKSPACE_HEADER, shownWorkspace);
  const response = await fetch(path, init);
  if (response.status !== 403) return response;
  if ((await readError(response)).error !== "human_check_required") {
    return response;
  }
  const { solveHumanCheck } = await import("./turnstile");
  init.headers.set(HUMAN_CHECK_HEADER, await solveHumanCheck());
  return fetch(path, init);
}

export const postJson = (
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<Response> =>
  apiFetch(path, {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** After signing in again: the new session would start with the first workspace
 *  it finds, so it is told which one this tab shows. */
export async function reopenShownWorkspace(): Promise<boolean> {
  if (!shownWorkspace) return true;
  const [owner, name] = shownWorkspace.split("/");
  const response = await postJson("/api/settings", { repo: { owner, name } });
  return response.ok;
}

/** A 401: the session has ended. */
export class LoggedOut extends Error {
  override message =
    "You've been logged out. Save what you typed, then reload this page to log in again.";
}

/** For the chats: they show `error.message`, so an error answer becomes the
 *  sentence the server wrote for people. */
export const chatFetch: typeof fetch = async (input, init) => {
  const path = input instanceof Request ? input.url : String(input);
  const response = await apiFetch(path, init ?? {});
  if (response.ok) return response;
  if (response.status === 401) throw new LoggedOut();
  throw new Error(
    (await readError(response)).message ??
      "Something went wrong — please try sending that again.",
  );
};

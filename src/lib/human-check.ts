/** Carries the Turnstile answer; shared by lib/request-guard.ts (server) and
 *  lib/api-client.ts (browser). */
export const HUMAN_CHECK_HEADER = "X-Turnstile-Token";

/** The workspace ("owner/name") the calling tab shows, sent with its writes. */
export const WORKSPACE_HEADER = "X-Workspace";

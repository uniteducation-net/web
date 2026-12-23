/**
 * What went wrong, for the Worker's logs, without anybody's content: errors
 * from GitHub or an AI provider carry the request with them, so of those only
 * the kind, the status and GitHub's request id are kept.
 */
export function logError(what: string, error: unknown): void {
  console.error(`${what}:`, JSON.stringify(describeError(error)));
}

export function describeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { name: typeof error };
  const { name, message, status, statusCode, response } = error as Error & {
    status?: unknown;
    statusCode?: unknown;
    response?: { headers?: Record<string, unknown> };
  };
  const code = status ?? statusCode;
  return code === undefined
    ? { name, message: message.slice(0, 200) }
    : {
        name,
        status: code,
        requestId: response?.headers?.["x-github-request-id"],
      };
}

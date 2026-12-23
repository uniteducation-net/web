// Stand-in for the runtime module "cloudflare:workers" in unit tests. Tests
// put the bindings they need on `env`.
export const env: Record<string, unknown> = {};
export class DurableObject {
  constructor(
    protected ctx: unknown,
    protected env: unknown,
  ) {}
}
export const waitUntil = (promise: Promise<unknown>): void => void promise;

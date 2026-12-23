// Stand-in for the runtime module "cloudflare:workers" in unit tests. Tests
// put the bindings and Durable Objects they need on `env` and `exports`.
export const env: Record<string, unknown> = {};
export const exports: Record<string, unknown> = {};
export class DurableObject {
  constructor(
    protected ctx: unknown,
    protected env: unknown,
  ) {}
}
export const waitUntil = (promise: Promise<unknown>): void => void promise;

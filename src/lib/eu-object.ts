// Durable Objects that hold something about a person stay in the EU.
// Server-only module — never import from client components.

/** The object of that name, kept in the EU. */
export function euObject<
  Stub,
  Namespace extends {
    jurisdiction(where: "eu"): { getByName(name: string): Stub };
    getByName(name: string): Stub;
  },
>(
  namespace: Namespace & { getByName(name: string): Stub },
  name: string,
): Stub {
  let inEurope: { getByName(name: string): Stub };
  try {
    inEurope = namespace.jurisdiction("eu");
  } catch (err) {
    // Only the runtime on a developer's machine says this. Any other error
    // must surface: never store it somewhere else instead.
    if (
      err instanceof Error &&
      /not implemented in workerd/.test(err.message)
    ) {
      return namespace.getByName(name);
    }
    throw err;
  }
  return inEurope.getByName(name);
}

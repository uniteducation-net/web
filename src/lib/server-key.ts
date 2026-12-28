// Everything signed, encrypted or pseudonymised with SESSION_SECRET.
// Server-only module — never import from client components.

import { SignJWT, jwtVerify, type JWTPayload } from "jose";

export function requireEnv(name: string): string {
  // Pasted values often end in a line break.
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required setting ${name}.`);
  return value;
}

/** SESSION_SECRET: 32 bytes, hex (openssl rand -hex 32). */
export function secretKey(): Uint8Array {
  return new Uint8Array(Buffer.from(requireEnv("SESSION_SECRET"), "hex"));
}

/** What a signed token is for. Checked on reading, so a token made for one
 *  purpose is never accepted for another. */
export type TokenPurpose = "oauth-state" | "auth-next" | "human";

export function signToken(
  purpose: TokenPurpose,
  payload: JWTPayload,
  maxAgeSeconds: number,
): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(purpose)
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .sign(secretKey());
}

/** The payload, or null when the token is missing, forged, expired or made
 *  for something else. */
export async function verifyToken(
  purpose: TokenPurpose,
  raw: string | undefined,
): Promise<JWTPayload | null> {
  if (!raw) return null;
  try {
    const { payload } = await jwtVerify(raw, secretKey(), {
      audience: purpose,
      algorithms: ["HS256"],
    });
    return payload;
  } catch {
    return null;
  }
}

/** A stable stand-in for a login or an address: the stored names say nothing
 *  about the person without the secret. */
export async function pseudonym(value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    secretKey() as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value),
  );
  return Buffer.from(mac).toString("base64url");
}

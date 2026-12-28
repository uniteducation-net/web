import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appPrivateKey } from "./github";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
const pkcs8 = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

describe("appPrivateKey", () => {
  it.each([
    ["the .pem file", pem],
    ["one base64 line", Buffer.from(pem).toString("base64")],
    ["written-out line breaks, in quotes", `"${pem.replaceAll("\n", "\\n")}"`],
    ["line breaks turned into spaces", pem.replaceAll("\n", " ")],
    ["line breaks lost", pem.replaceAll("\n", "")],
    ["Windows line breaks and indents", pem.replaceAll("\n", "\r\n  ")],
  ])("reads %s", (_name, value) => {
    expect(appPrivateKey(value)).toBe(pkcs8);
  });

  it("says what is wrong without showing the value", () => {
    expect(() => appPrivateKey("not a key")).toThrow(
      "GITHUB_APP_PRIVATE_KEY is not a .pem key.",
    );
  });
});

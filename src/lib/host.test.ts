import { afterEach, describe, expect, it, vi } from "vitest";
import { clientAddress, isAllowedHost, signInOrigin } from "./host";

const address = (ip: string) =>
  clientAddress(new Headers({ "cf-connecting-ip": ip }));

describe("clientAddress", () => {
  it("keeps IPv4 as it is", () => {
    expect(address("203.0.113.9")).toBe("203.0.113.9");
    expect(address("::ffff:203.0.113.9")).toBe("::ffff:203.0.113.9");
  });

  it("treats one IPv6 connection as one person, however it is written", () => {
    const home = "2001:db8:0:7::/64";
    expect(address("2001:db8:0:7:1:2:3:4")).toBe(home);
    expect(address("2001:0DB8::7:ffff:ffff:ffff:ffff")).toBe(home);
    expect(address("2001:db8:0:7::")).toBe(home);
    expect(address("2001:db8:0:8::1")).not.toBe(home);
  });
});

describe("sign-in return address", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts only our own hosts", () => {
    vi.stubEnv("ALLOWED_HOSTS", "beta.example.org, second.example.org");
    expect(isAllowedHost("uniteducation.net")).toBe(true);
    expect(isAllowedHost("Beta.example.org")).toBe(true);
    expect(isAllowedHost("localhost:3000")).toBe(true);
    expect(isAllowedHost("beta.example.org.evil.com")).toBe(false);
    expect(isAllowedHost("evil-uniteducation.net")).toBe(false);
  });

  it("is refused on a foreign host", () => {
    vi.stubEnv("ALLOWED_HOSTS", "");
    const at = (url: string) => signInOrigin(new Request(url));
    expect(at("https://uniteducation.net/api/auth/github?next=/x")).toBe(
      "https://uniteducation.net",
    );
    expect(at("https://other.example.org/api/auth/github")).toBeNull();
  });
});

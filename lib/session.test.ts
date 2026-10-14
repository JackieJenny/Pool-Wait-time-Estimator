import { describe, expect, it } from "vitest";
import { checkPin, signSession, verifySession } from "./session";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;

describe("session cookie", () => {
  it("verifies until it expires", () => {
    const cookie = signSession(NOW + 1000, SECRET);
    expect(verifySession(cookie, NOW, SECRET)).toBe(true);
    expect(verifySession(cookie, NOW + 1001, SECRET)).toBe(false);
  });
  it("rejects a tampered, malformed or missing cookie", () => {
    const cookie = signSession(NOW + 1000, SECRET);
    const last = cookie.at(-1) === "0" ? "1" : "0";
    expect(verifySession(cookie.slice(0, -1) + last, NOW, SECRET)).toBe(false);
    expect(verifySession(`${NOW + 99_999}${cookie.slice(cookie.indexOf("."))}`, NOW, SECRET)).toBe(false);
    expect(verifySession("garbage", NOW, SECRET)).toBe(false);
    expect(verifySession(undefined, NOW, SECRET)).toBe(false);
  });
  it("rejects a cookie signed with another secret", () => {
    expect(verifySession(signSession(NOW + 1000, "other"), NOW, SECRET)).toBe(false);
  });
});

describe("checkPin", () => {
  it("matches only the exact PIN, and never an empty one", () => {
    expect(checkPin("1234", "1234")).toBe(true);
    expect(checkPin("12345", "1234")).toBe(false);
    expect(checkPin("1235", "1234")).toBe(false);
    expect(checkPin("", "")).toBe(false);
    expect(checkPin("1234", "")).toBe(false);
  });
});

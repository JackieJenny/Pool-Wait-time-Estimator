// Server-side only. Staff log in with a shared PIN; the session is a cookie
// holding its expiry and an HMAC of it, so it cannot be forged without the secret.

import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "staff_session";
export const SESSION_HOURS = 12;

function hmac(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signSession(expiresMs: number, secret: string): string {
  return `${expiresMs}.${hmac(String(expiresMs), secret)}`;
}

export function verifySession(value: string | undefined, nowMs: number, secret: string): boolean {
  if (!value) return false;
  const [expires, signature, ...rest] = value.split(".");
  if (rest.length > 0 || !expires || !signature || !/^\d+$/.test(expires)) return false;
  return sameText(signature, hmac(expires, secret)) && Number(expires) > nowMs;
}

export function checkPin(pin: string, expected: string): boolean {
  return expected !== "" && sameText(pin, expected);
}

/** The signing secret. Development falls back to a fixed one; production refuses to log in without it. */
export function sessionSecret(): string | null {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  return process.env.NODE_ENV === "production" ? null : "dev-only-secret";
}

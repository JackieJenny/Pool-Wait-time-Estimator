// Server-side only: is this request from a logged-in member of staff?

import { cookies } from "next/headers";
import { SESSION_COOKIE, sessionSecret, verifySession } from "@/lib/session";

export async function isStaff(): Promise<boolean> {
  const secret = sessionSecret();
  if (!secret) return false;
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(cookie, Date.now(), secret);
}

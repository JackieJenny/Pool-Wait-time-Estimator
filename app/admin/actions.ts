"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { runAction, type ActionResult } from "@/lib/adminActions";
import { loadModel } from "@/lib/loadModel";
import { checkPin, SESSION_COOKIE, SESSION_HOURS, sessionSecret, signSession } from "@/lib/session";
import { getStore } from "@/lib/store";
import { aucklandNow } from "@/lib/time";
import { buildDayTimeline } from "@/lib/timeline";
import { fetchForecast } from "@/lib/weather";
import { isStaff } from "./auth";

export interface LoginState {
  error: string | null;
}

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const expected = process.env.STAFF_PIN ?? "";
  const secret = sessionSecret();
  if (!expected || !secret) return { error: "Staff login isn't set up yet (STAFF_PIN and SESSION_SECRET)." };
  if (!checkPin(String(formData.get("pin") ?? ""), expected)) return { error: "That PIN isn't right." };

  const maxAge = SESSION_HOURS * 60 * 60;
  (await cookies()).set(SESSION_COOKIE, signSession(Date.now() + maxAge * 1000, secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge,
    path: "/admin",
  });
  revalidatePath("/admin");
  return { error: null };
}

export async function logout(): Promise<void> {
  (await cookies()).delete({ name: SESSION_COOKIE, path: "/admin" });
  revalidatePath("/admin");
}

export type ActState = ActionResult | null;

export async function act(_previous: ActState, formData: FormData): Promise<ActState> {
  const nowMs = Date.now();
  const forecast = await fetchForecast();
  const today = buildDayTimeline(aucklandNow(new Date(nowMs)).ymd, { model: loadModel(), forecast });
  const result = await runAction(
    { store: getStore(), nowMs, authed: await isStaff(), today, forecast },
    { kind: formData.get("kind"), spaces: formData.get("spaces"), line: formData.get("line") },
  );
  if (result.ok) {
    revalidatePath("/admin");
    revalidatePath("/");
  }
  return result;
}

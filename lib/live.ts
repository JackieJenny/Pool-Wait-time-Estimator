// Server-side only: reads reception's live wait for the public page.

import { INITIAL_STATE, liveOverride, type ReceptionState } from "./reception";
import { getStore, type Store } from "./store";
import type { LiveOverride } from "./waitSources";

export const STATE_KEY = "reception:state";
const TIMEOUT_MS = 1500;

/** Reception's current wait, or null. Never throws: a slow or broken store just means the model is shown. */
export async function readLiveOverride(store: Store, nowMs: number, timeoutMs = TIMEOUT_MS): Promise<LiveOverride | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    const state = await Promise.race([store.getJson<ReceptionState>(STATE_KEY), timeout]);
    return liveOverride(state ?? INITIAL_STATE, nowMs);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getLiveOverride(): Promise<LiveOverride | null> {
  return readLiveOverride(getStore(), Date.now());
}

/** The demo view shows a chosen date or time, so a live reading from today never belongs in it. */
export function liveForRequest(
  live: LiveOverride | null,
  demo: { demoMinutes: number | null; demoYmd: string | null },
): LiveOverride | null {
  return demo.demoMinutes !== null || demo.demoYmd !== null ? null : live;
}

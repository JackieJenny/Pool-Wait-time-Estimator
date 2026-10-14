import type { Metadata } from "next";
import { connection } from "next/server";
import { PinForm } from "@/components/admin/PinForm";
import { ReceptionDashboard } from "@/components/admin/ReceptionDashboard";
import { STATE_KEY } from "@/lib/live";
import { loadModel } from "@/lib/loadModel";
import { INITIAL_STATE, liveOverride, todaysEntries, type ReceptionState } from "@/lib/reception";
import { getStore } from "@/lib/store";
import { aucklandNow } from "@/lib/time";
import { buildDayTimeline, currentStatus } from "@/lib/timeline";
import { fetchForecast } from "@/lib/weather";
import { isStaff } from "./auth";

export const metadata: Metadata = {
  title: "Reception · Albany Pools",
  robots: { index: false, follow: false },
};

const ENTRIES_SHOWN = 8;

/** What the website shows right now, and reception's state behind it. */
async function loadDashboard(nowMs: number) {
  const { ymd, minutes } = aucklandNow(new Date(nowMs));
  const forecast = await fetchForecast();
  const today = buildDayTimeline(ymd, { model: loadModel(), forecast });
  // Start of the hour on the website (the timeline slot, or the clock hour while closed): a confirmation lasts until it ends.
  const open = currentStatus([today], ymd, minutes);
  const slotStart = open.kind === "open" ? open.row.start : minutes - (minutes % 60);
  const slotStartMs = nowMs - (nowMs % 60_000) - (minutes - slotStart) * 60_000;
  try {
    const store = getStore();
    const state = (await store.getJson<ReceptionState>(STATE_KEY)) ?? INITIAL_STATE;
    const entries = todaysEntries(await store.listRecords(), ymd, ENTRIES_SHOWN);
    const live = liveOverride(state, nowMs);
    return { state, live, entries, status: currentStatus([today], ymd, minutes, live), slotStartMs, storeError: false };
  } catch {
    return { state: INITIAL_STATE, live: null, entries: [], status: open, slotStartMs, storeError: true };
  }
}

export default async function AdminPage() {
  await connection();
  if (!(await isStaff())) return <PinForm />;

  const renderedAt = new Date().getTime();
  const { state, live, entries, status, slotStartMs, storeError } = await loadDashboard(renderedAt);
  return (
    <ReceptionDashboard
      status={status}
      live={live}
      state={state}
      nowMs={renderedAt}
      slotStartMs={slotStartMs}
      entries={entries}
      storeError={storeError}
    />
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { PinForm } from "@/components/admin/PinForm";
import { ReceptionDashboard } from "@/components/admin/ReceptionDashboard";
import { STATE_KEY } from "@/lib/live";
import { loadModel } from "@/lib/loadModel";
import { INITIAL_STATE, liveOverride, type ReceptionState } from "@/lib/reception";
import { getStore } from "@/lib/store";
import { aucklandNow } from "@/lib/time";
import { buildDayTimeline, currentStatus } from "@/lib/timeline";
import { fetchForecast } from "@/lib/weather";
import { isStaff } from "./auth";

export const metadata: Metadata = {
  title: "Reception · Albany Pools",
  robots: { index: false, follow: false },
};

/** What the website shows right now, and reception's state behind it. */
async function loadDashboard(nowMs: number) {
  const { ymd, minutes } = aucklandNow(new Date(nowMs));
  const forecast = await fetchForecast();
  const today = buildDayTimeline(ymd, { model: loadModel(), forecast });
  try {
    const state = (await getStore().getJson<ReceptionState>(STATE_KEY)) ?? INITIAL_STATE;
    return { state, status: currentStatus([today], ymd, minutes, liveOverride(state, nowMs)), storeError: false };
  } catch {
    return { state: INITIAL_STATE, status: currentStatus([today], ymd, minutes), storeError: true };
  }
}

export default async function AdminPage() {
  await connection();
  if (!(await isStaff())) return <PinForm />;

  const renderedAt = new Date().getTime();
  const { state, status, storeError } = await loadDashboard(renderedAt);
  return <ReceptionDashboard status={status} state={state} nowMs={renderedAt} storeError={storeError} />;
}

import { connection } from "next/server";
import { WaitBoard } from "@/components/WaitBoard";
import { CALENDAR } from "@/data";
import { loadModel, loadPeopleModel } from "@/lib/loadModel";
import { aucklandNow, parseDemoDate, parseDemoTime } from "@/lib/time";
import { buildDays, daysToBuild } from "@/lib/timeline";
import { getLiveOverride, liveForRequest } from "@/lib/live";
import { fetchForecast } from "@/lib/weather";

export default async function Page({ searchParams }: PageProps<"/">) {
  // Render on every request. A cached page could be days old on a quiet site,
  // showing past dates and a stale forecast. The weather fetch is still cached for an hour.
  await connection();

  // Demo mode: /?at=13:00 shows today as if the visitor arrived at 1pm,
  // and /?date=2026-10-14&at=17:00 does the same for another date.
  const params = await searchParams;
  const demoMinutes = parseDemoTime(params.at);
  const demoYmd = parseDemoDate(params.date);

  const model = loadModel();
  const peopleModel = loadPeopleModel();
  const [forecast, live] = await Promise.all([fetchForecast(), getLiveOverride()]);
  const { ymd } = aucklandNow(new Date());
  // Every day up to the calendar's last date, so switching dates needs no further loading.
  const startYmd = demoYmd ?? ymd;
  const days = buildDays(startYmd, daysToBuild(startYmd, CALENDAR.lookaheadEnd), { model, peopleModel, forecast });

  return (
    <WaitBoard
      days={days}
      live={liveForRequest(live, { demoMinutes, demoYmd })}
      modelActive={model !== null}
      demoMinutes={demoMinutes}
      demoYmd={demoYmd}
      lookaheadEnd={CALENDAR.lookaheadEnd}
    />
  );
}

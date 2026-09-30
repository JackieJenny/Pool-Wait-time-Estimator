import { connection } from "next/server";
import { WaitBoard } from "@/components/WaitBoard";
import { loadModel } from "@/lib/loadModel";
import { aucklandNow, parseDemoTime } from "@/lib/time";
import { buildDays } from "@/lib/timeline";
import { getLiveOverride } from "@/lib/waitSources";
import { fetchForecast } from "@/lib/weather";

// One spare day, so a full week is still there if the visitor keeps the page open past midnight.
const DAYS_TO_BUILD = 8;

export default async function Page({ searchParams }: PageProps<"/">) {
  // Render on every request. A cached page could be days old on a quiet site,
  // showing past dates and a stale forecast. The weather fetch is still cached for an hour.
  await connection();

  // Demo mode: /?at=13:00 shows today as if the visitor arrived at 1pm.
  const demoMinutes = parseDemoTime((await searchParams).at);

  const model = loadModel();
  const [forecast, live] = await Promise.all([fetchForecast(), getLiveOverride()]);
  const { ymd } = aucklandNow(new Date());
  const days = buildDays(ymd, DAYS_TO_BUILD, { model, forecast });

  return <WaitBoard days={days} live={live} modelActive={model !== null} demoMinutes={demoMinutes} />;
}

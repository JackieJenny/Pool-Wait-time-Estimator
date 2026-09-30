import { WaitBoard } from "@/components/WaitBoard";
import { loadModel } from "@/lib/loadModel";
import { aucklandNow } from "@/lib/time";
import { buildDays } from "@/lib/timeline";
import { getLiveOverride } from "@/lib/waitSources";
import { fetchForecast } from "@/lib/weather";

// Rebuilt at most hourly, so the weather forecast stays fresh.
export const revalidate = 3600;

// One spare day, so a full week is still available after midnight on a cached page.
const DAYS_TO_BUILD = 8;

export default async function Page() {
  const model = loadModel();
  const [forecast, live] = await Promise.all([fetchForecast(), getLiveOverride()]);
  const { ymd } = aucklandNow(new Date());
  const days = buildDays(ymd, DAYS_TO_BUILD, { model, forecast });

  return <WaitBoard days={days} live={live} modelActive={model !== null} />;
}

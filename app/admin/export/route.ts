import { loadModel } from "@/lib/loadModel";
import { getStore } from "@/lib/store";
import { buildDayTimeline } from "@/lib/timeline";
import { recordRows, silenceRows, toCsv } from "@/lib/trainingRows";
import { addDays } from "@/lib/time";
import { fetchForecast } from "@/lib/weather";
import { isStaff } from "../auth";

/** Reception's records as training rows for ml/train.py. Staff only. */
export async function GET() {
  if (!(await isStaff())) return new Response("Please log in at /admin first.", { status: 401 });

  let records;
  try {
    records = await getStore().listRecords();
  } catch {
    return new Response("Can't reach the database right now. Try again in a minute.", { status: 503 });
  }
  const model = loadModel();
  const forecast = await fetchForecast();
  const dates = [...new Set(records.map((record) => record.ymd))].sort();
  const timelines = [];
  for (let ymd = dates[0]; ymd && ymd <= dates.at(-1)!; ymd = addDays(ymd, 1)) {
    timelines.push(buildDayTimeline(ymd, { model, forecast }));
  }

  const csv = toCsv([...recordRows(records), ...silenceRows(records, timelines, forecast)]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="reception-records.csv"',
      "Cache-Control": "no-store",
    },
  });
}

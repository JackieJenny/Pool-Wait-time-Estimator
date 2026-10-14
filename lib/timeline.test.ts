import { describe, expect, it } from "vitest";
import { CALENDAR } from "@/data";
import { loadModel, loadPeopleModel } from "./loadModel";
import { arrivalStatus, bestRemaining, bestTimeLabel, buildDays, busiestRow, daysToBuild, queueFor, staffSummary, buildDayTimeline, currentStatus, visibleDays, type BuildContext } from "./timeline";

// No model and no forecast: waits come from the staff table.
const ctx: BuildContext = { model: null, forecast: {} };

describe("buildDayTimeline", () => {
  const tuesday = buildDayTimeline("2026-10-13", ctx); // term-time Tuesday

  it("has a row for every weekday slot", () => {
    expect(tuesday.rows).toHaveLength(16);
    expect(tuesday.rows[0]).toMatchObject({ start: 330, end: 420, label: "5:30am" });
    expect(tuesday.rows.at(-1)).toMatchObject({ start: 1260, end: 1305 });
  });
  it("notes when things start and stop, not every hour they run", () => {
    const notes = (start: number) => tuesday.rows.find((row) => row.start === start)!.notes;
    const lessons = "Programmes pool closed: Learn to Swim";
    expect(notes(480)).toEqual(["Aqua class starts 8:30am"]);
    expect(notes(540)).toEqual(["Aqua class ends 9:15am"]);
    expect(notes(600)).toEqual([]);
    expect(notes(900)).toEqual([lessons]);
    expect(notes(960)).toEqual(["Rock wall opens", lessons]);
    expect(notes(1020)).toEqual([lessons]);
    expect(notes(1080)).toEqual(["Rock wall closes", lessons]);
    expect(notes(1140)).toEqual(["Adults only", "Aqua class starts 7pm", lessons]);
    expect(notes(1200)).toEqual(["Adults only", "Aqua class ends 8pm"]);
    expect(notes(1260)).toEqual(["Adults only"]);
  });
  it("notes the weekend rock wall and morning lessons", () => {
    const saturday = buildDayTimeline("2026-10-17", ctx);
    const notes = (start: number) => saturday.rows.find((row) => row.start === start)!.notes;
    const lessons = "Programmes pool closed: Learn to Swim";
    expect([480, 540, 600, 720].map(notes)).toEqual([[lessons], [lessons], [lessons], [lessons]]);
    expect(notes(660)).toEqual(["Rock wall opens", lessons]);
    expect(notes(780)).toEqual([]);
    expect(notes(960)).toEqual(["Rock wall closes"]);
  });
  it("stops lesson and class notes at an early close", () => {
    const training = buildDayTimeline("2026-10-15", ctx);
    expect(training.rows.at(-1)!.notes).toEqual(["Rock wall closes", "Programmes pool closed: Learn to Swim"]);
    expect(training.rows.flatMap((row) => row.notes).filter((note) => note.includes("7pm"))).toEqual([]);
  });
  it("carries the staff people range for the busy section", () => {
    expect(tuesday.rows.find((row) => row.start === 960)!.people).toEqual({ low: 50, high: 85 });
  });
  it("lists the day's classes", () => {
    expect(tuesday.classes).toEqual([
      { name: "AquaENERGY (Deep)", start: 510, end: 555 },
      { name: "AquaENERGY (Deep)", start: 1140, end: 1200 },
    ]);
  });
  it("drops slots and classes after an early close", () => {
    const training = buildDayTimeline("2026-10-15", ctx);
    expect(training.rows.at(-1)).toMatchObject({ start: 1080, end: 1140 });
    expect(training.classes).toHaveLength(1);
  });
  it("has no classes on a Saturday", () => {
    expect(buildDayTimeline("2026-10-17", ctx).classes).toEqual([]);
  });
  it("flags rows whose wait runs past closing", () => {
    const saturday = buildDayTimeline("2026-10-17", ctx);
    expect(saturday.rows.find((row) => row.start === 1020)).toMatchObject({ inBy: 1065, pastClose: false });
    // Closing at 6:15pm: the 6pm slot's 30 min wait runs past close.
    const lateWait = buildDayTimeline("2026-10-17", { ...ctx, calendar: { ...CALENDAR, lifeguardTraining: ["2026-10-17"], lifeguardClose: "18:15" } });
    expect(lateWait.rows.at(-1)).toMatchObject({ start: 1080, end: 1095, inBy: 1110, pastClose: true });
  });
  it("runs weekday hours with weekend daytime waits in the school holidays", () => {
    const holiday = buildDayTimeline("2026-10-01", ctx); // Thursday in the school holidays
    expect(holiday.rows).toHaveLength(16);
    expect(holiday.rows[0]).toMatchObject({ start: 330, label: "5:30am", wait: { minutes: 0 } });
    expect(holiday.rows.find((row) => row.start === 720)!.wait.minutes).toBe(60);
    expect(holiday.rows.find((row) => row.start === 1080)).toMatchObject({ end: 1140, wait: { minutes: 30 } });
    expect(holiday.rows.find((row) => row.start === 1140)!.notes).toEqual([
      "Adults only", "Aqua class starts 7pm", "Programmes pool closed: Learn to Swim",
    ]);
    expect(holiday.rows.at(-1)).toMatchObject({ start: 1260, end: 1305 });
    expect(holiday.classes).toHaveLength(2);
  });
  it("has no rows on a closed day", () => {
    const closed = buildDayTimeline("2026-12-25", { ...ctx, calendar: { ...CALENDAR, closedDates: { "2026-12-25": "Closed for Christmas Day" } } });
    expect(closed.rows).toEqual([]);
    expect(closed.classes).toEqual([]);
  });
  it("uses the model for every row when one is loaded", () => {
    const model = loadModel();
    const saturday = buildDayTimeline("2026-10-17", { model, forecast: {} });
    for (const row of saturday.rows) {
      expect(row.wait.source).toBe("model");
      expect(row.wait.minutes % 5).toBe(0);
      expect(row.wait.minutes).toBeGreaterThanOrEqual(0);
      expect(row.wait.minutes).toBeLessThanOrEqual(180);
    }
    // The model should broadly agree with staff: midday Saturday is a long wait, 8am is not.
    expect(saturday.rows.find((row) => row.start === 720)!.band).toBe("long");
    expect(saturday.rows.find((row) => row.start === 480)!.wait.minutes).toBeLessThanOrEqual(10);
  });
  it("predicts a longer wait on a hot wet Saturday than a mild dry one", () => {
    const model = loadModel();
    const hot: BuildContext = { model, forecast: { "2026-10-17T12": { tempC: 29, rainMm: 2 } } };
    const mild: BuildContext = { model, forecast: { "2026-10-17T12": { tempC: 16, rainMm: 0 } } };
    const waitAtNoon = (context: BuildContext) =>
      buildDayTimeline("2026-10-17", context).rows.find((row) => row.start === 720)!.wait.minutes;
    expect(waitAtNoon(hot)).toBeGreaterThan(waitAtNoon(mild));
  });
});

describe("currentStatus", () => {
  const days = buildDays("2026-10-16", 8, ctx); // Friday to the next Friday

  it("builds the requested number of days", () => {
    expect(days.map((day) => day.day.ymd)).toEqual([
      "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23",
    ]);
  });
  it("gives the wait and entry time when open", () => {
    expect(currentStatus(days, "2026-10-17", 690)).toMatchObject({ kind: "open", inBy: 735, pastClose: false });
  });
  it("warns when the wait runs past closing", () => {
    expect(currentStatus(days, "2026-10-17", 1110)).toMatchObject({ kind: "open", inBy: 1140, pastClose: true });
  });
  it("says when the pool opens if it is before opening", () => {
    expect(currentStatus(days, "2026-10-17", 420)).toEqual({ kind: "closed", message: "Closed. Opens 8am." });
  });
  it("points to tomorrow after closing", () => {
    expect(currentStatus(days, "2026-10-17", 1140)).toEqual({ kind: "closed", message: "Closed. Opens 8am tomorrow." });
    expect(currentStatus(days, "2026-10-16", 1320)).toEqual({ kind: "closed", message: "Closed. Opens 8am tomorrow." });
    expect(currentStatus(days, "2026-10-18", 1200)).toEqual({ kind: "closed", message: "Closed. Opens 5:30am tomorrow." });
  });
  it("uses a live staff override for the current wait", () => {
    const live = { minutes: 20, underFifteen: false, updatedMs: 1000, untilMs: 2000 };
    expect(currentStatus(days, "2026-10-17", 690, live)).toMatchObject({
      kind: "open", wait: { minutes: 20, source: "live", updatedMs: 1000 }, inBy: 710,
    });
  });
  it("shows the closure message on a closed day", () => {
    const calendar = { ...CALENDAR, closedDates: { "2026-10-17": "Closed for maintenance" } };
    const withClosure = buildDays("2026-10-16", 8, { ...ctx, calendar });
    expect(currentStatus(withClosure, "2026-10-17", 690)).toEqual({ kind: "closed", message: "Closed for maintenance" });
    // Friday night skips the closed Saturday.
    expect(currentStatus(withClosure, "2026-10-16", 1320)).toEqual({ kind: "closed", message: "Closed. Opens 8am Sun 18 Oct." });
  });
  it("copes with a date outside the built days", () => {
    expect(currentStatus(days, "2026-11-30", 690)).toEqual({ kind: "closed", message: "Closed." });
  });
});

describe("visibleDays", () => {
  const days = buildDays("2026-10-16", 8, ctx);

  it("starts from today even when the page was built yesterday", () => {
    const visible = visibleDays(days, "2026-10-17");
    expect(visible[0].day.ymd).toBe("2026-10-17");
    expect(visible).toHaveLength(7);
  });
  it("shows seven days when the page is fresh", () => {
    expect(visibleDays(days, "2026-10-16")).toHaveLength(7);
  });
});

describe("bestRemaining", () => {
  const saturday = buildDays("2026-10-16", 8, ctx)[1];

  it("picks the shortest wait still to come", () => {
    expect(bestRemaining(saturday, 720)!.start).toBe(1080); // 6pm, 30 min
  });
  it("prefers the earliest slot on a tie", () => {
    expect(bestRemaining(saturday, 420)!.start).toBe(480); // 8am, no wait
  });
  it("returns nothing when no remaining slot gets in before close", () => {
    expect(bestRemaining(saturday, 1115)).toBeNull();
  });
});

describe("bestTimeLabel", () => {
  it("says now when the best slot is the one already under way", () => {
    const tuesday = buildDayTimeline("2026-10-13", ctx);
    const best = bestRemaining(tuesday, 580)!; // 9:40am, every remaining slot has no wait
    expect(best.start).toBe(540);
    expect(bestTimeLabel(best, 580)).toBe("now");
  });
  it("gives the slot time when the best slot is still to come", () => {
    const saturday = buildDayTimeline("2026-10-17", ctx);
    expect(bestTimeLabel(bestRemaining(saturday, 720)!, 720)).toBe("6pm");
  });
});

describe("long-wait reasons", () => {
  const reasons = (ymd: string, context: BuildContext = ctx) => buildDayTimeline(ymd, context).reasons;

  it("gives no reasons on a term-time weekday, which has no long waits", () => {
    expect(reasons("2026-10-13")).toEqual([]);
    expect(reasons("2026-10-13", { ...ctx, forecast: { "2026-10-13T13": { tempC: 30, rainMm: 3 } } })).toEqual([]);
  });
  it("names the weekend", () => {
    expect(reasons("2026-10-17")).toEqual(["weekend"]);
  });
  it("names the school holidays on a weekday", () => {
    expect(reasons("2026-10-01")).toEqual(["school-holiday"]);
  });
  it("names both the weekend and the school holidays when both apply", () => {
    expect(reasons("2026-10-03")).toEqual(["weekend", "school-holiday"]);
  });
  it("names a public holiday", () => {
    expect(reasons("2026-10-26")).toEqual(["public-holiday"]);
  });
  it("names a teacher-only day", () => {
    const calendar = { ...CALENDAR, teacherOnlyDays: ["2026-10-14"] };
    expect(reasons("2026-10-14", { ...ctx, calendar })).toEqual(["teacher-only"]);
  });
  it("adds hot weather when the forecast is 25 degrees or more while open", () => {
    expect(reasons("2026-10-17", { ...ctx, forecast: { "2026-10-17T13": { tempC: 28, rainMm: 0 } } })).toEqual(["weekend", "hot"]);
    expect(reasons("2026-10-17", { ...ctx, forecast: { "2026-10-17T13": { tempC: 24.9, rainMm: 0 } } })).toEqual(["weekend"]);
  });
  it("adds rain when the forecast is wet while open", () => {
    expect(reasons("2026-10-17", { ...ctx, forecast: { "2026-10-17T11": { tempC: 16, rainMm: 1.5 } } })).toEqual(["weekend", "rain"]);
    expect(reasons("2026-10-17", { ...ctx, forecast: { "2026-10-17T11": { tempC: 16, rainMm: 0.2 } } })).toEqual(["weekend"]);
  });
  it("ignores forecast weather outside opening hours", () => {
    expect(reasons("2026-10-17", { ...ctx, forecast: { "2026-10-17T22": { tempC: 30, rainMm: 5 } } })).toEqual(["weekend"]);
  });
  it("never blames the weather without a real forecast", () => {
    // A January Saturday: typical weather is warm, but there is no forecast that far ahead.
    expect(reasons("2027-01-09")).toEqual(["weekend", "school-holiday"]);
  });
  it("gives no reasons on a closed day", () => {
    const calendar = { ...CALENDAR, closedDates: { "2026-10-17": "Closed for maintenance" } };
    expect(reasons("2026-10-17", { ...ctx, calendar })).toEqual([]);
  });
});

describe("arrivalStatus", () => {
  const saturday = buildDayTimeline("2026-10-17", ctx);

  it("gives the wait and entry time for a chosen slot", () => {
    expect(arrivalStatus(saturday, 900)).toMatchObject({
      kind: "open", row: { start: 900 }, wait: { minutes: 60, source: "table" }, inBy: 960, pastClose: false,
    });
  });
  it("flags a chosen slot whose wait runs past closing", () => {
    const earlyClose = buildDayTimeline("2026-10-17", {
      ...ctx, calendar: { ...CALENDAR, lifeguardTraining: ["2026-10-17"], lifeguardClose: "18:15" },
    });
    expect(arrivalStatus(earlyClose, 1080)).toMatchObject({ kind: "open", inBy: 1110, pastClose: true });
  });
  it("returns nothing for a time that is not a slot that day", () => {
    expect(arrivalStatus(saturday, 330)).toBeNull();
    expect(arrivalStatus(saturday, 905)).toBeNull();
  });
});

describe("daysToBuild", () => {
  it("covers every day up to the look-ahead end, plus one spare", () => {
    expect(daysToBuild("2026-10-15", "2026-12-31")).toBe(79);
  });
  it("still builds at least eight days near or past the end", () => {
    expect(daysToBuild("2026-12-30", "2026-12-31")).toBe(8);
    expect(daysToBuild("2027-03-01", "2026-12-31")).toBe(8);
  });
});

describe("forecastWeather", () => {
  it("is true when the forecast covers the day", () => {
    const forecast = { "2026-10-17T12": { tempC: 18, rainMm: 0 } };
    expect(buildDayTimeline("2026-10-17", { ...ctx, forecast }).forecastWeather).toBe(true);
  });
  it("is false when the day is beyond the forecast", () => {
    const forecast = { "2026-10-16T12": { tempC: 18, rainMm: 0 } };
    expect(buildDayTimeline("2026-11-20", { ...ctx, forecast }).forecastWeather).toBe(false);
  });
});

describe("people per slot", () => {
  it("gives each row its slot capacity", () => {
    const holiday = buildDayTimeline("2026-10-01", ctx);
    expect(holiday.rows.find((row) => row.start === 420)!.capacity).toBe(120);
    expect(holiday.rows.find((row) => row.start === 960)!.capacity).toBe(150);
  });
  it("never puts more people in the pool than its capacity", () => {
    const weekday = buildDayTimeline("2026-10-14", ctx);
    // Demand up to exactly capacity does not call capacity; only going above it does.
    expect(weekday.rows.find((row) => row.start === 600)).toMatchObject({
      demand: { low: 40, high: 80 }, people: { low: 40, high: 80 }, capacity: 80, atCapacity: false,
    });
    expect(weekday.rows.find((row) => row.start === 960)).toMatchObject({ people: { low: 50, high: 85 }, atCapacity: false });
    const saturday = buildDayTimeline("2026-10-17", ctx);
    expect(saturday.rows.find((row) => row.start === 900)).toMatchObject({
      demand: { low: 120, high: 140 }, people: { low: 120, high: 120 }, capacity: 120, atCapacity: true,
    });
    for (const row of [...weekday.rows, ...saturday.rows]) expect(row.people.high).toBeLessThanOrEqual(row.capacity);
  });
  it("never predicts more people than capacity", () => {
    const saturday = buildDayTimeline("2026-10-17", { ...ctx, peopleModel: loadPeopleModel() });
    for (const row of saturday.rows) expect(row.predictedPeople!).toBeLessThanOrEqual(row.capacity);
  });
  it("has no predicted count without the people model", () => {
    expect(buildDayTimeline("2026-10-17", ctx).rows.every((row) => row.predictedPeople === null)).toBe(true);
  });
  it("predicts a whole number of people with the people model", () => {
    const saturday = buildDayTimeline("2026-10-17", { ...ctx, peopleModel: loadPeopleModel() });
    for (const row of saturday.rows) {
      expect(Number.isInteger(row.predictedPeople)).toBe(true);
      expect(row.predictedPeople).toBeGreaterThanOrEqual(0);
    }
    // Broadly in line with staff: late morning on a Saturday is far busier than 8am.
    const at = (start: number) => saturday.rows.find((row) => row.start === start)!.predictedPeople!;
    expect(at(660)).toBeGreaterThan(at(480) + 30); // 11am, before the Programmes pool opens
    expect(at(660)).toBeGreaterThan(120);
  });
});

describe("staffSummary", () => {
  it("summarises a busy Saturday", () => {
    const summary = staffSummary(buildDayTimeline("2026-10-17", ctx))!;
    expect(summary.peak).toEqual({ low: 140, high: 150, starts: [660] });
    expect(summary.atCapacity).toEqual([660, 720, 900, 960]);
    expect(summary.quietest).toEqual({ start: 1080, low: 40, high: 100 });
    expect(summary.predictedPeak).toBeNull();
  });
  it("includes the predicted peak when the people model is loaded", () => {
    const summary = staffSummary(buildDayTimeline("2026-10-17", { ...ctx, peopleModel: loadPeopleModel() }))!;
    expect(summary.predictedPeak!.people).toBeGreaterThan(120);
    expect([600, 660]).toContain(summary.predictedPeak!.start);
  });
  it("calls capacity at no point on a term-time weekday", () => {
    expect(staffSummary(buildDayTimeline("2026-10-14", ctx))!.atCapacity).toEqual([]);
  });
  it("is null on a closed day", () => {
    const calendar = { ...CALENDAR, closedDates: { "2026-10-17": "Closed" } };
    expect(staffSummary(buildDayTimeline("2026-10-17", { ...ctx, calendar }))).toBeNull();
  });
});

describe("queueFor", () => {
  const rowsOn = (ymd: string) => buildDayTimeline(ymd, ctx).rows;
  const at = (ymd: string, start: number) => rowsOn(ymd).find((row) => row.start === start)!;
  it("is the staff demand above capacity", () => {
    // Saturday 12pm: demand 140-160, capacity 120.
    expect(queueFor(at("2026-10-17", 720))).toEqual({ low: 20, high: 40 });
  });
  it("never goes below zero", () => {
    // Saturday 11am: demand 140-160, capacity 150.
    expect(queueFor(at("2026-10-17", 660))).toEqual({ low: 0, high: 10 });
    expect(queueFor(at("2026-10-17", 480))).toEqual({ low: 0, high: 0 });
  });
});

describe("busiestRow", () => {
  it("is the slot with the longest wait, earliest on a tie", () => {
    const saturday = buildDayTimeline("2026-10-17", ctx);
    const row = busiestRow(saturday)!;
    expect(row.wait.minutes).toBe(Math.max(...saturday.rows.map((r) => r.wait.minutes)));
    expect(row.start).toBe(saturday.rows.find((r) => r.wait.minutes === row.wait.minutes)!.start);
  });
  it("is null on a closed day", () => {
    const calendar = { ...CALENDAR, closedDates: { "2026-10-17": "Closed" } };
    expect(busiestRow(buildDayTimeline("2026-10-17", { ...ctx, calendar }))).toBeNull();
  });
});

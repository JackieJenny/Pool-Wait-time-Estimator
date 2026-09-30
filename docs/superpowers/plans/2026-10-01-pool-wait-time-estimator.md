# Pool Wait-time Estimator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployed web app where Albany Pools visitors see the estimated wait for now and for any slot in the next 7 days, with future waits predicted by an ML model trained on synthetic data.

**Architecture:** A Next.js page, server-rendered and revalidated hourly, builds 8 days of timelines from shared JSON config, a weather forecast and a gradient-boosted tree model evaluated in TypeScript. A Python pipeline in `ml/` generates synthetic observations from the same JSON config, trains the model and exports it as JSON. A client component handles the live clock and day selection.

**Tech Stack:** Next.js (App Router), TypeScript, Tailwind CSS, Vitest; Python 3.13, scikit-learn, pandas, pytest; Open-Meteo; GitHub Actions; Vercel.

**Spec:** `docs/superpowers/specs/2026-10-01-pool-wait-time-estimator-design.md`

## Global Constraints

- All times are `Pacific/Auckland`, whatever the device or server is set to. Never use local-time `Date` getters.
- Wait is the main focus. People counts appear only inside the collapsed "How busy is it?" section.
- Wait priority: `live` → `model` → `table`. Every estimate carries its source.
- Display rules: clamp to 0–180, round to nearest 5; raw under 2.5 shows "No wait"; 60 or more shows "1 hr+".
- Wait bands: none 0; short 5–15; medium 20–40; long 45+. Bands always have a text label, never colour alone.
- Capacity: 120 on the weekday pattern, 150 on the weekend pattern.
- Hours: weekday 05:30–21:45; weekend 08:00–18:45; lifeguard-training close 19:00.
- No Python in production. No database, no login.
- The page must say "Estimates only, not a live count" and "Predicted by a demo model trained on synthetic data".
- Phone-first layout; light and dark via `prefers-color-scheme`.
- Use `npm`. Node, Python and `gh` were installed this session: if a shell can't find them, refresh PATH from the machine and user environment, or use `C:\Program Files\nodejs`, `py -3.13`, `C:\Program Files\GitHub CLI\gh.exe`.
- Work on `main`; this is a new repo with one commit. Commit after every task.
- One deviation from the spec's file list: schedule and calendar live in `data/*.json` (read directly by both TypeScript and Python) rather than `.ts` files exported to `ml/schedule.json`.

## Review Focus

1. **Cached page crossing midnight:** the server page can be up to an hour old. The client must pick "today" by the current Auckland date, not by array position. → Task 5 test, Task 6.
2. **Partial or malformed weather payload:** a 200 response missing hours or fields must fall back per slot to seasonal values, not throw. → Task 4 test.
3. **Model returns NaN, negative or a huge value** for out-of-range inputs: NaN falls back to the staff table; others clamp to 0–180. → Task 5 test.
4. **Dates beyond the holiday lists** (2028 onward): day-of-week pattern, no crash. → Task 2 test.
5. **Lifeguard-training date on a weekend-pattern day:** close stays 18:45, not 19:00, and the day is not flagged as early close. → Task 2 test.

---

### Task 1: Scaffold the web app

**Files:**
- Create: Next.js project files at repo root, `vitest.config.ts`, `.claude/launch.json`
- Modify: `package.json` (scripts), `.gitignore`

- [ ] **Step 1: Scaffold.** `create-next-app` rejects the capitalised folder name, so scaffold into a sibling temp folder and move everything (including dotfiles, excluding `.git`) into the repo root:

```bash
npx create-next-app@latest pool-wait-time-estimator --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm --yes
```

- [ ] **Step 2: Add Vitest.** `npm i -D vitest`. `vitest.config.ts` resolves the `@/` alias to the repo root and includes `lib/**/*.test.ts`. Scripts: `"test": "vitest run"`, `"test:watch": "vitest"`.
- [ ] **Step 3: `.gitignore`** adds `ml/.venv/`, `__pycache__/`, `.pytest_cache/`.
- [ ] **Step 4: `.claude/launch.json`** with one configuration `web`: `npm run dev`, port 3000.
- [ ] **Step 5: Verify.** `npm run build` and `npm run lint` exit 0; `npm test` reports no test files (acceptable at this step).
- [ ] **Step 6: Commit** `chore: scaffold Next.js app with Tailwind and Vitest`.

---

### Task 2: Config data, Auckland time, day type

**Files:**
- Create: `data/schedule.json`, `data/calendar.json`, `data/climate.json`, `data/classes.ts`, `data/index.ts`, `lib/time.ts`, `lib/dayType.ts`
- Test: `lib/time.test.ts`, `lib/dayType.test.ts`

**Interfaces — Produces:**

```ts
// data/index.ts
export type Pattern = 'weekday' | 'weekend';
export interface Slot { start: string; low: number; high: number; wait: number; plus?: boolean; rock?: boolean; adults?: boolean }
export interface PatternSchedule { open: string; close: string; capacity: number; slots: Slot[] }
export const SCHEDULE: Record<Pattern, PatternSchedule>;
export interface Calendar {
  schoolHolidays: [string, string][];   // inclusive YYYY-MM-DD ranges
  publicHolidays: string[]; teacherOnlyDays: string[];
  lifeguardTraining: string[]; lifeguardClose: string;   // "19:00"
  closedDates: Record<string, string>;                   // date -> message
}
export const CALENDAR: Calendar;
export const CLIMATE: { monthlyMeanTempC: number[]; monthlyRainDayProb: number[] }; // index 0 = January
// data/classes.ts
export interface PoolClass { name: string; where: string; days: number[]; start: string; end: string } // days: 0=Mon..6=Sun
export const CLASSES: PoolClass[]; export const NO_CLASS_DATES: string[];

// lib/time.ts
export function aucklandNow(date: Date): { ymd: string; minutes: number };  // minutes since midnight
export function dowOf(ymd: string): number;               // 0=Mon..6=Sun
export function addDays(ymd: string, n: number): string;
export function toMinutes(hhmm: string): number;
export function formatTime(minutes: number): string;      // 690 -> "11:30am", 480 -> "8am"
export function formatDayLabel(ymd: string, todayYmd: string): string; // "Today", "Tomorrow", "Sat 3 Oct"

// lib/dayType.ts
export interface DayInfo {
  ymd: string; pattern: Pattern; closed: boolean; closedMessage?: string;
  open: number; close: number;            // minutes
  earlyClose: boolean; capacity: number;
  holidayReason?: 'school-holiday' | 'public-holiday' | 'teacher-only';
}
export function getDayInfo(ymd: string, calendar?: Calendar): DayInfo;  // defaults to CALENDAR
```

- [ ] **Step 1: Write `data/schedule.json`** from `docs/source/Weekdays.txt`:

| Pattern | open–close | cap | Slots: start low–high [wait, flags] |
|---|---|---|---|
| weekday | 05:30–21:45 | 120 | 05:30 0–30; 07:00 30–40; 08:00 40–80; 09:00 40–80; 10:00 40–120; 11:00 40–100; 12:00 40–80; 13:00 40–60; 14:00 40–60; 15:00 40–80; 16:00 80–120 [5, rock]; 17:00 80–120 [5, rock]; 18:00 80–120 [5]; 19:00, 20:00, 21:00 0–40 [adults] |
| weekend | 08:00–18:45 | 150 | 08:00 80–100; 09:00 100–140 [10]; 10:00 120–140 [15]; 11:00 140–160 [45, rock]; 12:00 140–160 [60, plus, rock]; 13:00 100–120 [45, plus, rock]; 14:00 100–120 [45, plus, rock]; 15:00 120–140 [60, rock]; 16:00 120–140 [60]; 17:00 100–120 [45]; 18:00 40–100 [30] |

Every slot has an explicit `wait` (0 where the notes give none).

- [ ] **Step 2: Write `data/calendar.json`.** Verify each list online before committing (Ministry of Education term dates; employment.govt.nz public holidays) and correct any date below that differs.
  - `schoolHolidays`: 2026-04-03→04-19, 2026-07-04→07-19, 2026-09-26→10-11, 2026-12-19→2027-02-01 (approximate), then the three 2027 term breaks and the 2027–28 summer break up to 2027-12-31.
  - `publicHolidays` (observed dates): 2026-10-26, 2026-12-25, 2026-12-28, 2027-01-01, 2027-01-04, 2027-02-01, 2027-02-08, 2027-03-26, 2027-03-29, 2027-04-26, 2027-06-07, 2027-06-25, 2027-10-25, 2027-12-27, 2027-12-28.
  - `lifeguardTraining`: 2026-10-15, 2026-11-12, 2026-12-10. `lifeguardClose`: "19:00".
  - `teacherOnlyDays`: `[]`. `closedDates`: `{}`.
- [ ] **Step 3: Write `data/climate.json`.** `monthlyMeanTempC`: `[20, 20.5, 19, 16.5, 14, 12, 11, 11.5, 13, 14.5, 16.5, 18.5]`. `monthlyRainDayProb`: `[0.27, 0.25, 0.30, 0.35, 0.42, 0.48, 0.50, 0.48, 0.43, 0.40, 0.35, 0.32]`.
- [ ] **Step 4: Write `data/classes.ts`.** "AquaENERGY (Deep)", "Leisure Pool deep end": 08:30–09:15 days 0–4; 19:00–20:00 days 1 and 3. `NO_CLASS_DATES = []`.
- [ ] **Step 5: Write failing tests.**

```ts
// lib/time.test.ts
expect(aucklandNow(new Date('2026-10-01T00:00:00Z'))).toEqual({ ymd: '2026-10-01', minutes: 780 }); // NZDT
expect(aucklandNow(new Date('2026-09-26T13:30:00Z'))).toEqual({ ymd: '2026-09-27', minutes: 90 });  // before DST start
expect(aucklandNow(new Date('2026-09-26T14:30:00Z'))).toEqual({ ymd: '2026-09-27', minutes: 210 }); // after 2am -> 3am
expect(dowOf('2026-10-01')).toBe(3);                        // Thursday
expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
expect(formatTime(690)).toBe('11:30am'); expect(formatTime(480)).toBe('8am'); expect(formatTime(1305)).toBe('9:45pm');

// lib/dayType.test.ts
expect(getDayInfo('2026-10-14')).toMatchObject({ pattern: 'weekday', open: 330, close: 1305, capacity: 120, earlyClose: false, closed: false });
expect(getDayInfo('2026-10-17')).toMatchObject({ pattern: 'weekend', open: 480, close: 1125, capacity: 150 });
expect(getDayInfo('2026-10-01')).toMatchObject({ pattern: 'weekend', holidayReason: 'school-holiday' });
expect(getDayInfo('2026-10-26')).toMatchObject({ pattern: 'weekend', holidayReason: 'public-holiday' });
expect(getDayInfo('2026-10-15')).toMatchObject({ pattern: 'weekday', earlyClose: true, close: 1140 });
expect(getDayInfo('2029-03-07')).toMatchObject({ pattern: 'weekday', closed: false });          // beyond lists
// injected calendars
expect(getDayInfo('2026-10-01', { ...CALENDAR, lifeguardTraining: ['2026-10-01'] }))
  .toMatchObject({ pattern: 'weekend', close: 1125, earlyClose: false });                        // training on a holiday
expect(getDayInfo('2026-12-25', { ...CALENDAR, closedDates: { '2026-12-25': 'Closed for Christmas Day' } }))
  .toMatchObject({ closed: true, closedMessage: 'Closed for Christmas Day' });
```

- [ ] **Step 6: Run** `npm test` → FAIL (modules missing).
- [ ] **Step 7: Implement `lib/time.ts` and `lib/dayType.ts`.** Auckland parts come from `Intl.DateTimeFormat` with `timeZone: 'Pacific/Auckland'`; date arithmetic on `ymd` strings uses UTC. Early close applies only when `lifeguardClose` is earlier than the pattern's close. Public holiday takes precedence over school holiday for `holidayReason`.
- [ ] **Step 8: Run** `npm test` → PASS.
- [ ] **Step 9: Commit** `feat: schedule and calendar config, Auckland time, day type`.

---

### Task 3: ML pipeline (Python)

**Files:**
- Create: `ml/requirements.txt`, `ml/common.py`, `ml/generate_data.py`, `ml/train.py`, `ml/tests/test_pipeline.py`
- Generated and committed: `ml/data/synthetic_observations.csv`, `ml/model/model.json`, `ml/model/parity_samples.json`

**Interfaces — Consumes:** `data/schedule.json`, `data/calendar.json`, `data/climate.json`.

**Interfaces — Produces:**

- Feature order (fixed, shared with TypeScript): `["dow", "hour", "weekend_pattern", "early_close", "temp_c", "rain_mm"]`. `dow` 0=Mon..6=Sun; `hour` is the slot start as a decimal (05:30 → 5.5); flags are 0/1.
- `ml/model/model.json`:

```json
{ "version": 1, "features": ["dow","hour","weekend_pattern","early_close","temp_c","rain_mm"],
  "baseScore": 0.0, "learningRate": 0.08, "trainedOn": "synthetic",
  "metrics": { "maeModel": 0.0, "maeStaffTable": 0.0, "holdoutRows": 0 },
  "trees": [ { "feature": [0], "threshold": [0.0], "left": [1], "right": [2], "value": [0.0] } ] }
```

  Arrays are per node; leaves have `left == -1`. Prediction = `baseScore + learningRate * Σ leafValue`; at each node go left when `x[feature] <= threshold`.
- `ml/model/parity_samples.json`: 50 objects `{ "features": number[6], "prediction": number }`.
- `ml/common.py`: `load_config() -> dict`, `day_info(date, config) -> dict` (same rules as `lib/dayType.ts`), `FEATURES`.

- [ ] **Step 1: Environment.** `py -3.13 -m venv ml/.venv`; install `scikit-learn pandas numpy pytest`; write `ml/requirements.txt` with the installed versions pinned.
- [ ] **Step 2: Write failing tests** in `ml/tests/test_pipeline.py`:

```python
def test_day_info_matches_web_rules():        # 2026-10-14 weekday; 2026-10-01 weekend; 2026-10-15 early close 19:00
def test_generator_rows_are_valid():
    df = generate(start="2026-10-01", end="2026-10-31", seed=42)
    assert list(df.columns) == ["date","dow","hour","weekend_pattern","early_close","temp_c","rain_mm","people","staff_wait","wait_min"]
    assert (df.wait_min >= 0).all() and (df.people >= 0).all()
    assert df[df.date == "2026-10-15"].hour.max() == 18.0       # slots after 7pm dropped
    assert df[df.date == "2026-10-17"].hour.min() == 8.0        # weekend opens at 8
def test_generator_is_reproducible():         # same seed -> identical frame
def test_weather_raises_weekend_waits():      # on full data: mean wait where weekend_pattern==1 and temp_c>=25 exceeds mean where temp_c<20, same hours
def test_train_writes_valid_model(tmp_path):  # small sample, n_estimators=10: model.json has keys above, len(trees)==10, parity file has 50 rows
def test_exported_trees_reproduce_sklearn():  # a pure-Python walk of model.json matches model.predict within 1e-6 on 50 rows
```

- [ ] **Step 3: Run** `ml/.venv/Scripts/python -m pytest ml/tests -v` → FAIL.
- [ ] **Step 4: Implement `generate(start, end, seed) -> DataFrame`** and a CLI writing `ml/data/synthetic_observations.csv` for 2026-01-01 → 2027-12-31, seed 42. One row per slot per open day. The simulation, which the tests do not pin:

```
daily_temp  = monthlyMeanTempC[month] + Normal(0, 2.5)
rainy_day   = Bernoulli(monthlyRainDayProb[month])
temp_c      = round(daily_temp + 4 * cos((hour - 15) / 24 * 2π), 1)
rain_mm     = round(Exponential(1.0), 1) if rainy_day and Bernoulli(0.5) else 0.0
heat        = min(max(temp_c - 22, 0), 8)
wet         = 1 if rain_mm > 0.2 else 0
m           = 1 + 0.06*heat + 0.25*wet      # weekend pattern
m           = 1 + 0.01*heat + 0.05*wet      # weekday pattern
day_factor  = LogNormal(0, 0.2)             # one draw per day
base        = staff_wait * (1.15 if slot.plus else 1)
wait_min    = max(0, (base * m + (m - 1) * 10) * day_factor + Normal(0, 3 + 0.1 * base))
people      = clip(Uniform(low, high) * (1 + 0.5 * (m - 1)), 0, capacity * 1.1)
```

- [ ] **Step 5: Implement `train(csv_path, out_dir, n_estimators=150)`.** `GradientBoostingRegressor(n_estimators=150, max_depth=3, learning_rate=0.08, random_state=42)`. Hold out rows dated 2027-10-01 onward; print and store MAE for the model and for `staff_wait` as baseline. Parity samples are 50 hold-out rows (fixed seed) with the sklearn predictions. `baseScore` is the fitted initial constant.
- [ ] **Step 6: Run** pytest → PASS. Then run both CLIs. Expected: `maeModel` below `maeStaffTable`. If it is not, stop and report rather than tuning silently.
- [ ] **Step 7: Commit** `feat: synthetic data generator and model training pipeline`, including the CSV and model files.

---

### Task 4: Model inference and weather (TypeScript)

**Files:**
- Create: `lib/model.ts`, `lib/weather.ts`
- Test: `lib/model.test.ts`, `lib/weather.test.ts`

**Interfaces — Consumes:** `ml/model/model.json`, `ml/model/parity_samples.json`, `CLIMATE`, `DayInfo`.

**Interfaces — Produces:**

```ts
// lib/model.ts
export interface ModelFile { version: 1; features: string[]; baseScore: number; learningRate: number;
  trees: { feature: number[]; threshold: number[]; left: number[]; right: number[]; value: number[] }[];
  metrics: { maeModel: number; maeStaffTable: number; holdoutRows: number } }
export const FEATURES: readonly string[];                       // same order as Task 3
export function parseModel(json: unknown): ModelFile | null;    // null unless shape and feature order are exactly right
export function predict(model: ModelFile, features: number[]): number;
export function buildFeatures(day: DayInfo, slotStartMinutes: number, w: Weather): number[];
export function loadModel(): ModelFile | null;                  // parseModel on the statically imported JSON

// lib/weather.ts
export interface Weather { tempC: number; rainMm: number }
export type Forecast = Record<string, Weather>;                 // key "YYYY-MM-DDTHH"
export function parseForecast(json: unknown): Forecast;         // skips bad entries, never throws
export async function fetchForecast(): Promise<Forecast>;       // {} on any failure
export function seasonalWeather(ymd: string, minutes: number): Weather;
export function weatherAt(forecast: Forecast, ymd: string, minutes: number): Weather; // forecast hour, else seasonal
```

- [ ] **Step 1: Write failing tests.**

```ts
// lib/model.test.ts
const model = loadModel()!;
for (const s of samples) expect(Math.abs(predict(model, s.features) - s.prediction)).toBeLessThan(0.01);
expect(parseModel({})).toBeNull();
expect(parseModel({ ...raw, features: [...raw.features].reverse() })).toBeNull();
expect(parseModel({ ...raw, trees: [{ feature: [0] }] })).toBeNull();
expect(buildFeatures(getDayInfo('2026-10-15'), 330, { tempC: 14, rainMm: 0 })).toEqual([3, 5.5, 0, 1, 14, 0]);
expect(buildFeatures(getDayInfo('2026-10-17'), 660, { tempC: 25, rainMm: 1.2 })).toEqual([5, 11, 1, 0, 25, 1.2]);

// lib/weather.test.ts
const ok = { hourly: { time: ['2026-10-01T11:00', '2026-10-01T12:00'], temperature_2m: [17.2, 18], precipitation: [0, 0.4] } };
expect(parseForecast(ok)['2026-10-01T11']).toEqual({ tempC: 17.2, rainMm: 0 });
expect(parseForecast({ hourly: { time: ['2026-10-01T11:00'], temperature_2m: [null], precipitation: [] } })).toEqual({});
expect(parseForecast(null)).toEqual({}); expect(parseForecast({ hourly: 'x' })).toEqual({});
expect(weatherAt(parseForecast(ok), '2026-10-01', 690)).toEqual({ tempC: 17.2, rainMm: 0 });
expect(weatherAt({}, '2026-01-10', 900)).toEqual({ tempC: 24, rainMm: 0 });   // Jan mean 20 + 4 at 3pm
// fetchForecast with global fetch stubbed to reject, and to return status 500 -> resolves {}
```

- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement.** `seasonalWeather` uses the same diurnal formula as Task 3 with no noise and `rainMm: 0`. `fetchForecast` calls `https://api.open-meteo.com/v1/forecast?latitude=-36.727&longitude=174.700&hourly=temperature_2m,precipitation&timezone=Pacific%2FAuckland&forecast_days=8` with `next: { revalidate: 3600 }` and a 4-second `AbortSignal.timeout`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: in-app model inference and weather forecast with fallback`.

---

### Task 5: Wait resolution and timeline

**Files:**
- Create: `lib/waitSources.ts`, `lib/timeline.ts`
- Test: `lib/waitSources.test.ts`, `lib/timeline.test.ts`

**Interfaces — Consumes:** Tasks 2 and 4.

**Interfaces — Produces:**

```ts
// lib/waitSources.ts
export type WaitSource = 'live' | 'model' | 'table';
export type WaitBand = 'none' | 'short' | 'medium' | 'long';
export interface WaitEstimate { minutes: number; source: WaitSource; plus: boolean }   // minutes already rounded
export interface LiveOverride { minutes: number; untilIso: string }
export async function getLiveOverride(): Promise<LiveOverride | null>;   // returns null until the admin exists
export function roundWait(raw: number): number;
export function resolveWait(a: { slot: Slot; modelMinutes: number | null; live: LiveOverride | null }): WaitEstimate;
export function formatWait(e: WaitEstimate): string;
export function waitBand(minutes: number): WaitBand;

// lib/timeline.ts
export type Tag = 'adults' | 'rock' | 'class';
export interface TimelineRow { start: number; end: number; label: string; wait: WaitEstimate; band: WaitBand;
  tags: Tag[]; people: { low: number; high: number }; inBy: number; pastClose: boolean }
export interface DayTimeline { day: DayInfo; rows: TimelineRow[]; classes: { name: string; start: number; end: number }[] }
export interface BuildContext { model: ModelFile | null; forecast: Forecast }
export function buildDayTimeline(ymd: string, ctx: BuildContext): DayTimeline;
export function buildDays(startYmd: string, count: number, ctx: BuildContext): DayTimeline[];
export type NowStatus =
  | { kind: 'open'; row: TimelineRow; wait: WaitEstimate; inBy: number; pastClose: boolean }
  | { kind: 'closed'; message: string };
export function currentStatus(days: DayTimeline[], todayYmd: string, nowMinutes: number, live?: LiveOverride | null): NowStatus;
export function visibleDays(days: DayTimeline[], todayYmd: string): DayTimeline[];   // today first, up to 7
export function bestRemaining(day: DayTimeline, nowMinutes: number): TimelineRow | null;
```

- [ ] **Step 1: Write failing tests.**

```ts
// lib/waitSources.test.ts
expect([2.4, 2.6, 47.4, 47.6, -3, 200].map(roundWait)).toEqual([0, 5, 45, 50, 0, 180]);
const slot = { start: '13:00', low: 100, high: 120, wait: 45, plus: true };
expect(resolveWait({ slot, modelMinutes: null, live: null })).toEqual({ minutes: 45, source: 'table', plus: true });
expect(resolveWait({ slot, modelMinutes: 52.1, live: null })).toEqual({ minutes: 50, source: 'model', plus: false });
expect(resolveWait({ slot, modelMinutes: NaN, live: null }).source).toBe('table');
expect(resolveWait({ slot, modelMinutes: 52.1, live: { minutes: 20, untilIso: 'x' } })).toEqual({ minutes: 20, source: 'live', plus: false });
expect(formatWait({ minutes: 0, source: 'model', plus: false })).toBe('No wait');
expect(formatWait({ minutes: 5, source: 'model', plus: false })).toBe('~5 min');
expect(formatWait({ minutes: 45, source: 'table', plus: true })).toBe('45+ min');
expect(formatWait({ minutes: 60, source: 'model', plus: false })).toBe('1 hr+');
expect([0, 5, 15, 20, 40, 45].map(waitBand)).toEqual(['none', 'short', 'short', 'medium', 'medium', 'long']);

// lib/timeline.test.ts   (ctx = { model: null, forecast: {} } so waits come from the staff table)
const tue = buildDayTimeline('2026-10-13', ctx);          // term-time Tuesday
expect(tue.rows).toHaveLength(16);
expect(tue.rows.find(r => r.start === 1140)!.tags).toEqual(['adults', 'class']);
expect(tue.rows.find(r => r.start === 480)!.tags).toEqual(['class']);
expect(tue.rows.find(r => r.start === 960)!.tags).toEqual(['rock']);
expect(tue.rows.at(-1)).toMatchObject({ start: 1260, end: 1305 });
const training = buildDayTimeline('2026-10-15', ctx);
expect(training.rows.at(-1)).toMatchObject({ start: 1080, end: 1140 });
expect(training.classes).toHaveLength(1);                 // 7pm class dropped
const days = buildDays('2026-10-16', 8, ctx);             // Fri .. next Fri
expect(days).toHaveLength(8);
expect(currentStatus(days, '2026-10-17', 1110)).toMatchObject({ kind: 'open', inBy: 1140, pastClose: true });   // Sat 6:30pm, 30 min
expect(currentStatus(days, '2026-10-17', 690)).toMatchObject({ kind: 'open', inBy: 735, pastClose: false });    // Sat 11:30am, 45 min
expect(currentStatus(days, '2026-10-17', 420)).toEqual({ kind: 'closed', message: 'Closed. Opens 8am.' });
expect(currentStatus(days, '2026-10-17', 1140)).toEqual({ kind: 'closed', message: 'Closed. Opens 8am tomorrow.' });
expect(currentStatus(days, '2026-10-16', 1320)).toEqual({ kind: 'closed', message: 'Closed. Opens 8am tomorrow.' });
expect(bestRemaining(days[1], 720)!.start).toBe(1080);    // Sat from noon: 6pm (30 min) is shortest
expect(bestRemaining(days[1], 1115)).toBeNull();          // nothing left that gets in before close
expect(visibleDays(days, '2026-10-17')[0].day.ymd).toBe('2026-10-17');   // stale page after midnight
expect(visibleDays(days, '2026-10-17')).toHaveLength(7);
// with the real model: every row.wait.source === 'model', minutes % 5 === 0, 0 <= minutes <= 180
```

- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement.** A row per schedule slot starting before the day's close; the last row ends at close. Model input uses the slot's start and `weatherAt` for that hour. A row is tagged `class` when a class starting that day begins inside it; classes are kept only if they end by close and the date is not in `NO_CLASS_DATES`. `pastClose` means `start + wait >= close` for rows and `now + wait >= close` for the current status. A closed day's message is its `closedMessage`. `bestRemaining` considers the current row and later rows, breaks ties by earliest start, and skips rows that would not get in before close: for the current row that is `now + wait >= close`, for later rows their `pastClose`. `currentStatus` applies `live` only to the open case.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: wait resolution and day timelines`.

---

### Task 6: Visitor page

**Files:**
- Modify: `app/page.tsx`, `app/layout.tsx`, `app/globals.css`
- Create: `components/WaitBoard.tsx` (client), `components/NowCard.tsx`, `components/DayPicker.tsx`, `components/Timeline.tsx`, `components/BusySection.tsx`, `components/PageFooter.tsx`

**Interfaces — Consumes:** `buildDays`, `visibleDays`, `currentStatus`, `bestRemaining`, `formatWait`, `formatTime`, `formatDayLabel`, `aucklandNow`, `loadModel`, `fetchForecast`.

- [ ] **Step 1: `app/page.tsx`** (server, `export const revalidate = 3600`): loads the model, fetches the forecast, builds 8 days from Auckland today, and passes `days` plus `modelActive: boolean` to `<WaitBoard>`. Metadata title "Albany Pools wait times".
- [ ] **Step 2: `WaitBoard`** holds `now` (updated every 60 seconds, first set after mount to avoid hydration mismatch) and the selected day. It derives everything from `visibleDays(days, today)`, so a stale cached page still shows the right day.
- [ ] **Step 3: Components**, top to bottom, with this exact copy:
  - **NowCard:** heading "If you arrive now". Open: the wait in the largest type on the page (`formatWait`, or "No wait expected" when 0), then "In by about {time}" or "Unlikely to get in before close". Closed: the status message. Source line: "Set by staff" / "Predicted" / "Staff estimate".
  - **DayPicker:** 7 buttons labelled by `formatDayLabel`; a dot and accessible text "holiday hours" on days with a `holidayReason`.
  - **Shortest wait:** "Shortest wait today: {time}, {wait}". Shown only for today and only when `bestRemaining` is not null.
  - **Timeline:** one row per slot: time, wait text, band label, tags ("Adults only", "Rock wall open", "Aqua class"). Today hides rows that have ended and marks the current row "Now". `pastClose` rows add "may not get in before close". An early-close day shows "Closes early at 7pm for lifeguard training" above the rows. A closed day shows its message instead of rows.
  - **BusySection:** a `<details>` titled "How busy is it?" with each slot's "{low}–{high} people" and "Capacity {n}". Closed by default.
  - **PageFooter:** "Open {open}–{close}" for the selected day, class times, "Estimates only, not a live count. Waits can be longer on hot or wet days.", and "Predicted by a demo model trained on synthetic data." (or "Based on staff estimates." when `modelActive` is false).
- [ ] **Step 4: Styling.** One column, max width about 28rem, 16px side gutter. Band colours as CSS variables with light and dark values; text contrast at least 4.5:1 in both.
- [ ] **Step 5: Verify in the browser** via the `web` launch config, at mobile and desktop widths, in light and dark:
  - the wait is the largest element and people counts are visible only after opening "How busy is it?";
  - switching days changes the timeline; a Saturday shows the 8am–6pm slots;
  - no horizontal scroll at 375px; no console errors.
- [ ] **Step 6: `npm run build`, `npm run lint`, `npm test`** all exit 0.
- [ ] **Step 7: Commit** `feat: visitor page with now card, timeline and day picker`.

---

### Task 7: README, CI, GitHub, deploy

**Files:**
- Create: `README.md` (replace the scaffold's), `.github/workflows/ci.yml`

- [ ] **Step 1: `README.md`** covering: what the app is and that it is an estimate; the three wait sources and the future admin; how to run (`npm install`, `npm run dev`, `npm test`); how to edit `data/schedule.json`, `data/calendar.json` and `data/classes.ts`; how to retrain (venv, `generate_data.py`, `train.py`, commit `model.json`); how to move to real data (same CSV columns); a plainly worded section stating the training data is synthetic and the weather effects are assumptions; the yearly upkeep checklist and open assumptions from the spec.
- [ ] **Step 2: `ci.yml`** on push and pull request: a Node job (`npm ci`, lint, test, build) and a Python 3.13 job (`pip install -r ml/requirements.txt`, `pytest ml/tests`).
- [ ] **Step 3: Commit** `docs: README and CI`.
- [ ] **Step 4: Create the repo and push** (the user has approved a private repo named `Pool-Wait-time-Estimator` on the `JackieJenny` account):

```bash
gh repo create Pool-Wait-time-Estimator --private --source . --remote origin --push
```

- [ ] **Step 5: Verify** `gh run watch` shows CI passing on `main`.
- [ ] **Step 6: Deploy (user action).** Signing in to Vercel and authorising GitHub is done by the user: import the repo at vercel.com/new with default settings. Then open the deployed URL and repeat the Task 6 Step 5 checks on a real phone.

# Reception Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A PIN-protected `/admin` dashboard where reception confirms or clears the website's wait and, at capacity, saves 15-minute rounds (spaces released and people in line). The public page shows the resulting wait, and every action is saved for retraining.

**Architecture:**
- **Pure logic in `lib/`:**
  - `lib/reception.ts` holds the wait formula and the state transitions.
  - `lib/trainingRows.ts` holds the export rows.
- **Storage (`lib/store.ts`):** a small key–value and record-list store. It uses Upstash Redis when its environment variables are set, and a git-ignored JSON file otherwise.
- **The admin page:** a Server Component with Server Actions.
  - Every action re-checks an HMAC-signed session cookie.
  - The cookie is set by a PIN login with a rate limit.
- **The public page:** it reads the live override through the existing `getLiveOverride()` hook, with a timeout, and refreshes itself every minute.
- **Training:** `ml/train.py` gains an optional records CSV.

**Tech Stack:**
- Next.js 16.3.7 App Router: Server Actions, `cookies()`, Route Handlers.
- `@upstash/redis`; Node `crypto` for HMAC.
- Vitest; Python/scikit-learn for training.

**Spec:** `docs/superpowers/specs/2026-10-15-reception-dashboard-design.md`

## Global Constraints

- **Next.js version:** read `node_modules/next/dist/docs/` before writing Next code (`AGENTS.md`).
  - Middleware is "proxy" in this version.
  - `cookies()` and `searchParams` are async.
  - Server Actions are public endpoints, so each one must check the session itself.
- **Time:** all times are Auckland time via `lib/time.ts` (`aucklandNow`, `toMinutes`, `formatTime`). Dates are `YYYY-MM-DD` strings; times are minutes since midnight.
- **Release rounds:** every 15 minutes. Spaces are one of `0, 5, 10, 15, 20, 25`. The average uses the most recent rounds, up to 3.
- **Expiry:** a round's wait expires 30 minutes after it is saved. A clear lasts until the end of the current timeline slot.
- **Public label copy:** a live wait shows `Updated by reception at {time}`, e.g. "Updated by reception at 2:40pm". An empty line at capacity shows `Under 15 min`.
- **Training weights:** strong records (round, clear, end rounds, confirm) weight `5`; silence weight `0.5`; synthetic rows weight `1`.
- **Login:**
  - The session cookie lasts 12 hours.
  - The PIN comes from env `STAFF_PIN` and the signing key from env `SESSION_SECRET`.
  - Placeholders go in `.env.example`. `.gitignore` has `.env*`, so add `!.env.example`.
- **Demo mode:** demo URLs (`?date=`, `?at=`) never show a live reception value.
- **Workflow:** tests first. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Store unreachable or slow:** the public page still renders, falling back to the model within about 1.5 s, and never throws (Task 5 test).
2. **Hand-crafted requests to Server Actions:** a request without a valid session, or with spaces `7`, line `-3` or `NaN`, changes nothing (Task 6 tests on `runAction`).
3. **Overdue round:** when the next release time has passed without a new round, minutes-until-release is 0, not negative. After 30 minutes the override is gone (Task 1 test).
4. **Demo URLs while a live value exists:** `/?date=…` and `/?at=…` show the model, not reception's value (Task 5 test on `liveForRequest`).
5. **Actions when the pool is closed or after close:** rejected with a message, nothing recorded (Task 6 test).

---

### Task 1: Wait formula and live override shape

**Files:**
- Create: `lib/reception.ts`, `lib/reception.test.ts`
- Modify: `lib/waitSources.ts` (`LiveOverride`, `WaitEstimate`, `resolveWait`, `formatWait`), `lib/timeline.ts:219-221` (`currentStatus` live branch), `lib/waitSources.test.ts`

**Interfaces:**
- Produces:
  - `type Spaces = 0 | 5 | 10 | 15 | 20 | 25`; `const SPACES: readonly Spaces[]`
  - `interface Round { atMs: number; spaces: Spaces; line: number }`
  - `averageSpaces(rounds: Round[]): number`: mean of the last 3 rounds by `atMs`.
  - `roundOverride(rounds: Round[], nowMs: number): LiveOverride | null`
  - Constants `ROUND_MINUTES = 15`, `ROUND_EXPIRY_MINUTES = 30`
  - `LiveOverride` becomes `{ minutes: number; underFifteen: boolean; updatedMs: number; untilMs: number }`. This replaces `untilIso`; update every use.
  - `WaitEstimate` gains `underFifteen?: boolean` and `updatedMs?: number` (set only for `source: "live"`).
  - `liveEstimate(live: LiveOverride): WaitEstimate` in `lib/waitSources.ts`. `resolveWait` and `currentStatus` both use it.

- [ ] **Step 1: Write the failing tests** in `lib/reception.test.ts`:

```ts
const at = (h: number, m: number) => Date.UTC(2026, 9, 17, h - 13, m); // any fixed base works; only differences matter
const r = (h: number, m: number, spaces: Spaces, line: number): Round => ({ atMs: at(h, m), spaces, line });
const rounds = [r(14, 15, 10, 30), r(14, 30, 15, 28), r(14, 45, 5, 24)];

it("averages the last three rounds", () => {
  expect(averageSpaces([r(14, 0, 25, 0), ...rounds])).toBe(10);
});
it("counts whole release rounds, rounded up (spec example)", () => {
  expect(roundOverride(rounds, at(14, 45))!.minutes).toBe(45);
  expect(roundOverride(rounds, at(14, 55))!.minutes).toBe(35);
});
it("shows Under 15 when nobody is in line", () => {
  const o = roundOverride([r(14, 45, 10, 0)], at(14, 50))!;
  expect(o.underFifteen).toBe(true);
  expect(o.minutes).toBe(10);
});
it("is an hour plus when no spaces are being released", () => {
  expect(roundOverride([r(14, 45, 0, 5)], at(14, 45))!.minutes).toBeGreaterThanOrEqual(60);
});
it("never counts negative time once the next release is overdue", () => {
  expect(roundOverride([r(14, 45, 10, 24)], at(15, 5))!.minutes).toBe(30); // 0 + 15 × 2
});
it("expires 30 minutes after the last round", () => {
  expect(roundOverride(rounds, at(15, 15) + 1)).toBeNull();
  expect(roundOverride([], at(15, 0))).toBeNull();
});
```

  In `lib/waitSources.test.ts`, add:
  - `formatWait({ minutes: 10, source: "live", plus: false, underFifteen: true })` is `"Under 15 min"`.
  - `resolveWait` with a live override returns `source: "live"` and carries `updatedMs`.

- [ ] **Step 2: Run `npx vitest run lib/reception.test.ts lib/waitSources.test.ts`.** Expected: FAIL (module not found / missing exports).

- [ ] **Step 3: Implement `lib/reception.ts`, then update `waitSources.ts` and `currentStatus` to use `liveEstimate`.**

  The formula, from the spec:

```ts
const last = latest round by atMs;
if (nowMs - last.atMs > ROUND_EXPIRY_MINUTES * 60_000) return null;
const avg = averageSpaces(rounds);
const untilRelease = Math.max(0, (last.atMs + ROUND_MINUTES * 60_000 - nowMs) / 60_000);
const roundsToWait = avg === 0 ? Infinity : Math.ceil((last.line + 1) / avg);
const minutes = Math.min(untilRelease + ROUND_MINUTES * (roundsToWait - 1), 180);
// underFifteen when last.line === 0; untilMs = last.atMs + 30 min; updatedMs = last.atMs
```

  `formatWait` checks `underFifteen` before the other cases.

- [ ] **Step 4: Run `npx vitest run`.** Expected: all pass (existing tests updated for `updatedMs`/`untilMs`).

- [ ] **Step 5: Commit** `feat: reception wait counts whole 15-minute release rounds`.

---

### Task 2: Store (Redis or local file)

**Files:**
- Create: `lib/store.ts`, `lib/store.test.ts`
- Modify: `package.json` (add `@upstash/redis` at the current release, exact version), `.gitignore` (add `.data/` and `!.env.example`)

**Interfaces:**
- Produces:
  - `interface Store { getJson<T>(key: string): Promise<T | null>; setJson(key: string, value: unknown): Promise<void>; pushRecord(record: ReceptionRecord): Promise<void>; listRecords(): Promise<ReceptionRecord[]> }`
  - `interface ReceptionRecord { atMs: number; ymd: string; minutes: number; slotStart: number; action: "round" | "confirm" | "clear" | "start" | "end"; spaces: number | null; line: number | null; publishedMinutes: number | null; modelMinutes: number | null; staffWait: number; tempC: number; rainMm: number }`, with `minutes` = Auckland minutes since midnight and `slotStart` = the start of the timeline slot it falls in (the model's `hour` feature uses the slot start).
  - `createFileStore(path: string): Store`
  - `createRedisStore(url: string, token: string): Store`, using list key `reception:records` and `JSON` values.
  - `getStore(): Store`
    - It uses Redis when `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) are set.
    - Otherwise it uses `createFileStore(".data/reception.json")`.
    - The result is memoised.

- [ ] **Step 1: Write failing tests** for `createFileStore` in a temp directory (`fs.mkdtempSync(os.tmpdir())`):
  - `getJson` of a missing key is `null`.
  - `setJson` then `getJson` round-trips.
  - Pushing two records lists them in order.
  - A second store on the same path sees the data (persisted).
  - A missing file and missing directory are created on first write.
- [ ] **Step 2: Run `npx vitest run lib/store.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The file store reads and writes the whole JSON object `{ kv: {}, records: [] }` synchronously per call, which is fine for one desk. The Redis store is not unit-tested; keep it a thin mapping.
- [ ] **Step 4: Run `npx vitest run lib/store.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: store for reception state and records (Redis or local file)`.

---

### Task 3: Reception state and actions

**Files:**
- Modify: `lib/reception.ts`, `lib/reception.test.ts`

**Interfaces:**
- Consumes: `Round`, `roundOverride`, `Spaces`, `SPACES` (Task 1).
- Produces:
  - `interface ReceptionState { mode: "normal" | "rounds"; rounds: Round[]; clearedAtMs: number | null; clearedUntilMs: number | null }`; `const INITIAL_STATE: ReceptionState` (normal mode, no rounds, both clear times null).
  - `type ReceptionAction = { kind: "confirm" } | { kind: "clear" } | { kind: "start" } | { kind: "round"; spaces: Spaces; line: number } | { kind: "end" }`
  - `parseAction(input: { kind?: unknown; spaces?: unknown; line?: unknown }): ReceptionAction | null`
    - Rejects unknown kinds and spaces not in `SPACES`.
    - Rejects a line that isn't an integer from 0 to 300.
  - `applyAction(state: ReceptionState, action: ReceptionAction, nowMs: number, slotEndMs: number): ReceptionState | null`. It returns `null` when the action isn't allowed in this mode:
    - **confirm and clear:** allowed only in normal mode. A clear sets `clearedAtMs = nowMs` and `clearedUntilMs = slotEndMs`.
    - **start:** normal mode only. It switches to rounds mode with no rounds and resets both clear times to null.
    - **round:** rounds mode only. It appends the round and keeps the last 3.
    - **end:** rounds mode only. It switches to normal mode with no rounds and sets `clearedAtMs = nowMs`, `clearedUntilMs = slotEndMs`.
  - `liveOverride(state: ReceptionState, nowMs: number): LiveOverride | null`
    - **Rounds mode:** returns `roundOverride(state.rounds, nowMs)`.
    - **Normal mode, `nowMs < clearedUntilMs`:** returns `{ minutes: 0, underFifteen: false, updatedMs: clearedAtMs, untilMs: clearedUntilMs }`.
    - **Otherwise:** returns `null`.
  - `suggestedLine(state: ReceptionState, spaces: Spaces): number`: the last round's line minus spaces, floored at 0; 0 when there are no rounds.

- [ ] **Step 1: Write failing tests:**
  - **The full flow:**
    1. Start: no override.
    2. Round at 14:45 (10 spaces, 24 in line): the override at 14:45 is 45 minutes (15 + 15 × 2).
    3. End at 15:00: 0 minutes until `slotEndMs`, then null after it.
  - **Mode rules:**
    - `applyAction(INITIAL_STATE, { kind: "round", … })` is `null`.
    - A clear in rounds mode is `null`.
  - **Clear:** `liveOverride` is 0 before `slotEndMs` and `null` after it.
  - **`parseAction`:**
    - Accepts `{ kind: "round", spaces: "10", line: "24" }`, i.e. form strings converted to numbers.
    - Returns `null` for `spaces: 7`, `line: -3`, `line: "abc"`, `line: 2.5`, `line: 301` and `kind: "hack"`.
  - **`suggestedLine`:** `24` with `10` spaces after a 34-person round; `0` with no rounds.
- [ ] **Step 2: Run `npx vitest run lib/reception.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** as pure functions with no I/O.
- [ ] **Step 4: Run `npx vitest run lib/reception.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: reception state machine and action validation`.

---

### Task 4: PIN login and session cookie

**Files:**
- Create: `lib/session.ts`, `lib/session.test.ts`, `.env.example`

**Interfaces:**
- Consumes: `Store` (Task 2).
- Produces:
  - `SESSION_COOKIE = "staff_session"`, `SESSION_HOURS = 12`
  - `signSession(expiresMs: number, secret: string): string`, producing `"<expiresMs>.<hex HMAC-SHA256>"`.
  - `verifySession(value: string | undefined, nowMs: number, secret: string): boolean`. It uses `timingSafeEqual`, and returns false when the cookie is expired, malformed or tampered with.
  - `checkPin(pin: string, expected: string): boolean`, a timing-safe compare that returns false when `expected` is empty.
  - `loginAllowed(store: Store, nowMs: number): Promise<boolean>` and `recordLoginFailure(store: Store, nowMs: number): Promise<void>`
    - Key `reception:login` holds `{ failures: number[] }`.
    - 5 failures within 15 minutes locks login until the oldest of them is 15 minutes old.
  - `sessionSecret(): string | null` returns `SESSION_SECRET`.
    - In development without it, it returns the fixed string `"dev-only-secret"`.
    - In production without it, it returns `null`, and login is refused.
  - `.env.example` contents: `STAFF_PIN=1234`, `SESSION_SECRET=change-me`, `KV_REST_API_URL=`, `KV_REST_API_TOKEN=`, each with a one-line comment.

- [ ] **Step 1: Write failing tests:**
  - A signed cookie verifies before expiry and fails after it.
  - Changing one character of the HMAC fails.
  - `"garbage"` and `undefined` fail.
  - The wrong secret fails.
  - `checkPin("1234", "1234")` is true; `checkPin("1234", "")` and `checkPin("12345", "1234")` are false.
  - **Lockout:** with a file store in a temp directory, 5 failures inside 15 minutes make `loginAllowed` false, and it's true again 15 minutes after the first failure.
- [ ] **Step 2: Run `npx vitest run lib/session.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** with `node:crypto` (`createHmac`, `timingSafeEqual`). Mark the file `import "server-only"` only if the project already uses that package. Otherwise follow the comment convention in `lib/loadModel.ts`.
- [ ] **Step 4: Run `npx vitest run lib/session.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: staff PIN login with signed session cookie and lockout`.

---

### Task 5: Public page shows reception's wait

**Files:**
- Modify: `lib/waitSources.ts` (`getLiveOverride`), `app/page.tsx`, `components/NowCard.tsx`, `components/WaitBoard.tsx`
- Create: `components/LiveRefresh.tsx`, `lib/live.ts`, `lib/live.test.ts`

**Interfaces:**
- Consumes: `getStore`, `Store` (Task 2); `liveOverride`, `ReceptionState`, `INITIAL_STATE` (Task 3); `LiveOverride`, `WaitEstimate.updatedMs` (Task 1).
- Produces:
  - `readLiveOverride(store: Store, nowMs: number, timeoutMs = 1500): Promise<LiveOverride | null>` in `lib/live.ts`. It reads `reception:state`, returns `null` on error or timeout, and never throws.
  - `liveForRequest(live: LiveOverride | null, demo: { demoMinutes: number | null; demoYmd: string | null }): LiveOverride | null` returns `null` when either demo value is set.
  - `getLiveOverride()` in `waitSources.ts` becomes `readLiveOverride(getStore(), Date.now())`, and its comment is updated.
  - `<LiveRefresh />`: a client component that calls `router.refresh()` every 60 s while the tab is visible. It's rendered by `WaitBoard` only when not in demo mode.
  - `NowCard` live label: `Updated by reception at ${formatTime(updated minutes)}`. Use `aucklandNow(new Date(wait.updatedMs)).minutes`, or the `lib/time.ts` helper that already does that conversion.

- [ ] **Step 1: Write failing tests** in `lib/live.test.ts`:
  - **Rounds state:** with a fake `Store` whose `getJson` resolves a rounds state, `readLiveOverride` returns the override.
  - **Store throws:** returns `null`.
  - **Store never resolves:** `readLiveOverride(store, now, 50)` resolves `null` within about 50 ms. Use real timers with a short timeout.
  - **Empty store:** returns `null`.
  - **Demo values:** `liveForRequest(override, { demoMinutes: 780, demoYmd: null })` and `liveForRequest(override, { demoMinutes: null, demoYmd: "2026-10-17" })` are `null`; with both null it returns the override.
- [ ] **Step 2: Run `npx vitest run lib/live.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Wire `app/page.tsx` to pass `liveForRequest(live, { demoMinutes, demoYmd })` to `WaitBoard`. Change NowCard's label, and add LiveRefresh.
- [ ] **Step 4: Run `npx vitest run`.** Expected: PASS.
- [ ] **Step 5: Verify in the browser:**
  1. With `.data/reception.json` hand-written to a rounds state with a round saved 1 minute ago (10 spaces, 24 in line), `http://localhost:3000/` shows about "~45 min" (or 40 min after rounding with elapsed time) and "Updated by reception at …".
  2. `/?at=13:00` shows the model value instead.
  3. Delete the file afterwards.
- [ ] **Step 6: Commit** `feat: public page shows reception's live wait and refreshes each minute`.

---

### Task 6: Admin dashboard

**Files:**
- Create: `app/admin/page.tsx`, `app/admin/actions.ts`, `components/admin/PinForm.tsx`, `components/admin/ReceptionDashboard.tsx`, `lib/adminActions.ts`, `lib/adminActions.test.ts`

**Interfaces:**
- Consumes:
  - `Store` and `getStore` (Task 2).
  - `parseAction`, `applyAction`, `liveOverride`, `suggestedLine`, `INITIAL_STATE`, `ReceptionState` (Task 3).
  - From Task 4: `verifySession`, `signSession`, `checkPin`, `loginAllowed`, `recordLoginFailure`, `sessionSecret`, `SESSION_COOKIE`, `SESSION_HOURS`.
  - `loadModel`, `fetchForecast`, `buildDayTimeline`, `currentStatus`, `weatherAt`, `aucklandNow`.
- Produces:
  - `runAction(deps: { store: Store; nowMs: number; authed: boolean; today: DayTimeline }, input: FormData-like record): Promise<{ ok: true; state: ReceptionState } | { ok: false; error: string }>` in `lib/adminActions.ts`. This is all the logic, testable without Next.
    1. Rejects when `!authed` with `"Please log in again."`.
    2. Rejects when the pool is closed or `now` is outside opening hours (`currentStatus(...).kind === "closed"`) with `"The pool is closed."`.
    3. Calls `parseAction`, then `applyAction`, using the current row's `end` as the slot end. It rejects on `null` with `"That isn't available right now."`.
    4. Saves the state to `reception:state`, then pushes a `ReceptionRecord` (`slotStart` = the current row's `start`):
       - `modelMinutes` and `staffWait`: from the current row (the row's `wait.minutes` is the model value when `source` is `"model"`, else `null`), plus `slot.wait` from the row's slot data.
       - `tempC` and `rainMm`: via `weatherAt`.
       - `publishedMinutes`: from `liveOverride(newState, nowMs)` or the row's wait.
  - `app/admin/actions.ts` (`"use server"`):
    - `login(prev, formData)`: PIN check with lockout, then sets the cookie (HTTP-only, `secure` in production, `sameSite: "lax"`, `maxAge` 12 h, path `/admin`).
    - `logout()`.
    - `act(prev, formData)`: builds deps from `cookies()`, `getStore()`, `Date.now()` and today's timeline, calls `runAction`, then `revalidatePath("/admin")` and `revalidatePath("/")`.
  - `app/admin/page.tsx`:
    - It's dynamic (`await connection()`).
    - Without a valid session it renders `PinForm`.
    - Otherwise it renders `ReceptionDashboard`. Props: what the website shows now (`WaitEstimate` via `currentStatus` with the live override), `state`, the next round time (last round + 15 min), the closed message if closed, and `suggestedLine` inputs.
  - **`ReceptionDashboard`** (client, `useActionState(act)`) follows the mockup:
    - **Normal mode:**
      - "Website is showing" with a big value, plus source and time.
      - **Looks right**.
      - **Clear wait**, shown only when the shown wait is above 0.
      - **We're at capacity: start rounds**.
    - **Rounds mode:**
      - The value and "Next round {time}".
      - Six spaces buttons as a radio group.
      - The people-in-line number with −5/+5, typeable. It's pre-filled with `suggestedLine` for the chosen spaces.
      - **Save round → wait ~N min**: the preview is computed client-side with `roundOverride` on the would-be rounds.
      - **Line's gone: end rounds**.
    - **Everywhere:**
      - Error and success message line (`aria-live`).
      - Log out link.
      - Big tap targets (at least 48 px), existing colour tokens, works at 768 px and 375 px.

- [ ] **Step 1: Write failing tests** for `runAction` with a temp-dir file store and a real `buildDayTimeline("2026-10-17", { model: null, forecast: {} })` timeline. `nowMs` is 2:45pm Auckland on 2026-10-17; build it from the existing `lib/time.ts` test helpers or `Date.UTC(2026, 9, 17, 1, 45)` (NZDT = UTC+13).
  - `authed: false` returns `{ ok: false, error: "Please log in again." }`, and `listRecords()` is empty.
  - At 7pm (after 6:45pm close), `start` gives `"The pool is closed."`.
  - `start` then `round { spaces: "10", line: "24" }` gives `ok`. There are two records, the second with `action: "round"`, `spaces: 10`, `line: 24`, `publishedMinutes: 45`.
  - `round` with `spaces: "7"` gives `ok: false`; state and records are unchanged.
  - `clear` in normal mode sets `clearedUntilMs` to the 2pm slot's end (3pm Auckland).
- [ ] **Step 2: Run `npx vitest run lib/adminActions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `lib/adminActions.ts`**, then the Server Actions, page and components.
- [ ] **Step 4: Run `npx vitest run`, `npx tsc --noEmit` and `npx eslint`.** Expected: all clean.
- [ ] **Step 5: Verify in the browser** with `.env.local` holding `STAFF_PIN=1234` at `http://localhost:3000/admin`, at 768 px and 375 px:
  1. The wrong PIN shows an error, and 5 wrong PINs lock login.
  2. The right PIN shows the dashboard.
  3. Start rounds, tap 10, set 24 and save. The website tab shows the wait with "Updated by reception".
  4. End rounds: the website shows "No wait".
  5. Log out returns to the PIN form.
  6. Reset `.data/` afterwards.
- [ ] **Step 6: Commit** `feat: reception dashboard at /admin`.

---

### Task 7: Training export

**Files:**
- Create: `lib/trainingRows.ts`, `lib/trainingRows.test.ts`, `app/admin/export/route.ts`

**Interfaces:**
- Consumes: `ReceptionRecord`, `Store` (Task 2); `verifySession` and friends (Task 4); `buildDayTimeline`, `buildFeatures`, `getDayInfo`, `weatherAt`.
- Produces:
  - `TRAINING_COLUMNS = ["date","dow","hour","weekend_pattern","early_close","temp_c","rain_mm","staff_wait","wait_min","weight","source"]`. These match `ml/common.py` `FEATURES` names and order for the six feature columns.
  - `recordRows(records: ReceptionRecord[]): TrainingRow[]`
    - **round:** `wait_min = publishedMinutes`.
    - **clear and end:** 0.
    - **confirm:** `publishedMinutes`.
    - **start:** skipped.
    - Features come from `slotStart`, so they match the model's rows.
    - Weight `5`, `source: "reception"`.
  - `silenceRows(records: ReceptionRecord[], timelines: DayTimeline[]): TrainingRow[]`
    - Covers every open slot on days from the first to the last record date, where the slot's model wait is 0 and no record falls within 60 minutes either side of the slot.
    - Each row has `wait_min` 0, weight `0.5`, `source: "silence"`.
  - `toCsv(rows: TrainingRow[]): string` (header plus rows, `\n` line endings).
  - `GET /admin/export`
    - Returns 401 without a valid session.
    - Otherwise returns CSV with `Content-Disposition: attachment; filename="reception-records.csv"`.

- [ ] **Step 1: Write failing tests:**
  - **`recordRows`:** a round record at 14:45 in the 2pm slot becomes one row with weight 5, `hour` equal to `buildFeatures` for slot start 840, and `wait_min` = `publishedMinutes`. A start record gives no row.
  - **`silenceRows`:** for 2026-10-20 (term weekday, model null, so waits come from the table with 0 most of the day), with one record at 10:00:
    - The 9am, 10am and 11am slots are excluded.
    - 2pm is included with weight 0.5.
    - No slot with table wait > 0 is included.
  - **`toCsv`:** the first line equals `TRAINING_COLUMNS.join(",")`.
- [ ] **Step 2: Run `npx vitest run lib/trainingRows.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement**, plus the route handler (read `docs/01-app/01-getting-started/15-route-handlers.md`).
- [ ] **Step 4: Run `npx vitest run`.** Expected: PASS. Then check `curl -i http://localhost:3000/admin/export` returns 401.
- [ ] **Step 5: Commit** `feat: PIN-protected training export with silence rows`.

---

### Task 8: Train on reception records

**Files:**
- Modify: `ml/train.py`, `ml/tests/test_pipeline.py`, `README.md`

**Interfaces:**
- Consumes: the CSV from Task 7 (`TRAINING_COLUMNS`).
- Produces:
  - `train(csv_path, out_dir, n_estimators=150, records_path=None) -> dict`
    - When `records_path` is set, real rows join the synthetic training rows with their `weight` (synthetic weight 1) via `sample_weight`.
    - The latest 20% of real rows by date are held out.
    - Adds metrics `maeModelReception`, `maeStaffTableReception` and `receptionRows`.
    - With fewer than 10 real rows, it trains on all of them and the reception metrics are `None`.
  - CLI: `python ml/train.py --records path/to/reception-records.csv`.
  - README section "Reception dashboard":
    - setting `STAFF_PIN`, `SESSION_SECRET` and the Upstash variables in Vercel,
    - the local `.env.local`,
    - export, then retrain, then check metrics, then commit the model.

- [ ] **Step 1: Write failing tests** in `ml/tests/test_pipeline.py`:
  - With a small records CSV made in `tmp_path`, `train(..., n_estimators=10, records_path=...)` works:
    - 30 rows of `wait_min` 40 at Saturday 14:00 with weight 5.
    - The returned metrics include `receptionRows == 30`.
    - The predicted wait for that Saturday 14:00 feature row is higher than without records.
  - With 5 rows, `maeModelReception` is `None`.
- [ ] **Step 2: Run `python -m pytest ml/tests -q`** (from the `ml` directory as the existing tests do). Expected: FAIL.
- [ ] **Step 3: Implement**, and update the README.
- [ ] **Step 4: Run `python -m pytest ml/tests -q`.** Expected: PASS. Run `npx vitest run` too, since model JSON is unchanged, so parity tests still pass.
- [ ] **Step 5: Commit** `feat: retrain with reception records, weighted, with a reception hold-out`.

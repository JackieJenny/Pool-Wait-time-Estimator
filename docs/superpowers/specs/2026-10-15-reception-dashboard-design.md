# Reception dashboard: design

Date: 2026-10-15
Status: draft for approval

## Intent

Reception at Albany Pools enters what is actually happening at the front desk, and the public website shows it straight away instead of the model's estimate. Every entry is also saved, so the wait-time model can later be retrained on real readings as well as the synthetic data it learnt from.

**Why it matters:**
- The demo has to show a working loop: model predicts, staff correct, model learns.
- Reception is busy, so the dashboard must cost them as little time as possible.
- Doing nothing must always be an acceptable choice.

## How the pool actually works (from staff)

- **Most of the day there is no line.** The model should lean towards "no wait" rather than warn about waits that don't happen.
- **At capacity, lifeguards count heads in the pool every 15 minutes.** They then give reception a number of spaces (capacity minus headcount), always in steps of 5 (0, 5, 10, 15, 20, 25) and never above capacity. Reception lets that many in from the line.
- **The entry rate is not fixed.** It depends on how many people leave the pool each round. 10 per 15 minutes is a rule of thumb only.
- **Reception already counts the line when it's busy.**

## Goals

1. A staff-only dashboard at `/admin`, behind a shared staff PIN, built for a tablet at the front desk.
2. **Not at capacity:**
   - The dashboard shows what the website is currently showing.
   - **Looks right** confirms it.
   - **Clear wait** (shown only when the website is showing a wait) sets it to "No wait".
   - **We're at capacity: start wait times** switches to queue mode.
3. **At capacity, one round every 15 minutes (about 3 taps):**
   - Tap **Spaces from lifeguards**: 0, 5, 10, 15, 20 or 25.
   - Confirm or correct **People waiting**. The field is pre-filled with the site's guess (the last count minus the spaces just released), adjusted with −5/+5 or by typing.
   - **Update wait time.** Before saving, the button shows the wait it will publish.
   - Shows when the next headcount is due ("Next headcount about 3:00pm").
   - **Queue's gone: back to normal** returns to the normal state and sets the website to "No wait".
4. **Published wait: people get in in batches every 15 minutes, so the wait steps up by round.**
   - **The pieces:**
     - Average spaces = the mean of the spaces in the most recent rounds (up to 3).
     - A new arrival's place in line = people in line + 1.
     - Rounds to wait = place ÷ average spaces, rounded **up**.
     - Next release = 15 minutes after the last saved round.
   - **Wait** = minutes until the next release + 15 × (rounds to wait − 1).
   - **Counting down:** the wait shrinks between rounds as the next release gets closer, and recalculates when reception saves a round.
   - **Worked example:** a round saved at 2:45pm with 24 in line and the last three rounds giving 10, 15 and 5 spaces.
     - Average 10.
     - Place 25.
     - 3 rounds (releases at 3:00, 3:15 and 3:30).
     - The wait is 45 min at 2:45pm and 35 min at 2:55pm.
   - **Display:**
     - Multiples of 5 show as now ("~45 min").
     - 60 or more shows as "1 hr+".
   - **Edge cases:**
     - **Nobody in line at capacity:** place 1, so the wait is just the time until the next release. The website shows **"Under 15 min"**, not "No wait" (decided with the user).
     - **Average spaces 0:** "1 hr+".
     - **The next release time has passed without a new round:** treat the next release as now, until the 30-minute expiry falls back to the model.
5. **Public page labelling:** a reception value says "Updated by reception at 2:40pm" in place of "Estimated" / "Predicted".
6. **Missed rounds and expiry:**
   - A round's wait stays on the website for 30 minutes after it is saved, then the website falls back to the model.
   - A **Clear wait** lasts until the end of the current model slot (hour).
7. **Every action is saved for training.** Each record has:
   - the time and the action (round, confirm, clear, start rounds, end rounds)
   - for a round: spaces and line count
   - the wait published, the model's prediction at that moment, and the weather used
8. **Training uses the saved records.**
   - Explicit actions are strong labels:
     - A round's wait is the observed wait.
     - A clear or end-rounds means 0.
     - A confirm means the shown value was correct.
   - **Silence** is a weak label (low sample weight) of 0, used only when both of these hold:
     - the model predicted no wait for that slot, and
     - there was no dashboard activity within an hour either side.
   - Busy or predicted-wait slots with no entry are not used.
   - Retraining stays a step someone runs and checks, not automatic. `ml/train.py` gains a way to read exported records, weights real records above synthetic ones, and reports model vs reception error before a new model is committed.
9. **The demo still works on a laptop with no internet database.** Locally, the store falls back to a file so tomorrow's in-person demo isn't at risk.

## Non-goals

- Individual staff accounts, roles or an audit of who entered what. One shared PIN for now.
- Editing the roster, schedule, calendar or closures from the dashboard. Admin pages for those can come later.
- Retraining automatically on the live site, or learning in real time.
- Moving the public "Staff view: customer numbers" section to `/admin`. Possible later, not part of this.
- Push notifications or reminders when a headcount is due, beyond the on-screen "next headcount" time.
- Locking login after wrong PINs. Not needed in the demo phase (decided with the user).

## Later phase: hands-off retraining (not built now)

**The goal (the user's):** once the project is approved and real headcount and reception data is coming in, the model improves without anyone retraining it by hand.

**The intended shape:**
- A scheduled job, e.g. a weekly GitHub Action, that:
  1. exports the records,
  2. retrains,
  3. tests the new model on the most recent weeks of real readings it didn't train on,
  4. publishes it only if it beats both the current model and the staff table. Otherwise it keeps the current model and flags it.
- Trust it unattended only after real data covers term time, school holidays, summer and winter: realistically several months to a year.
- Until then, a person checks each new model.

**Historical data, available once the project is confirmed (the user's):**
- About two months of 15-minute in-pool headcounts.
- 15-minute records of when the pool was at capacity.
- How many lifeguards were on each 15 minutes.

**What it's for:**
- It's the first real training data. Import it to replace the synthetic rows for the dates it covers, and keep synthetic rows for seasons it doesn't cover.
- The lifeguard counts give real capacity in place of the placeholder roster.
- The in-pool and capacity records train the people model on real numbers.
- Reception rounds are still what make waits accurate, because the history shows how full the pool was, not how long the line was.

**For this project:** the records saved here must already hold everything that job will need, i.e. time, action, spaces, line count, published wait, the model's prediction and weather.

## Anti-goals (it fails if…)

- Reception has to do more than a few taps per round, or is nagged when it's quiet.
- An old reception number stays on the public site after the line has gone.
- Silence during a busy period gets treated as "no wait" and trains the model to under-predict.
- The public page breaks or slows down when the database is unreachable. It must fall back to the model.
- The PIN, or anything that lets someone change the public wait, is reachable without logging in.

## Constraints

- **Stack:** Next.js 16.3.7 App Router as already used. `AGENTS.md`: read `node_modules/next/dist/docs/` before writing code. In this version middleware is called "proxy" (`16-proxy.md`); mutations use Server Actions or Route Handlers (`07-mutating-data.md`, `15-route-handlers.md`).
- **Deployment:** target is Vercel. The repo's JSON files are read-only there, so live state and records need a hosted store.
- **Existing hooks to build on:**
  - `getLiveOverride()` and `LiveOverride` in `lib/waitSources.ts` (currently returns null).
  - The live → model → table priority in `resolveWait` / `currentStatus`.
  - The `"Set by staff"` source label in `NowCard`.
- **Time:** all times in Auckland time via the existing `lib/time.ts` helpers.
- **Workflow:** tests first, as in the rest of the project. The demo URL parameters (`?date=`, `?at=`) must keep working, and a demo date should never show a live reception value.

## Decided with the user

- Same website, under `/admin`. Not a separate site.
- Reception enters spaces released plus people in line each round (option A), not a wait in minutes.
- Spaces are tapped from fixed buttons in steps of 5.
- Clear wait button; Looks right button; silence is weak evidence only when the model predicted no wait.
- A reception value expires 30 minutes after it's saved and the site falls back to the model.
- A shared staff PIN.
- The wait counts whole 15-minute release rounds (rounded up), not a steady flow. An empty line at capacity shows "Under 15 min".
- The layout follows the two-state mockup (not-at-capacity and rounds).

## Wording on the dashboard

Reception never sees the word "round".
- The 15-minute cycle is described as the **lifeguards' headcount**.
- Busy mode is a **queue**.

| Action | Button or label |
|---|---|
| Start busy mode | We're at capacity: start wait times |
| The spaces number | Spaces from lifeguards |
| The line count | People waiting |
| Save | Update wait time |
| Reminder | Next headcount about {time} |
| Stop busy mode | Queue's gone: back to normal |
| Confirm | Looks right |
| Clear | Clear wait |

"Round" stays as an internal name in code and in this document only.

## My calls (the user can override)

- **Store:** Upstash Redis through the Vercel marketplace (free tier, HTTP client `@upstash/redis`).
  - Current state is one key.
  - Records go in a list.
  - When the Redis environment variables are missing, a JSON file under `.data/` (git-ignored) is used instead.
- **PIN:**
  - It lives in an environment variable `STAFF_PIN`.
  - A correct PIN sets a signed, HTTP-only cookie lasting 12 hours, so the desk tablet stays logged in for a shift.
  - A placeholder PIN goes in `.env.example`; the real one is set in Vercel.
- **Data path:** records are exported for training through a PIN-protected download (CSV) at `/admin/export`. `train.py` reads that file, so the Python side never needs database credentials.
- **Freshness:** the public page re-checks the live value about once a minute while open, so a saved round appears without a manual refresh.
- **Labels:**
  - Strong records get sample weight 5 against synthetic rows.
  - Silence labels get 0.5.
- **Clock:** "next headcount" is 15 minutes after the last saved round. It is a reminder only and never blocks saving early or late.

- **Scope of a live value:** a reception value only replaces the current wait ("now" card and the current hour). Later hours on the timeline stay as the model predicts them.
- **Looks right:** records a confirmation only. It doesn't change the website or extend anything, and it's only offered outside rounds.
- **Start a queue:** changes nothing on the website by itself. The first saved round publishes the first wait.
- **Line count 0 in a round:** shows "Under 15 min" (see goal 4) and stays in queue mode until reception taps Queue's gone.
- **Closed or after hours:** the dashboard still works, so staff can try it at any time (changed at the user's request). It shows that the website says "Closed" plus the wait reception's numbers work out to. The public page still shows reception's wait only during opening hours, and entries made while closed are marked `outsideHours` and never used for training.

## Left to the builder

- Component structure, file names and test layout, following the existing code.
- Exact wording and visual styling within the existing design tokens. Big tap targets come first.
- How "the model's prediction at that moment" is computed server-side, reusing `buildDayTimeline`.
- How the silence labels are generated: at export time, or in `train.py`, from the record timeline plus the model's predicted no-wait slots.
- README updates: how to set `STAFF_PIN` and the store variables, and how to export and retrain.

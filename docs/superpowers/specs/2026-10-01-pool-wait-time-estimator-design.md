# Pool Wait-time Estimator: design

_1 October 2026_

## Purpose

A web app for Albany Pools visitors that answers one question: **how long will I wait to get in if I arrive at a given time?**

It is an MVP to demo to the pool manager and centre manager. The demo must show three things:

1. A visitor can check the estimated wait for now and for any time in the next 7 days.
2. Machine learning integration is feasible: future waits come from a trained model.
3. There is a clear path to accurate live waits entered by staff through an admin page (built later).

How many people are in the pool is secondary. It is shown in a separate section and is never the main focus.

## Scope

**In this MVP**

- Visitor page: wait now, today's timeline, 7-day day picker, shortest wait today, a separate "How busy is it?" section, opening hours and notes.
- Schedule, calendar rules and classes as typed config in the repo.
- A Python pipeline that generates synthetic data, trains a model and exports it.
- In-app model inference in TypeScript, with a weather forecast as an input.
- A live-override slot in the data layer, empty for now.
- Private GitHub repo `Pool-Wait-time-Estimator`, deployed on Vercel.

**Not in this MVP**

- Staff admin page, login, or any database.
- Real attendance data collection.
- Other programmes (aqua jogging, Learn to Swim lane closures).

## Stack

| Part | Choice |
|---|---|
| Web app | Next.js (App Router), TypeScript, Tailwind CSS |
| Tests | Vitest |
| ML pipeline | Python 3, scikit-learn, pandas, pytest |
| Weather | Open-Meteo forecast API (free, no key) |
| Hosting | Vercel, auto-deploy from GitHub |

The page is server-rendered and revalidated hourly, because of the weather fetch. No Python runs in production.

## Visitor page

In order, top to bottom. Designed for phones first; works in light and dark mode.

1. **Arrive now.** The main answer in large type:
   - "About 45 min wait", with "in by about 11:45am" below it.
   - "No wait expected".
   - "Closed. Opens 5:30am tomorrow."
   - If the wait would run past closing: "Unlikely to get in before close".
2. **Today's timeline.** One row per hourly slot still to come today. Each row has the time, the wait ("No wait", "~5 min", "~45 min", "1 hr+") and small tags: adults only, rock wall, aqua class, early close. Row colour is by wait length:
   - none: 0 min
   - short: 5–15 min
   - medium: 20–40 min
   - long: 45 min or more
3. **Day picker.** Today plus the next 6 days. Selecting a day shows that day's full timeline. Days using the weekend pattern because of a holiday are marked.
4. **Shortest wait today.** One line naming the best remaining slot.
5. **How busy is it?** A collapsed section. A bar chart of the usual range of people per slot, with the capacity for that day marked. Uses the staff ranges, not the model.
6. **Footer.** Opening hours for the selected day, and the notes: "Estimates only, not a live count" and "Predicted by a demo model trained on synthetic data".

Times are always Auckland time (`Pacific/Auckland`), whatever the device is set to. "Now" refreshes every minute in the browser.

## Where a wait comes from

For any date and time, the wait is resolved in this order:

1. **Live override**: a staff-entered wait for right now. The source exists but returns nothing until the admin page is built.
2. **Model prediction**: used for now (until the admin exists) and for all future times.
3. **Staff table**: the wait in the config. Used if the model file is missing or fails validation.

Every result carries its source (`live`, `model` or `table`) so the page can label it.

Rules applied after resolution:

- Closed times have no wait.
- Predictions are clamped to 0 or more and rounded to the nearest 5 minutes.
- A raw prediction under 2.5 minutes shows as "No wait".
- 60 minutes or more shows as "1 hr+".

## Project structure

```
app/                  Next.js pages and components
data/                 Typed config (replaces the old EDIT THIS SECTION block)
  schedule.ts         Weekday and weekend slots: people range, wait, flags
  calendar.ts         School holidays, public holidays, teacher-only days,
                      lifeguard-training dates, closed dates
  classes.ts          Aqua classes
lib/
  time.ts             Auckland date and time helpers
  dayType.ts          Day pattern: weekday, weekend, early close, closed
  waitSources.ts      Live override, model, staff table; priority order
  model.ts            Loads and evaluates the exported model JSON
  weather.ts          Open-Meteo fetch, hourly cache, seasonal fallback
  timeline.ts         Builds the rows the page renders
ml/
  generate_data.py    Synthetic observations from the staff notes
  train.py            Trains, evaluates, exports model.json
  schedule.json       Exported from data/ so Python and TS share one source
  model/model.json    The trained model, committed to the repo
  tests/
docs/
  source/Weekdays.txt Original staff notes
```

Each `lib/` module is a set of pure functions, except `weather.ts`, which does the one network call.

## Calendar rules

Carried over from the staff notes and the handover:

- Saturdays, Sundays, school holidays, public holidays and teacher-only days use the **weekend** pattern for crowds and waits.
- Opening hours follow the weekend only on Saturdays, Sundays and public holidays. A school-holiday or teacher-only weekday keeps weekday hours: weekday slots cover before 8am and from 7pm, weekend slots cover the hours between. _(Changed 1 October 2026.)_
- Lifeguard-training Thursdays close at 7pm. Later slots and the 7pm class are dropped.
- `CLOSED_DATES` closes a whole day, with a message.
- Weekday hours 5:30am–9:45pm; weekend hours 8am–6:45pm (from the staff notes).
- Weekdays from 7pm are adults only.
- Capacity: 120 on weekdays (3 lifeguards), 150 on weekend-pattern days (4 lifeguards).
- Slots with no wait in the staff notes are treated as no wait.

## Machine learning

### Synthetic data (`generate_data.py`)

Simulates about two years of hourly observations. For each open hour of each day:

- Picks the slot from the day's pattern.
- Samples the number of people within the slot's range.
- Samples the wait around the staff figure, with day-to-day noise.
- Applies a weather effect using typical Auckland weather for that date.

Weather effects are **assumptions, not measurements**:

- Hot days raise waits on weekend-pattern days.
- Rainy days raise waits on weekend-pattern days (the pool is indoor).
- Weather has little effect on term-time weekdays.

The generator uses a fixed random seed, so the data and model are reproducible.

### Training (`train.py`)

- Model: gradient-boosted regression trees (scikit-learn), predicting wait in minutes.
- Inputs: day of week, hour, weekend-pattern flag, early-close flag, temperature, rain.
- Evaluation: holds out the final months and prints mean absolute error, compared against the staff table as a baseline.
- Export: the trees as `model.json`, plus a small file of sample inputs and the Python predictions for them.

### Inference (`lib/model.ts`)

- A short TypeScript function walks the exported trees.
- A parity test checks TypeScript predictions match the Python sample predictions to within 0.01 minutes.
- The model file is validated on load. If invalid, the app falls back to the staff table.

### Weather (`lib/weather.ts`)

- Fetches the hourly 7-day forecast for Albany, Auckland from Open-Meteo on the server.
- Cached for one hour.
- If the fetch fails or times out, uses typical seasonal values for that month and hour. The page still renders.

### Moving to real data

Replace the output of `generate_data.py` with logged observations in the same columns, re-run `train.py`, and commit the new `model.json`. Nothing in the web app changes.

## Future admin (not built now)

The design leaves room for it:

- `waitSources.ts` already has the live-override source first in the priority order.
- Adding the admin means adding a login, a small form ("current wait: N minutes, until HH:MM") and a data store, then making the live-override source read from that store.

## Error handling

| Failure | Behaviour |
|---|---|
| Weather fetch fails | Seasonal fallback values; page renders normally |
| Model file missing or invalid | Staff table is used; label says "staff estimate" |
| Date beyond the entered holiday lists | Treated by day of week only |
| Wait runs past closing | "Unlikely to get in before close" |

## Testing

**TypeScript (Vitest)**

- Day type: term-time weekday, weekend, school holiday, public holiday (Labour Day), lifeguard-training Thursday, closed date.
- Wait resolution: priority order, fallback to the staff table, rounding and clamping.
- Timeline: adults-only evening with a class, slots dropped on early close, near closing where the wait runs past close.
- Auckland time across a daylight-saving change.
- Model parity with Python.
- Weather fallback when the fetch fails.

**Python (pytest)**

- Generator produces only open hours, non-negative waits and people within plausible bounds.
- Training runs end to end on a small sample and writes a valid `model.json`.

**Manual, before the demo**

- Check the deployed page on a phone and a laptop, in light and dark mode.

## Open assumptions to confirm with staff

- Adults-only age: staff notes say 18+, the website says 17+. The page says "Adults only".
- Closing times: the page uses the staff notes (9:45pm and 6:45pm); the website says 9:30pm and 7pm.
- The summer school-holiday range is approximate.
- Classes are assumed to run on public holidays.
- The direction and size of the weather effects.
- Lifeguard-training dates are known for 2026 only.

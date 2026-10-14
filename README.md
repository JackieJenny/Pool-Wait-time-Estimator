# Pool Wait-time Estimator

A web app that tells Albany Pools visitors how long they are likely to wait to get in, now and at any time over the next 7 days.

It is an **estimate, not a live count**. The page says so to visitors.

## What visitors see

1. **If you arrive now:** the estimated wait and roughly when they would get in. Tapping any time below switches this to "if you arrive at 3pm".
2. **Wait times by time of day** for today and each of the next 6 days: a bar chart showing the shape of the day, then the list of times.
3. **More dates:** a calendar up to the look-ahead end date (`lookaheadEnd` in `data/calendar.json`, currently 31 December 2026). Beyond the 8-day forecast, the model uses typical weather for the time of year, and the page says so.
4. **Shortest wait today**, and a yellow notice on days with long waits saying why: weekend, school holidays, public holiday, or hot or wet weather in the forecast.
5. **Staff view: customer numbers** (internal, collapsed at the bottom, shown on the same page for the demo): busiest and quietest times, slots over capacity, the predicted peak, a chart of each slot's staff range against its capacity and lifeguard levels, and a table with the staff range, typical and predicted count, capacity, load and lifeguards needed. The wait stays the focus for visitors.

All times are Auckland time, whatever the visitor's device is set to.

### Demo view

Add `?at=HH:MM` (24-hour) to the address to show today as if the visitor arrived at that time, for example `/?at=13:00` for 1pm. Add `date=YYYY-MM-DD` to show another day, for example `/?date=2026-10-14&at=17:00` for a term-time Wednesday at 5pm. The page shows a "Demo view" banner while this is on. It is for demos when the pool is closed or quiet; visitors never see it unless they use that address.

## Where a wait comes from

Each wait is resolved in this order:

| Order | Source | Status |
|---|---|---|
| 1 | **Live:** a wait entered by staff for right now | Not built yet. `getLiveOverride()` in `lib/waitSources.ts` is the place it plugs in. |
| 2 | **Model:** a machine learning prediction | Working, trained on synthetic data (see below). |
| 3 | **Staff table:** the estimates in `data/schedule.json` | Fallback if the model file fails validation. |

## The model is a demo

**The model is trained on synthetic data, not real attendance.** The data is generated from the staff estimates in `data/schedule.json`, with random day-to-day variation and a weather effect added.

This shows the full pipeline works: data, training, export, and predictions in the app. It does **not** show the predictions are accurate. In particular, the weather effects are assumptions that staff should confirm:

- Hot days raise waits on weekends and holidays.
- Rainy days raise waits on weekends and holidays (the pool is indoor).
- Weather has little effect on term-time weekdays.

On held-out synthetic data the model and the staff table are about equally accurate overall: both have an average error of 4.6 minutes. Most slots have no wait, and there the staff table's "0" is hard to beat. In the slots where staff expect a wait, the model does slightly better (8.5 minutes against 8.9). These figures only measure how well it learned the simulation; `ml/train.py` prints them on every run.

### Moving to real data

1. Log real observations with the same columns as `ml/data/synthetic_observations.csv`: `date, dow, hour, weekend_pattern, early_close, temp_c, rain_mm, people, staff_low, staff_high, capacity, staff_wait, wait_min`.
2. Point `ml/train.py` at that file and run it.
3. Commit the new `ml/model/model.json`.

Nothing in the web app changes.

## Running it

Needs Node.js 24.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

```bash
npm test
npm run lint
npm run build
```

## Updating the pool's details

| File | What it holds |
|---|---|
| `data/schedule.json` | Weekday and weekend slots: usual people range, wait, rock wall, adults-only; opening hours; capacity |
| `data/calendar.json` | School holidays, public holidays, teacher-only days, lifeguard-training dates, full-day closures |
| `data/classes.ts` | Aqua class times |
| `data/learnToSwim.json` | Learn to Swim times, when the Programmes pool is closed to the public |
| `data/lifeguards.json` | Lifeguard roster (expected and most possible on poolside, by time block) and the lifeguards-to-capacity table |
| `data/climate.json` | Typical Auckland weather by month, used when the forecast is unavailable |

Rules applied:

- School holidays, public holidays and teacher-only days are as busy as a **weekend**.
- Opening hours change only on weekends and public holidays. A school-holiday or teacher-only weekday keeps weekday hours: the weekend slots cover 8am to 7pm, and the weekday slots cover the early morning and the adults-only evening.
- Lifeguard-training dates close at 7pm.
- A date in `closedDates` is closed all day, with the message you give it, e.g. `"2026-12-25": "Closed for Christmas Day"`.

All dates are `YYYY-MM-DD`.

### Capacity

Capacity is for the Leisure pool, where headcounts are taken. It comes from `data/lifeguards.json`:

- The roster gives the lifeguards **expected** on duty and the **max** possible on poolside, in time blocks. Weekdays use the weekday roster; weekends, school holidays, public holidays and teacher-only days use the weekend roster.
- While the Programmes pool is open it takes one lifeguard (`programmesPoolLifeguards`). It is open except during Learn to Swim, when every lifeguard can be in the Leisure pool.
- The remaining lifeguards convert to a capacity with `capacityByLifeguards` (1 = 40, 2 = 80, 3 = 120, 4 = 150).
- An hour that changes partway, for example when lessons start at 3:15pm, uses its lowest capacity.
- Lifeguards call capacity, so the number in the pool never goes above it. The staff estimates in `schedule.json` are treated as demand; anything above capacity is the queue.

**The roster values are placeholders** (3 lifeguards on weekdays, 4 on weekends, all day, with max the same as expected) until the real roster is entered. After changing `schedule.json` or `calendar.json`, retrain the model so it matches.

## Retraining the model

Needs Python 3.13.

```bash
python -m venv ml/.venv
ml/.venv/Scripts/python -m pip install -r ml/requirements.txt
ml/.venv/Scripts/python ml/generate_data.py
ml/.venv/Scripts/python ml/train.py
ml/.venv/Scripts/python -m pytest ml/tests
npm test
```

On macOS or Linux use `ml/.venv/bin/python`.

`train.py` trains two models on the same inputs and writes four files. Commit all four.

- `ml/model/model.json`: the wait model.
- `ml/model/people_model.json`: the people-count model for the staff view.
- `ml/model/parity_samples.json` and `ml/model/people_parity_samples.json`: used by `npm test` to check the website's predictions match Python's.

The people model is about as accurate as the middle of the staff range, capped at capacity, on held-out synthetic data (average error 7.8 against 7.6 people), as expected when the data is generated from those ranges. It shows the pipeline works; real head counts are what would make it useful.

## How it fits together

```
app/, components/   The page (Next.js, React, Tailwind)
data/               Pool schedule and calendar, shared by the website and the ML pipeline
lib/                Time, day rules, model inference, weather, timelines (unit tested)
ml/                 Synthetic data generator and model training (Python, scikit-learn)
docs/               Staff source notes, design spec and implementation plan
```

The page is rendered fresh on each visit. Weather comes from the free Open-Meteo forecast, cached for an hour; if it is unavailable, typical seasonal values are used.

## Deploying

The app deploys to Vercel with default settings: import the GitHub repo at vercel.com/new. Every push to `main` then redeploys.

## Yearly upkeep

Dates are entered by hand. The lists currently run to the end of 2027; lifeguard-training dates are entered for 2026 only.

- [ ] Add next year's school holidays (Ministry of Education term dates)
- [ ] Add next year's public holidays (employment.govt.nz)
- [ ] Add next year's lifeguard-training dates
- [ ] Add known full closures to `closedDates`
- [ ] Check the class timetable against the booking system
- [ ] Review slot numbers and waits with staff, then retrain

## Open questions for staff

- **Adults-only age:** staff notes say 18+, the website says 17+. The page says "Adults only".
- **Closing times:** the app uses the staff notes (9:45pm weekdays, 6:45pm weekends). The website says 9:30pm and 7pm.
- **Full closures:** none are entered, not even Christmas Day.
- **School-holiday edges:** the summer break dates are approximate, because schools set their own Term 1 start and Term 4 end.
- **Classes on public holidays:** assumed to run.
- **Learn to Swim in the holidays:** assumed to follow the day of the week (weekdays 3:15–7:30pm, weekends 8am–12:45pm), including school holidays and public holidays.
- **Public-holiday hours:** assumed to be weekend hours (8am–6:45pm).
- **Weather effects:** see "The model is a demo" above.

## Not built yet

- Staff admin page for the live wait (needs a login and a small data store).
- Collection of real attendance data.
- Other programmes, such as Learn to Swim lane closures.

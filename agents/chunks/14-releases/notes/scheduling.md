# Scheduled releases

> **POSTPONED (2026-12-17, the user): no background worker in scope.** Nothing in this note is
> built: no `workflow/release_due.yaml`, no `release_due_run`, no schedule columns, picker or
> timezone. Kept as the spec for when the worker comes back. Q3 is answered for then: publish
> late and mark it late. Q4-Q7, Q13, Q15 are asked again then.


## What Vantage already does

- **Workflows** (`vantage-actions/references/workflows.md`): `workflow/<name>.yaml` watches the
  rows of a table that a `where` selects and runs a row action on each one entering the set.
  `poll: 1m` re-reads the set on a timer "instead of, or as well as" the live feed. The
  action's own write takes the row out of the set (the ack); `columns: { attempts, last_error }`
  with `max_attempts` count and back off failures; `run_as:` is who the run acts as.
- **Where it runs, without any client**: `vantage-server workflows release_due` on the server
  (a long-running process, the same image), or one pass per minute from cron with
  `vantage-server run-workflow release_due --once` (`vantage-deploy`, "Run a worker on a
  schedule"). On the desktop, a `start: auto` workflow runs while the project is open on a
  `local: true` profile only. Nothing in Vantage runs a timer inside the web API process by
  itself: the scheduled release needs one of those two worker set-ups in production.
- **Testing later without waiting** (`vantage-faq` "time-in-tests", `scenario-tests.md`): a
  step's `clock: +2h` moves the scenario clock; `do: { workflow: release_due }` drains the
  workflow once on that clock. Nothing waits.
- Dates in Rhai: `now()`, comparisons between a datetime and RFC 3339 text.

## What Strapi does

- `services/scheduling.ts`: an in-process cron job per scheduled release
  (`strapi.cron.add({ publishRelease_<id>: { task, options: scheduledAt } })`), re-armed from
  the database on every boot (`syncFromDatabase`); runs `release.publish(id, { trigger:
  'scheduled' })` as the "scheduler" system user.
- A sweep every minute (`bootstrap.ts`, `OVERDUE_SWEEP_CRON_RULE '* * * * *'`): a planned
  release whose `scheduledAt` passed more than **5 minutes** ago (`OVERDUE_GRACE_PERIOD_MS`)
  freezes as `failed` with `failureReason: missed_schedule`, its entries `skipped_missed`
  ("The server was down at the scheduled time, so the release didn't run."). Within the
  grace period a restart runs it late. An empty overdue release freezes `done`.
- Publishing by hand ignores the schedule (`constants.ts`: "Nothing checks the schedule when
  publishing by hand, on purpose"): a scheduled release can be published early.
- Edit: changing `scheduledAt` re-arms the job; clearing it unschedules; `scheduledAt` must be
  later than now; the timezone is required with a date.
- Picker (`components/ReleaseDrawer.tsx`, translations): "Schedule" with a checkbox "I don't
  have a release date yet", Date, Time, Timezone (list with UTC offsets, default from the
  Releases settings "Default timezone", else the browser's), "Selected time has already
  passed."

## Anti-patterns

| Strapi | ours |
|---|---|
| One in-memory cron job per release, lost on restart and re-armed by a boot-time sync, plus a second cron sweep to catch what the first missed; in a cluster every node arms every job and the row lock decides | one declarative workflow whose criterion is the data itself (`planned` and due); the server, cron or desktop pass picks up whatever is due, restarts need nothing |
| Settings page for a global default timezone | the person's browser timezone as the default; the release keeps its own (Q6) |

## Our design

```yaml
# workflow/release_due.yaml
source: release
where: 'table.where("state", "planned").where("scheduled_at", "<=", now())'
action: release_due_run
poll: 1m                      # time passing changes no row: the live feed never fires for it
order_by: scheduled_at
run_as: { login: scheduler@contrapi.invalid }    # Q5
columns: { attempts: run_attempts, last_error: run_error }
max_attempts: 3
```

`release` gains `run_attempts` (int, default 0) and `run_error` (string) for the workflow.

```yaml
# action/release_due_run.yaml
kind: script
table: release
label: Run scheduled release
body: |
  // Idempotent: release_publish refuses a release that already ran, and every outcome
  // (done, partial, failed, missed) moves the row out of the set (state != planned).
  import "release" as rel;
  if row.state != "planned" { return #{ skipped: true }; }
  if rel::missed(row, now()) {        // Q3: more than 5 minutes late
    rel::freeze_missed(row);           // one atomic block in this body: failed, missed_schedule
  } else {
    actions.release_publish(#{ release_id: row.id, trigger: "scheduled" });
  }
```

(`freeze_missed` writes several rows, so the implementer puts its writes in an `atomic` block
in the body; `lib/` holds the reads and the values.)

- **Ack.** Every path writes `state` (`done`, `partial`, `failed`), so the row leaves the set.
  A throw before any write (database down) stays in the set and counts `run_attempts`; at 3 it
  is parked and the Releases page shows the release as Planned and overdue (screens.md).
- **Missed schedule** (Q3, answered 2026-12-17: **publish late and mark it late**; the text
  below is Strapi's rule, kept for reference; replace with: run whenever due, set
  `released_late: true` and show "Released late" in the header and list). Strapi: the run happens at most `poll` (1 min)
  late in normal operation. If the worker was down and comes back more than 5 minutes after
  `scheduled_at`, the release freezes `failed` with `failure_reason: missed_schedule`,
  entries `skipped_missed`, "The server was down at the scheduled time, so the release didn't
  run." Within 5 minutes it runs late.
- **Precision.** Strapi fires on the second; ours fires within `poll`. `poll: 15s` is possible
  if the user wants it (each poll is one indexed query on `release`).
- **Publish early.** Pressing Publish on a scheduled release runs it now (manual trigger), as
  Strapi does.
- **Rights at the scheduled time** (rights.md, Q4): the run publishes on behalf of
  `scheduled_by_id`; whether that person's current rights are checked at run time is Q4.

### Where it runs

| where | what runs `release_due` |
|---|---|
| desktop, `local` profile | `start: auto`: while the project is open (dev and demos) |
| production (GKE, Argo; owned by the user) | one long-running `vantage-server workflows release_due` container beside the API (same image, `run_as` account), **or** a CronJob every minute with `vantage-server run-workflow release_due --once` under `flock` |
| CI | scenario tests only (clock) |

Without one of the production set-ups nothing publishes on time: the web API alone doesn't run
workflows. That is a deployment item for the user's Argo configuration (Q7), not code.

### To verify first (implementer, before building on it)

The docs show a workflow `where` with fixed values only; `unpublishing-files.md` says "a
rule's `where` compares to a value, not to the clock" (about table rules). Before building:

1. a probe workflow with `where: 'table.where("state","planned").where("scheduled_at","<=",
   now())'`, `poll: 15s`, on a release scheduled 1 minute ahead: it must run within ~15 s of
   the time, with no other write to the table;
2. the same as a scenario step (`clock: +2m`, `do: { workflow: release_due }`): `now()` must be
   the scenario clock.

If either fails, the fallback is a toolbar script `release_run_due` (no row) that reads
`table("release").where("state","planned").where("scheduled_at","<=",now())` in its body and
calls `release_due_run`'s logic per row, run every minute by a CronJob with
`vantage-server run release_run_due --as login=scheduler@…`; the scenario then does
`do: { action: release_run_due }` after `clock:`. And a FEEDBACK.md entry (draft below).

### FEEDBACK.md entry (draft, for the coordinator to file if the probe fails, or as a wish)

> **Workflows on time.** A scheduled release (and an embargo, a reminder, an expiry) is "rows
> whose time has come". A workflow `where` over `now()` either works but isn't documented, or
> doesn't re-evaluate per poll. Asked: (1) document that `now()` in a workflow `where` is taken
> per pass (and is the scenario clock in tests); (2) a `due: <timestamp column>` key on a
> workflow that wakes at the earliest due row instead of polling, so time-based work fires on
> the second without a 1-minute poll; (3) optionally, a way for the API server itself to run
> named workflows (`workflows:` in `api/<name>.yaml`) so a single container needs no second
> process.

## Scenario

`scenarios/releases-scheduled.yaml` (postponed): `scheduled-release` (fires at its time with `clock:`, not before),
`scheduled-release-blocked` (freezes failed, nothing published), `scheduled-release-missed`
(worker back 10 minutes late: missed), `scheduled-empty` (ends done).

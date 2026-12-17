# Releases: tables and status

> 2026-12-17: scheduling postponed (the user: no background worker). Schedule columns and
> rules below are marked **postponed** and not built.

Specced 2026-12-17 from `refs/strapi/packages/core/content-releases` (v5.66.0). Releases are a
paid Strapi feature and the user has no licence: the reference Strapi has the three tables
(`strapi_releases`, `strapi_release_actions`, `strapi_release_actions_release_lnk`, an older
5.58 shape without `release_condition`, outcomes or totals) and no rows. Nothing was studied in
the UI; the screens are wireframes (`mockups/`).

## What Vantage already does

- Tables, references and binder pages: `release` with a has_many `actions` → `release_action`;
  the desktop gets list and edit pages over both for free (admin, never restricted).
- Derived state over stored state (`vantage-queries`, "Derived state beats stored state"):
  readiness is computed when read, from the drafts, with the same `content::publish_problem`
  the publish actions use. Nothing is stored that a draft save would have to refresh.
- Stamps: the `normalise` hook (`created_by_id`, `updated_by_id`, `created_at`, `updated_at`),
  as on every content table (`lib/content.rhai` `normalise` pattern).
- Who changed what: `log_events:` / `log_changes:` if the project turns them on; Strapi's eight
  audit events (`server/src/constants.ts` `AUDITED_EVENTS`) are nothing to build.
- Live: the web reads `release` and `release_action` over the WebSocket API; a run by someone
  else (or by the scheduler) shows up without a reload. Postgres `listen:` on both tables.

## What Strapi does

- `release` (`server/src/content-types/release/schema.ts`): `name` (required), `releasedAt`,
  `scheduledAt`, `timezone`, `status` (`ready blocked failed done partial empty`,
  `shared/constants.ts`), `releaseCondition` (`all_or_nothing` default, `allow_partial`),
  totals `totalPublishedEntries`, `totalUnpublishedEntries`, `totalSkippedEntries`,
  `failureReason` (`missed_schedule`, `failed_before_upgrade`), creator fields.
- `release-action` (`content-types/release-action/schema.ts`): `type` (`publish`,
  `unpublish`), `contentType` (uid), `entryDocumentId`, `locale`, `isEntryValid`, `outcome`
  (`published unpublished skipped_invalid skipped_not_approved skipped_error skipped_held
  skipped_missed`, null while planned), `reason` (JSON: field errors, stage, error name).
- "Planned" = `releasedAt` null; a release with `releasedAt` is frozen: no edit, no delete, no
  entry changes (`utils/transactions.ts` `lockPlannedRelease`: "Release already published").
- Status of a planned release (`services/release.ts` `updateReleaseStatus`): `empty` with no
  actions; `blocked` when not publishable actions exist (`all_or_nothing`: any;
  `allow_partial`: all of them, `utils/release-status.ts` `isReleaseBlocked`); else `ready`.
  An unpublish action is always ready (`NOT_READY_ACTION_WHERE` is `type: publish` only).
- `isEntryValid` is **stored** on each action and recomputed by document-service middleware
  after every draft update or discard (`middlewares/documents.ts`
  `createRevalidateActionsOnDraftChange`, `services/release-action.ts`
  `revalidatePlannedActions`: draft versions read twice, a lock per release, a re-check if the
  draft changed meanwhile, ~150 lines), then the release status is recomputed under a row lock.
- Name unique among planned releases; `scheduledAt` later than now; a licence limit on pending
  releases (`services/validation.ts`).
- Timezone stored as `"UTC+01:00&Europe/Paris"` (`admin/src/utils/time.ts` `getTimezones`):
  the offset of the day it was picked, glued to the zone name.

## Anti-patterns

| Strapi | ours |
|---|---|
| Validity stored on every action and kept current by middleware after each draft save, with locks and a version re-read (stale the moment a component, block or relation changes outside that path) | readiness computed on read: `check_release` / `release_readiness` run `content::publish_problem` on the current drafts; nothing to keep in sync |
| Status `ready`/`blocked`/`empty` stored and recomputed under a row lock on every change | only what freezes is stored (`state`: `planned`, `done`, `partial`, `failed`, plus totals and per-entry outcomes); `empty`/`ready`/`blocked` are read-time values |
| Timezone stored with a frozen UTC offset (`UTC+01:00&Europe/Paris`): wrong label after a DST change | `scheduled_at` is a UTC instant; `timezone` is the IANA name only; offsets are computed when shown |
| A licence cap on pending releases | none (licence gating; questions.md Q9) |
| Entry error reasons as JSON with driver codes, filtered so row contents don't leak | one plain sentence per entry (`reason`), the same text the publish dialog shows |

## Our design

### `release` (table `release`, datasource `contrapi`)

| column | type | note |
|---|---|---|
| `id` | int, id, auto | |
| `name` | string, title, mandatory | unique among planned releases (hook) |
| `state` | string enum `planned`, `done`, `partial`, `failed`; default `planned` | stored: what froze. Labels: Planned (shown as Empty/Ready/Blocked, below), Done, Partial, Failed |
| `release_mode` | string enum `all_or_nothing`, `allow_partial`; default `all_or_nothing` | labels "Require every entry to be ready" / "Release all ready entries" (Q2) |
| `scheduled_at` | timestamp (UTC), nullable | **postponed** (scheduling): not built |
| `timezone` | string, nullable | **postponed**: IANA name (`Europe/London`) |
| `scheduled_by_id` | string → `admin_name` | **postponed**: who last set the schedule (scheduling.md, Q4) |
| `released_at` | timestamp, nullable | set when it ran (done, partial or failed) |
| `failure_reason` | string enum `missed_schedule`, nullable | **postponed** (with Q3's answer it becomes a `released_late` bool) |
| `published_count`, `unpublished_count`, `skipped_count` | int, nullable | written by the run |
| `epoch` | int, default 0 | the run's lock (release-run.md) |
| `created_at`, `updated_at`, `created_by_id`, `updated_by_id` | | stamps, as on content tables; `created_by.name` dotted |

References: `actions: { table: release_action, kind: has_many, foreign_key: release_id }`.

Hook (`lib/release.rhai`, new; the hook imports it):
- `normalise`: stamps; trims `name`. (Postponed: `timezone = ()` when `scheduled_at` is `()`.)
- `validate`: `name` required ("Give the release a name"); unique among planned releases
  ("A planned release is already called "{name}""); `scheduled_at` with no `timezone` →
  "Pick a timezone" and `scheduled_at > now()` → "The scheduled time has already passed":
  **postponed** with scheduling.
- Frozen releases: a change to any column but the stamps when `stored.state != "planned"` →
  "This release has already run and can't be changed". A state lock: the desktop passes it
  (`content::is_desktop`, 06 Q4 / README decision), like the published-row lock.
- `before_delete`: a frozen release can't be deleted ("This release has already run and stays
  as a record") except from the desktop; its actions are deleted by `delete_release` first.

### `release_action` (table `release_action`)

| column | type | note |
|---|---|---|
| `id` | int, id, auto | Strapi's order "in the order they were added" is the id order |
| `release_id` | int → `release` (has_one `release`), mandatory | |
| `type` | string enum `publish`, `unpublish`, mandatory | |
| `entry_type` | string, mandatory | our table key (`article`), not Strapi's uid; a draft & publish type (`content::has_draft_and_publish`) |
| `document_id` | string, mandatory | single types: resolved at add time |
| `locale` | string, nullable | `()` for unlocalized types (logo, redirection); required for localized ones |
| `entry_title` | string | `content::entry_label` at add time, refreshed at the run, so a frozen release still names a deleted entry |
| `outcome` | string enum `published`, `unpublished`, `skipped_invalid`, `skipped_held`, `skipped_error`, `skipped_missed`, `skipped_not_allowed`; nullable | null while planned. Built now: `published`, `unpublished`, `skipped_invalid`, `skipped_held`, `skipped_error`; `skipped_missed` / `skipped_not_allowed` postponed with scheduling |
| `reason` | string, nullable | one plain sentence, written by the run for skipped entries |
| `created_at`, `created_by_id` | | stamps |

Hook: `validate` refuses a second action for the same `release_id` + `entry_type` +
`document_id` + `locale` ("This entry is already in the release"), a type without draft &
publish ("{Type} has no draft & publish"), a localized type without a configured `locale` and an
unlocalized one with a locale, and any insert, change or delete while the release isn't
`planned` (desktop passes). A unique index on (`release_id`, `entry_type`, `document_id`,
`coalesce(locale,'')`) in `tests/schema.sql` backs the duplicate check against races.

### `entry_release` (query table, Postgres `rhai:`)

One row per action of a **planned** release, joined to its release: `action_id`,
`entry_type`, `document_id`, `locale`, `type`, `release_id`, `release_name` (`scheduled_at`, `timezone` postponed). Feeds the edit view's Releases box and the list's "To be released in" column
(screens.md) with one query for the page's entries. Read-only.

### Read-time readiness: no stored validity

- `check_release(release_id)` (kind script, writes nothing): for each action, `ready` and
  `problem`: a publish's draft through `content::publish_problem` (06/07, the hooks' own
  functions) or "This entry no longer exists"; an unpublish is always ready unless the entry
  is gone. Returns `{ entries: [{ action_id, ready, problem, title, status }], ready, total,
  readiness }` where `readiness` is `empty`, `ready` or `blocked` (Strapi's rule:
  `all_or_nothing` blocked by any not-ready entry, `allow_partial` only when none is ready).
  For a frozen release it returns the stored outcomes instead.
- `release_readiness(release_ids)` (≤ 50 ids, the Releases list's page): `{ releases: [{ id,
  total, ready, readiness }] }`. Same lib function, counts only.
- `status` per entry (Draft / Modified / Published) comes from the content table's own
  `status` column (06 status.md), not recomputed.

Cost: one `publish_problem` per publish action; at most 100 actions per release (Q8), the
Releases list checks only the page it shows (10 rows).

## How it is checked

- Hooks (name, schedule in the past, frozen release, duplicates): scenario
  `scenarios/releases.yaml` (`release-rules`).
- Reads per role: access tests on `release` and `release_action` (rights.md), not scenarios.
- Display (labels, colours, relative and zoned times): vantage-quality on the web screens.

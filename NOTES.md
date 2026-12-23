# Performance notes

Measured 2026-12-16 on the local profile (Postgres in `composer.yaml`, seed data: 11 article
rows), web admin in Chromium at 1440 px, one signed-in editor, query log on (`query_log` /
`list_logs feed: queries`). The desktop window had a non-article page open, so the numbers are
the web admin's alone. Budgets: `vantage-app-builder` Phase 7.

## Screens

| screen | queries on open | slowest query | settled (cold / warm) | changed |
|---|---|---|---|---|
| Articles list (`/content-manager/collection-types/article`) | 3 data (window 0..10, count, menu dots `waiting_by_type`) + 2 session (`admin_session`, `admin_user` get at hello) | 7 ms (`waiting_by_type`) | 989 ms / 13 ms | nothing; within budget |
| Article edit view, before | 6 article (record, published row, next/previous window, a 1-row scan window, the client's 3-row prefix, count) + menu dots + session gets | 9 ms | not measured | — |
| Article edit view, after | 3 article (record, next/previous window, count) + menu dots; opened from the list it also re-reads the list's window once | 9 ms (record) | 850 ms / 81 ms | published date read with the draft row (`published_version_at` expr column on the 7 D&P tables) instead of a second collection; next/previous is one window (3 rows around `pos`, or the first 200 when opened by link or the list moved) instead of two |
| Save in the edit view, before | 1 update + 15 re-reads (article ×12, dots ×3) + 1 slug check; 15 s later 7 one-row windows | 22 ms (update) | — | — |
| Save in the edit view, after | 1 update + 1 slug check + 10 re-reads (article ×7, dots ×3); no delayed one-row windows | 22 ms (update) | — | fewer open collections to refresh |
| Idle, list or edit view open | 2 queries every 30 s (`admin_session` + `admin_user` get: the server re-checking the session's `valid:`), nothing else | — | — | none possible in the app (see below) |

## Chunk 04: edit views with components

Measured 2026-12-16, local profile, seed data, Chromium at 1440 px, one signed-in super admin,
query log on; the desktop window on the FAQ page. Each view opened by a fresh page load.

| screen | queries on open | slowest query | settled (cold) | changed |
|---|---|---|---|---|
| Plan edit view (Starter Shuttle, en) | 3 plan (record, count, next/previous window) + 1 menu dots + 3 component lists (CTA, perks, additional perks: one `WHERE <parent column> = 1 ORDER BY position` each) + 2 session gets at hello and 2 at the page's reconnect | 6.3 ms (plan window) | 965 ms | nothing; within budget |
| Global edit view (en) | 1 global + 1 menu dots + 8 component lists (navbar, footer, SEO, then left / right navbar items and the footer's three link lists, each once) + session gets | 5.9 ms (a link list) | 848 ms | nothing; within budget |
| Idle, either view open (15-20 s) | only the 30 s session re-check (2 gets) | — | — | none |

No query repeated within an open; no query per row (a nested list is one query per list, not
per item). A save writes one record per changed component row (see FEEDBACK.md for the double
refresh per write that every save already has).

## Chunk 05: the home page's dynamic zone

Measured 2026-12-16, local profile, seed data (85 blocks), Chromium at 1440 px, one signed-in
super admin, query log on; the desktop window on the Pages page. The English homepage draft
(8 blocks of 8 types), opened by a fresh page load, every block collapsed.

| screen | queries on open | slowest query | settled (cold) | changed |
|---|---|---|---|---|
| Homepage edit view (en), second open | 3 page (record, count, next/previous window) + 1 menu dots + 1 SEO list + **1 block list** (`WHERE page_id = 1 ORDER BY position`) + **8 content reads, one per block type present** (`WHERE block_id IN (...)`) + 2 session gets | 6.6 ms (a content read) | 868 ms (page load to the last block's heading) | nothing; within budget |
| Homepage edit view (en), first open after the API started | the same, plus one unfiltered 100-row window per table the API opens for the first time (`block` 85 rows, each `*_block`, `seo`, `page`): the server's first open of a table, not repeated on later opens | 23.9 ms (`cta_block`, first open) | — | none possible in the app |
| Opening a block | its nested lists only (Hero: 1 button list; Features: 4 card lists, then their own lists) | — | — | collapsed blocks read nothing beyond their content row |
| Save: add 2 blocks, reorder across types | 2 block inserts + 2 content inserts + one `position` patch per moved block; contents untouched | — | — | — |
| Idle, edit view open (60 s) | only the 30 s session re-check (2 gets) | — | — | none |

No query repeated within an open; no query per block (the block contents are one `IN` read per
component type, so the 8-type homepage costs 8 reads and an article's zone 1).

Hooks: a write to a block or anything in it builds 44 table handles (`walk_tables()`); the query
log shows they read nothing. A heading change in the homepage's Hero reads the stored row, the
block twice (its type check, then the walk) and the page once, then writes: 4 gets, 1 update.

While `tests/admin_probe.mjs` runs, the API feed warns about background queries on `cta_blocks`,
`faq_blocks`, `perks`, `plans` and `waiting_by_type`: the probe opens a subscription per read and
keeps it open, so each of its writes refreshes them all. The web admin doesn't do this.

## Chunk 06: draft & publish (status over the whole tree)

Measured 2026-12-16, local profile, fresh seed (624 component and block rows), Chromium at
1440 px, one signed-in editor, query log on; the desktop window on the Articles page. The
`status` of the 7 draft & publish tables now reads `entry_tree_row` (a view over the 32 component
tables) four times per row (tree size and latest stamp, draft and published), plus
`content_updated_at` and `published_by_name` beside it.

| screen | queries on open | slowest query | changed |
|---|---|---|---|
| Articles list (en) | 1 count + 1 window (3 rows, status per row) + 1 menu dots + 2 session gets | 36 ms (menu dots; the list window 13 ms) | nothing; within budget |
| Article edit view (Case Study, en) | 1 record + 1 count + 1 next/previous window + 1 menu dots + 1 SEO list + 1 block list + 1 block-content read + 2 session gets | 55 ms (menu dots; the record 16 ms) | nothing; within budget |
| Published tab | 1 published-row read + its component lists (as the draft's) | — | only when the tab is opened |
| Idle, edit view and desktop list open (60 s) | only the 30 s session re-check (2 gets) | — | none |

No query repeated within an open; no query per row. The menu dots (`waiting_by_type`) are the
slowest read: 36-55 ms at rest, up to 120 ms while a burst of writes re-reads it several times
at once (see below). Within budget at rest; first thing to look at if the content grows.

Check that the view and `lib/content.rhai` agree (run_data_script): `component_types()` is 32
tables holding 624 rows, `entry_tree_row` has 624 rows, none without `entry_id`.

Live status has a cost on writes: each D&P table `listen`s to the tables of its trees, so a
write to `button` (used by plans, CTA blocks and heroes) re-reads every open article, page,
plan and product collection. Two button updates with the web edit view, the web list's
surviving window and the desktop Articles page open: 17 article windows, 9 button windows and 9
menu-dot reads (each write twice, FEEDBACK.md's double refresh). A typical save touches one
table, so this is a burst per save, not a steady load.

## Chunk 07: translations (worklist, side-by-side)

Measured 2026-12-16, local profile, seed data plus a few test edits, Chromium at 1440 px, one
signed-in super admin, query log on (`list_logs feed: queries`); the desktop window on the
Testimonials page. Each screen opened fresh from `about:blank`, then left 20-25 s.

| screen | queries on open | slowest query | changed |
|---|---|---|---|
| Translations worklist (`/content-manager/translations?locale=fr`) | 1 `locale` window (the instant entity) + 1 `translation_todo` window (20 rows) + 4 `translation_todo` counts (menu's "fr N", Missing, Not translated, Outdated chips) + 1 menu dots + 2 session gets | 50 ms (menu dots); worklist window 13-22 ms, counts 10-36 ms | the All chip and the open tab show the window's own total (no count of their own); the locales are read from the entity's instant collection (`db.locales.all`), not a second sorted one |
| Side-by-side (`/…/article/:doc/translate?locale=fr`) | 1 `locale` window + 1 menu count + 1 article window (the document's locale versions, live) + 1 menu dots + the `translation_diff` run: 1 `locale` get, 1 `translation` get, 2 one-row article windows (target, source), 1 block + 1 block-content + 1 SEO list per version (6), 1 `admin_name` get, 2 session gets for the run | 62 ms (menu dots); the diff's reads 1-8 ms each | the diff walks each tree once (`translation_walk`: items and the tree stamp together); before, the source's tree was read twice (stamp, then items) |
| Idle, either screen (25 s) | 0, apart from the 30 s session re-check (2 gets) | — | none |

No query repeated within an open; no query per row. The `translation_todo` query table is one
read per list or count (a UNION ALL view of the 10 localized tables, `localized_entry`, joined to
`translation`, `locale` and `entry_tree_row`).

**Menu dots and JIT.** Reading the configured locales into `waiting_by_type` first as a join
(`… LEFT JOIN locale`) made Postgres over-estimate the rows, pass `jit_above_cost` and compile
the query with JIT: 1-20 s per read. The pairs are now one array unnested once (estimated 10
rows), back to 50-70 ms. Worth remembering for any query table that joins a small table into a
query with per-row subqueries.

**While the probe runs** the API feed also warns about background queries on `translation_todo`
(it listens to every content, component and block table) and, until it stopped listening to the
content tables, on `locales`; see chunk 05's note on the probe's open subscriptions. The web admin
holds one worklist window and the menu's count open, so a save costs it two re-reads.

**Live.** A change to the source re-runs `translation_diff` once (debounced 600 ms) and shows
"The English version changed while you were translating". A locale added on the desktop appears
in the switcher and the menu at once (the `locales` entity is `load: instant`, `notify: true`).

## Chunk 09: editorial roles (Home, To publish)

Measured 2026-12-16, local profile, seed data, Chromium at 1010-1440 px, signed in as Theo Writer
(author + translator fr: every Home section), query log on; each screen opened fresh from
`about:blank`, then left 20 s.

| screen | queries on open | slowest query | changed |
|---|---|---|---|
| Home (`/?locale=fr`) | 1 `locale` window + 3 `entry_queue` windows (Your drafts, Waiting to be published top 5, Recently edited top 10) + 1 `entry_queue` count (menu's To publish pill) + 1 `translation_todo` window (Translations to do top 5) + 11 `translation_todo` counts (menu's "fr N" pill and the translator's dot on each of the 10 localized types) + 1 `waiting_by_type` window (menu dots) + the `me` and `record_actions` runs (session and identity gets) | 51 ms (`translation_todo` count); `entry_queue` 17-72 ms | Home's section counts are the windows' own totals, not counts of their own (the first measurement had the queue count twice: once for the section, once for the menu pill; and the translations count in two shapes); the To publish pill mounts only once the person is known (it had sent a `locale IN ()` count first) |
| To publish (`/content-manager/review`) | 1 `locale` window + 1 `waiting_by_type` window + 1 `entry_queue` window (50 oldest) + 3 `entry_queue` counts (menu pill, Draft chip, Modified chip) + 1 `translation_todo` count (menu pill) + 1 `record_actions` run per page of rows | 41 ms (`entry_queue` count) | "All" is Draft + Modified (it had its own count, the same as the pill's) |
| Idle, either screen (60 s) | 0 on `contrapi`; only the session re-check every 30 s per open socket on `people` | — | none |

No query repeated within an open; no query per row. Per-record rights come in one
`record_actions` run per screen (for the rows shown), not one per row.

`entry_queue` and `waiting_by_type` read the `content_entry` view (a UNION ALL of the 12
content tables) with the tree status from `entry_tree_row`, as 06's `status` does; on the seed
both stay under 100 ms.

## Chunk 12: review workflows (list stage column, edit view panel, To publish tabs)

Measured 2026-12-17, local profile, seed data (Default workflow, Articles and Pages in it),
Chromium at 1440 px, signed in as a throwaway editor, query log on; each screen opened fresh from
`about:blank`, then left 15-20 s. Counts are queries on `contrapi`; every open also has the
session re-check gets on `people`.

| screen | queries on open | slowest query | changed |
|---|---|---|---|
| Articles list (en), sorted by Review stage | 1 article window (the six review columns are subqueries on the view `entry_review_state` inside the same SELECT) + 1 count + 1 `record_actions` list + menu dots + `locale` + `translation_todo` pill + 1 `review_stage` + 1 `review_workflow_type` (both instant entities) | 17 ms (the rights list); the window 10-16 ms | `review_workflow_types` got a `default_sort` (without one its instant load and the `.all` collection were two reads); `useStages` reads the instant `review_stages.all` instead of a second sorted collection |
| Article edit view (Ready to review, en) | 06's reads (record, count, next/previous window, component lists) + menu dots + the `review_options` run: 1 `review_workflow_type` get, 1 `review_workflow` get, 1 stage list, 1 `entry_review` get, **1 `review_stage_role` list**, 1 draft read, 2 `admin_name` gets (assignee, mover) | 21 ms (the run's draft read) | stage roles read once per run for the whole workflow (`review_state.roles`); it had been one list per stage checked (5) |
| To publish, Ready to publish tab | 1 `entry_queue` window + 5 `entry_queue` counts (Ready tab, In review tab, Draft chip, Modified chip; the menu's figure is now summed from the dots' `waiting_by_type`, see below) + menu dots + `locale` + stages + types + `translation_todo` pill | 78 ms (a count over `entry_queue`) | the In review count is counted once for the page (tab label, Ready's empty-state link, In review's All chip); it had been asked twice |
| To publish, In review tab (switching) | 1 `entry_queue` window (by time in stage) + 4 counts (three stage chips, Assigned to me) | 55 ms | All reuses the tab's count |
| Idle, To publish open (60 s) | 0 on `contrapi`; the 30 s session re-check only | — | none |

No query per row: the list's stage and assignee are columns of the list's own SELECT, the queue's
come from the left join in `entry_queue`. V4 (spec): `EXPLAIN ANALYZE` of a 25-row page list with
the six columns sorted by stage: 2.8 ms execution on the seed (the view's `type = 'page'` prunes
the other 11 UNION ALL branches), so no lateral-join rewrite was needed.

The menu's To publish figure is summed from `waiting_by_type.ready` (the dots' live collection)
instead of an `entry_queue` count: on the edit view no `entry_queue` collection is open, and the
count alone was not asked again after a stage move there (it was on the queue page). FEEDBACK.md.

First open of a table after the API (re)starts reads one unfiltered 100-row window of it
(`entry_queue`, `block`, `seo`, `translation_todo`), as noted for chunk 05: not repeated on later opens.

## Chunk 13: content history (History page, Save with the snapshot)

Measured 2026-12-17, local profile, seed data plus a throwaway plan (a CTA and four perks, five
versions), Chromium at 1010 and 1440 px, signed in as a throwaway editor, query log on; each
screen opened fresh, then left 20 s. Counts are queries on `contrapi`; every action run also has
the session re-check gets on `people` (one `admin_session` + `admin_user` pair per run).

| screen | queries on open | slowest query | changed |
|---|---|---|---|
| History page (`/…/plan/:doc/history?locale=en`) | 1 plan window (the entry's draft: title, status, 403) + 1 `history_version` window (30 newest, without `data`) + the `record_actions` run (1 plan list) + the `version_preview` run: 1 `history_version` get, 1 one-row window (the version before), 1 one-row window (the newest), 1 draft window, 1 button + 2 perk lists (the draft's stamp, for "current") + the shell (menu dots, `locale`, stages, types, `translation_todo` pill) | 15.9 ms (`record_actions` plan list); history reads 0.8-1.9 ms | nothing repeated; selecting another card runs `version_preview` only (the list stays) |
| Save in the edit view, with `snapshot_version` after it | the 02 save (1 plan update, the slug check, the open lists' re-reads) + the run: 1 draft window, 1 newest-version window, 1 button + 2 perk lists (one walk: the stamp and the snapshot together), 1 expired-version list (purge), 1 published-row window + its button and 2 perk lists (the status), 1 insert, 1 expiry update of the previous version | 17.5 ms (the plan update); the run's reads 0.4-13.6 ms | the draft's tree was walked twice (the stamp, then the snapshot) and the newest version read twice (snapshot_version, then write_snapshot): both now once (`opts.snapshot`, `opts.newest`) |
| Restore (from the History page) | the run: 1 version get, 1 draft window, 1 newest window, the draft's tree (stamp), its tree deleted and re-inserted, 1 draft patch, then the new version as above; the edit view opens with its own reads | — | — |
| Idle, History page, edit view and the desktop history page open (60 s) | 0 on `contrapi`; only the session re-checks on `people` (44 gets in the minute across the open sockets of several browser contexts and the desktop) | — | none |

A new version arrives live on an open History page (`history_version` notifies like every table);
the desktop's history page re-reads its 100-row window on each history write.

## Chunk 14: releases (Releases list, release page)

Measured 2026-12-17, local profile, seed data plus demo releases (6 planned: 3, 2, 2, 1, 1 and 0
entries; frozen ones from the probe and the browser runs), Chromium at 1440 px, signed in as a
throwaway editor, query log on; each screen opened fresh from `about:blank`, then left 20 s.
Counts are queries on `contrapi`; every action run also has the session re-check gets on `people`.

| screen | queries on open | slowest query | changed |
|---|---|---|---|
| Releases, Planned tab (`/plugins/content-releases`) | the shell (`locale`, stages, workflow types) + 1 `release` window (10, newest first; `entry_count` is a rollup subquery in it) + 2 `release` counts (the Planned and Done tabs) + the `release_readiness` run for the page: 1 `release` list, 1 `release_action` list (every entry of the page's releases in one read), then per entry its draft (1 window), its workflow (`review_workflow_type` get, and for a type in a workflow its stage reads) and its component lists | 9.6 ms (an article draft window inside the run) | the tab count and the list's own count were two queries (`state = 'planned'` and `state IN ('planned')`, then the same description counted twice by two `useCount`s): the pager now uses the window's own total, so two counts remain, one per tab |
| Release page (`/plugins/content-releases/:id`, 3 entries) | the shell + 1 `release_action` window (the release's entries, live) + the `check_release` run (1 `release` get, 1 `release_action` list, per entry as above) + the `release_rights` run (1 `release_action` list) | 3.3 ms | `check_release` ran three times on open (once per step of loading: no entries yet, entries, the record); it now waits for both and runs once, then on each change; `release_rights` likewise |
| Idle, release page open (55 s) | 0 on `contrapi`; only the session re-checks on `people` | — | none |

Readiness is read-time by design (model.md: nothing stored that a draft save would have to
refresh), so opening a release reads each entry's draft and tree inside one action run; at most
100 entries per release (Q8) and the list checks only the 10 releases on screen. To keep that
within the script's operation budget, readiness skips re-parsing rich-text and JSON fields
(`content::ready_problem`): every save's hook already checked them and the publish write checks
them again (a release with 41 entries checks in 0.46 s on the seed). `component_tree` now groups
the place catalogue once per walk instead of once per node, which also speeds up 06's publish.

## Chunk 08: Media Library (library page, media picker)

Measured 2026-12-23, local profile, the 43 LaunchPad files imported into the test buckets plus
two uploads, Chromium at 1440 px, signed in as Edna (editor), query log on; each screen opened
fresh, then left 12 s. Counts are queries on `contrapi`. No screen reads a bucket: every picture
is the row's stored public address (`url`, `formats`), fetched by the browser from the public
bucket.

| screen | queries on open | slowest query | settled | changed |
|---|---|---|---|---|
| Media Library, Home (`/media`, 9 files, 3 folders) | the shell (`locale`, stages, workflow types) + 1 `file` window (60, newest first; `kind`, `use_count` and `is_used` are subqueries over the view `file_usage_flat` in it) + 2 `folder` windows (every folder for the tree, and the folders in Home) + the `media_settings` run (no read) | 14.7 ms (the `file` window) | 244 ms to the first picture | — |
| Media picker (logo Image: images only) | 1 `file` window (`kind = 'image'` in SQL) + the 2 `folder` windows, shared with an open library | 14.4 ms | 130 ms | the picker hid the folders while its type filter was preset; it shows them now (no extra query) |
| File details panel | 1 `file` record + 1 `file_usages` window (where it is used) + the folder windows already open | under 15 ms | — | — |
| Idle, library open (60 s) | 0 on `contrapi`; only the session re-checks on `people` | — | — | none |

Uploads are measured in time, not queries: a 1600×900 JPEG (60 KB) took about 2 s from Browse to
"Uploaded" (start_upload, the PUT to the private bucket, then confirm_upload: one download of the
original, five ImageMagick runs and five `put_file`s to the public bucket). confirm writes every
size beside the one downloaded original (one `save_to_file`), not one download per size.

## What is left, and why

- **Each save re-reads every open collection of the table twice**: once after the API's own
  write and once more on the Postgres NOTIFY echo of the same write (`notify: true`). Visible as
  pairs of identical windows a few ms apart. Server behaviour, in `FEEDBACK.md`.
- **Session re-check every 30 s per socket** (2 gets): Vantage's session validity check, not a
  page poll; 0.07 queries/s per signed-in tab.
- **The list's window survives into the edit view** when opened from the list (the same
  collection object; the client keeps it subscribed), so a save also refreshes it. Harmless
  (one 10-row window) and it makes Back instant.
- Cold settle times include loading the 968 kB bundle and the WebSocket sign-in; both under 1 s.

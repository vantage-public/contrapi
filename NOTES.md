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

## Chunk 10: the Strapi-compatible REST API (api/strapi.yaml)

Measured 2026-12-24 with `agents/chunks/10-rest-api/tools/measure.mjs`: every GET of
`tests/strapi/golden/requests.txt`, one cold request then 20 warm ones, one client, in sequence.

- **Desktop**: the app's own `strapi` API on its loopback port, local profile (the composer
  Postgres, whose data has drifted a little from the seed: chunk 08's address fill, edits).
- **Image**: the project image on vantage-server 1.21.5, built natively for arm64
  (`docker build --platform linux/arm64`; the amd64 image runs emulated on this Mac and is ~8×
  slower), `VANTAGE_API=strapi`, profile `ci`, against a scratch Postgres 17 loaded with
  `tests/schema.sql` + `tests/seed.sql` (`agents/chunks/10-rest-api/stack/stack-check.sh`).
- **SQL statements** are counted from that Postgres's own statement log (`log_statement=all`):
  the statements of one request (the `strapi_rows` reads, the API-token lookup, the
  default-locale read). Desktop and image run the same plan, so the counts are the same.
- Relations (chunk 03) are paused and answer `null` / `[]` without a read, so the deep presets
  are cheaper than they will be (Strapi's home page answer is 32.6 kB; ours 5.2 kB). Media answer
  real file objects (one `file` read per level that has any).

The API has `rate_limit: { per_second: 50, burst: 200 }` per address in every profile (owner,
2026-12-24); measure.mjs paces itself under it (25 ms between runs) and the contract script (90
requests in sequence) stays inside the burst. 260 parallel requests answered 166 × 200 and
94 × 429. **For the Strapi benchmark:** one load generator from one address hits this limit
above 50/s; raise it for that run (or spread the addresses) and say so, else it measures the
limiter.

Budgets (populate-and-performance.md): global ≤ 9 statements (6), home ≤ 32 (24), products ≤ 16
(8), articles ≤ 16 (7); every count follows the populate tree's shape, never the row count (4
pages answer in 31, one page in 24). Time: the `core-*` reads are 3–13 ms p50, global 14–21 ms;
the home page is 46–59 ms p50 with a p95 of 49–74 ms against a 60 ms target (24 sequential
reads of ~1 ms plus shaping in Rhai; Q5's single-statement fallback is the next step if it
matters once relations add their reads). What made it faster: one pass over the place catalogue
per request (`attrs_index`) instead of one per table, and building the populate tree from its
pieces once instead of copying it at every step (the page preset went from 16 ms to 3 ms).

| golden request | status | SQL statements | bytes (image) | p50 desktop ms | p50 image ms | p95 image ms |
|---|---|---|---|---|---|---|
| lp-global-en | 200 | 6 | 2812 | 16.7 | 16.4 | 32.2 |
| lp-global-fr | 200 | 6 | 2773 | 14.4 | 14.3 | 16.8 |
| lp-global-en-draft | 200 | 6 | 2781 | 16.7 | 20.7 | 25.7 |
| lp-pages-homepage-en | 200 | 24 | 5188 | 49.6 | 58.6 | 73.7 |
| lp-pages-homepage-fr | 200 | 24 | 5231 | 51.2 | 45.6 | 49.3 |
| lp-pages-pricing-en | 200 | 16 | 2006 | 46.6 | 37.1 | 55.3 |
| lp-pages-contact-fr-draft | 200 | 22 | 5312 | 50.4 | 47.8 | 54.0 |
| lp-pages-bySlug-faq-en | 200 | 16 | 1798 | 38.2 | 34.6 | 37.2 |
| lp-pages-all-fr | 200 | 31 | 14312 | 69.6 | 66.0 | 72.0 |
| lp-product-page-en | 200 | 5 | 1806 | 20.2 | 24.2 | 33.2 |
| lp-products-en | 200 | 8 | 9522 | 23.5 | 23.1 | 33.3 |
| lp-products-slug-en | 200 | 8 | 2258 | 15.7 | 18.6 | 24.7 |
| lp-products-slug-fr-draft | 200 | 8 | 1735 | 16.5 | 16.8 | 19.7 |
| lp-blog-page-en | 200 | 5 | 1326 | 16.0 | 15.2 | 18.9 |
| lp-articles-locale-en | 200 | 7 | 25073 | 19.7 | 26.2 | 31.6 |
| lp-articles-locale-en-draft | 200 | 7 | 40647 | 20.4 | 30.2 | 33.3 |
| lp-articles-sorted-fr | 200 | 7 | 33762 | 22.0 | 22.7 | 41.6 |
| lp-articles-loader-en | 200 | 7 | 25073 | 16.6 | 20.6 | 24.3 |
| lp-articles-slug-fr | 200 | 7 | 11921 | 14.3 | 23.4 | 29.8 |
| lp-articles-slug-missing | 200 | 1 | 82 | 4.9 | 6.8 | 8.0 |
| lp-redirections | 200 | 1 | 514 | 2.6 | 3.2 | 5.1 |
| lp-article-findOne-en | 200 | 7 | 11861 | 13.3 | 18.2 | 23.2 |
| lp-page-findOne-fr | 200 | 24 | 5168 | 36.2 | 50.8 | 71.1 |
| core-categories-default | 200 | 1 | 1882 | 2.6 | 3.7 | 5.5 |
| core-categories-populate-star | 200 | 2 | 4123 | 6.3 | 9.1 | 13.5 |
| core-categories-fields-sort | 200 | 1 | 685 | 3.3 | 4.9 | 9.6 |
| core-categories-sort-array | 200 | 1 | 702 | 2.5 | 4.3 | 5.5 |
| core-categories-relation-filter | 200 | 1 | 82 | 5.0 | 6.7 | 9.3 |
| core-plans-populate-array | 200 | 2 | 1512 | 6.3 | 9.3 | 11.6 |
| core-plans-populate-object | 200 | 3 | 1787 | 8.2 | 13.0 | 15.5 |
| core-plans-populate-nested-filter | 200 | 2 | 529 | 6.6 | 8.0 | 11.0 |
| core-plans-draft | 200 | 1 | 425 | 3.7 | 7.1 | 10.3 |
| core-plans-locale-all | 200 | 1 | 782 | 3.2 | 4.6 | 5.9 |
| core-plans-populate-localizations | 200 | 2 | 742 | 6.1 | 8.2 | 15.0 |
| core-testimonials-populate-user-image | 200 | 3 | 1661 | 6.9 | 10.3 | 18.5 |
| core-logos-media | 200 | 2 | 1340 | 5.5 | 7.4 | 8.8 |
| core-logos-media-fields | 200 | 2 | 402 | 5.4 | 8.2 | 9.7 |
| core-faqs-page2 | 200 | 1 | 1384 | 2.3 | 3.2 | 5.1 |
| core-faqs-nocount | 200 | 1 | 1372 | 3.0 | 3.7 | 5.5 |
| core-testimonials-offset | 200 | 1 | 785 | 3.0 | 3.7 | 7.3 |
| core-testimonials-limit-all | 200 | 1 | 1597 | 2.9 | 4.1 | 5.4 |
| core-faqs-pagesize-over-max | 200 | 1 | 860 | 2.6 | 3.5 | 4.6 |
| core-faqs-default-limit | 200 | 1 | 1709 | 3.0 | 4.1 | 7.0 |
| core-f-eq-ne | 200 | 1 | 374 | 3.3 | 5.4 | 7.3 |
| core-f-lt-gte | 200 | 1 | 168 | 3.5 | 3.5 | 4.9 |
| core-f-between | 200 | 1 | 168 | 3.4 | 4.2 | 5.5 |
| core-f-in | 200 | 1 | 82 | 3.1 | 5.3 | 7.3 |
| core-f-notIn | 200 | 1 | 374 | 3.5 | 4.6 | 6.9 |
| core-f-contains | 200 | 1 | 82 | 3.2 | 4.1 | 5.4 |
| core-f-containsi | 200 | 1 | 82 | 3.2 | 4.0 | 5.8 |
| core-f-notContainsi | 200 | 1 | 859 | 3.3 | 4.2 | 5.9 |
| core-f-startsWith | 200 | 1 | 180 | 3.2 | 3.3 | 6.0 |
| core-f-endsWithi | 200 | 1 | 82 | 3.7 | 3.7 | 5.4 |
| core-f-eqi | 200 | 1 | 82 | 3.1 | 4.1 | 5.3 |
| core-f-null | 200 | 1 | 82 | 3.2 | 4.1 | 5.3 |
| core-f-notNull | 200 | 1 | 448 | 3.4 | 4.8 | 7.2 |
| core-f-or | 200 | 1 | 222 | 11.6 | 4.5 | 6.0 |
| core-f-and | 200 | 1 | 153 | 9.2 | 4.8 | 6.5 |
| core-f-not | 200 | 1 | 374 | 7.5 | 4.6 | 6.1 |
| core-f-implicit-eq | 200 | 1 | 82 | 6.8 | 4.0 | 5.4 |
| core-f-documentId | 200 | 1 | 151 | 7.0 | 3.9 | 5.7 |
| core-f-unknown-key | 400 | 0 | 176 | 2.4 | 1.8 | 3.2 |
| core-f-bad-operator | 400 | 0 | 174 | 2.4 | 2.0 | 2.7 |
| core-f-component | 200 | 1 | 299 | 10.2 | 4.8 | 8.0 |
| err-unknown-collection | 404 | 0 | 94 | 1.0 | 1.3 | 2.2 |
| err-findOne-missing | 404 | 1 | 94 | 11.2 | 5.7 | 7.5 |
| err-findOne-draft-only-published | 404 | 1 | 94 | 10.7 | 5.5 | 5.9 |
| err-single-missing-locale | 404 | 1 | 94 | 10.8 | 4.9 | 6.7 |
| err-unknown-locale-list | 200 | 1 | 82 | 4.1 | 4.2 | 5.4 |
| err-page-start-mix | 400 | 1 | 145 | 4.0 | 4.3 | 7.2 |
| err-page-zero | 200 | 2 | 3137 | 7.1 | 4.9 | 6.3 |
| err-bad-sort-order | 400 | 1 | 144 | 5.6 | 3.5 | 4.5 |
| err-unknown-sort-field | 400 | 1 | 173 | 5.3 | 3.6 | 4.9 |
| err-unknown-field | 400 | 1 | 175 | 5.3 | 3.5 | 4.4 |
| err-unknown-populate | 400 | 1 | 173 | 7.6 | 4.4 | 5.6 |
| err-bad-status | 200 | 2 | 3137 | 6.9 | 5.5 | 7.3 |
| err-unknown-param | 200 | 2 | 3137 | 6.9 | 6.4 | 9.1 |
| err-public-findOne-not-allowed | 404 | 1 | 94 | 4.2 | 4.3 | 5.7 |
| err-bad-token | 401 | 2 | 119 | 4.5 | 4.9 | 6.1 |
| core-locale-default | 200 | 2 | 411 | 7.4 | 6.5 | 7.4 |
| core-locale-filter-in | 200 | 1 | 1905 | 8.0 | 4.8 | 6.5 |
| core-locale-param-and-filter | 200 | 1 | 527 | 7.8 | 4.0 | 5.7 |
| core-single-fields | 200 | 6 | 2547 | 25.1 | 19.3 | 25.0 |
| core-findOne-fields-populate | 200 | 2 | 429 | 12.5 | 8.7 | 13.2 |
| core-populate-dz-star | 200 | 1 | 159 | 11.8 | 6.7 | 9.1 |
| core-relation-draft-target | 200 | 1 | 239 | 10.6 | 6.8 | 7.6 |
| core-relation-published-target | 200 | 1 | 239 | 10.9 | 4.5 | 5.9 |

## Chunk 03 relations

Measured 2026-12-24, local profile, seed data, Chromium at 1280 px, query log on; desktop
Vantage Nightly. Lists and edit views opened warm by a fresh page load (as Rita Reviewer; the
picker, dialog and saves as Edna, editor), each left 8-10 s. Counts are queries on `contrapi`
for the screen's own tables; every open also has the shell (`locale`, stages, workflow types,
menu dots, To publish pill, `translation_todo`) and the session re-check gets on `people`, as in
the chunks above. "Visible" is page load to the screen's first relation on screen (Playwright).
Scratch: `agents/chunks/03-relations/performance/`.

| screen | queries on open | slowest query | visible | changed |
|---|---|---|---|---|
| Articles list (en, 3 rows) | 1 window (the Categories count is a subquery in it) + 2 counts + a 1-row window + 1 `record_actions` list + 2 `entry_release` windows | 35.6 ms (the window) | not timed; its queries span 230 ms | nothing |
| Categories list (en, 9 rows) | 1 window (Product name and Articles count in it) + 1 count + 1 list; in fr, or when the 1-row window comes first: 1 + 9 one-row windows | 19.3 ms | not timed; its queries span 180 ms (en), 330 ms (fr) | nothing; the one-row windows are FEEDBACK.md "A web list's window is read one row per query" |
| Plans list (en, 4 rows) | 1 count + 1 window (Product name in it) + 1 list | 19.4 ms | 221 ms | nothing |
| Products list (en, 5 rows) | 2 counts + 6 one-row windows + 1 list | 17.9 ms | 323 ms | nothing (the same FEEDBACK.md entry) |
| Article edit view (3 categories) | Categories: **1** `article_category` window by `article_id` (names and documents are dotted columns in it); the rest as chunk 06 (record versions, count, next/previous window, block, SEO, block content) | 61.5 ms (next/previous window) | 746 ms | nothing |
| Category edit view (product + 3 articles) | Articles: 1 `article_category` window (category order) + 1 `article` window by `document_id IN (…)` (each one's status); Product: none (`product.name` rides in the record) | 27.0 ms (`translation_todo`); its own reads 4.5-19.7 ms | 330 ms | nothing |
| Plan edit view | Product: 1 `product` window by `document_id`; perks and CTA as chunk 04 | 37.7 ms (the product window) | 323 ms | nothing |
| Product edit view (2 plans, 0 categories) | Plans: 1 `plan` window, Categories: 1 `category` window (each by `product_document_id`, in `product_position` order) | 29.3 ms (plans) | 326 ms | nothing |
| Homepage edit view (pricing + brands blocks) | as chunk 05: 1 content read per block type; `plans_count` / `logos_count` are subqueries in it; a block's relation list is read only when the block opens | 62.6 ms (next/previous window) | 326 ms | nothing |
| Global (navbar and footer logos) | 1 `logo` window by `document_id` for the logo; navbar, footer, links as chunk 04 | 42.9 ms (the API's first open of `global`) | 218 ms | nothing |
| List popover ("3 categories") | 1 `article_category` window, on open only | 5.1 ms | — | nothing |
| Picker (an article's Categories) | 1 `category` window (candidates, `NOT IN` the linked ones), + 1 per search (debounced) | 12.4 ms | — | nothing |
| Related-entry dialog (a category from an article) | 1 versions window + 1 `record_actions` list + 1 `article_category` window + 1 `product` window + 1 `article` window (statuses) | 23.5 ms | — | nothing |
| Desktop: articles, categories, plans, products | 1 window each (rollups are subqueries in it) | 20.8 / 9.8 / 17.2 / 22.9 ms | — | nothing |
| Desktop: article_category, pricing_block_components, navbar_components | 1 window each | 3.0 / 2.7 / 3.1 ms | — | nothing |
| Idle 60 s: web article edit view + category list, desktop page open | 4 queries in the minute (the 30 s session re-check), 0 on `contrapi` | — | — | — |
| A category write (its `product_position`) with the web products list open | before: 4 `product` windows + 1 count (3 `product` watch events) for `plans_count` / `categories_count`, which no screen shows; after: 0 | — | — | `product` no longer `listen`s to `plan` and `category` (`table/product.yaml`) |
| Save on the web: remove one category from an article (1 link delete), category list, product list and desktop Categories open | 103 queries in 15 s: 51 `category` windows (the list re-read 5 times, each as 10 one-row windows), 19 `article` windows, the write, history; adding it back: 120. The API feed then warned "entity `categories` made 109 background queries in the last minute" | — | — | nothing in the app: FEEDBACK.md "One change re-reads an API collection once per watcher" |

No query per row in any screen: relation columns in lists are subqueries in the list's own
SELECT, every relation field is one read for all its entries, and popovers, pickers and dialogs
read only when opened. Stalls 0 over the desktop pages.

**The background-query warnings.** One write to a listened table (here `article_category`,
which `category` listens to for `articles_count`) re-reads each open API collection of the table
several times: 5 with the desktop's Categories page open (3 `category` watch events), 4 without
it (2), and 0 once the table stopped listening (tried, then put back). Each re-read of a web list
is then 10 one-row windows. Two saves within a minute pass the API's warning. The listens that
remain each feed something on screen: `category` ← `article_category` (Articles count) and
`product` (Product name); `plan` ← `product` (Product name); `article`, `page`, `blog_page`,
`product_page` ← the link tables (their status: `entry_tree_row` holds the links). Dropping them
would trade a burst per save for stale lists, so they stay. `product` ← `plan`, `category` fed
only counts nobody shows, so those two went.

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

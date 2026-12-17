# Lists, the To publish queue, Home and the menu dots learn stages

## What Vantage already does

- `expr:` columns on the content tables filter and sort like stored ones; the API entity's
  `filter` / `sortable` whitelist them (01's `status` works this way).
- Query tables (`entry_queue`, `waiting_by_type`) read SQL with joins, live through
  `postgres.listen`; the editorial rule narrows them for pure authors by `created_by_id`.
- The web's Filters popover (01) builds `where` from the entity's whitelist; `is_null`-style
  conditions are `{ col: { eq: null } }` / `ne`.

## What Strapi does

- List view (`admin/src/routes/content-manager/model/constants.tsx`): two extra columns on types
  with a workflow, **Review stage** (header "review stage"; a coloured dot + name,
  `TableColumns.tsx` `StageColumn`) and **Assignee** (first name + last name, or "-"), both
  sortable (by stage name, by assignee first name), not searchable. Filters: "review stage"
  (`StageFilter.tsx`: a select of the workflow's stages, "Search and select a workflow stage to
  filter") and "assignee" (`AssigneeFilter.tsx`, operators is / is not / is null / is not null).
- Home (`admin/src/components/Widgets.tsx`): widget **Assigned to me** (always last): the
  latest documents assigned to the user (`homepage/services/homepage.ts`), columns title, type,
  status, updated (relative), stage badge, an Edit button; empty "No entries".
- No queue per stage in Strapi; reviewers filter the list by stage.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Sorting the stage column alphabetically by stage name (Reviewed before To do) | sorts by the stage's position in the workflow |
| A reviewer finds work by filtering each type's list by stage, one type at a time | the To publish page gets an "In review" tab across types (Q7) |
| "Assigned to me" lists everything assigned, published or not, with no stage context | Home's "Assigned to you" shows the stage and how long it has been there |

## Our design

### The view and the columns

`entry_review_state` (Postgres view, `entry-stage-and-assignee.md`). Each of the 12 content tables
gets `expr:` columns reading it by `(type, document_id, locale)` of the row (the published row
reads its document's value too; lists show draft rows):

| column | type | label |
|---|---|---|
| `review_stage_id` | int | Review stage |
| `review_stage_name` | string | Review stage name |
| `review_stage_color` | string | Review stage colour |
| `review_stage_position` | int | Review stage order |
| `assignee_id` | string | Assignee |
| `assignee_name` | string | Assignee name |

All NULL for a type without a workflow (assignee too: Strapi hides it then). On every content
entity: `columns` += the six; `filter` += `review_stage_id`, `assignee_id`; `sortable` gets
`review_stage_position` and `assignee_name` (the web sorts the "Review stage" header by position).
`postgres.listen` += `entry_review`, `review_stage`, `review_workflow_type` on each table.
Desktop binders show `review_stage_name` and `assignee_name` with the stage colour as a colour
hint where a type has a workflow (no separate desktop work).

Perf (Phase 7): six subqueries per row on a 25-row page; if the list's budget is broken, the
implementer folds them into one lateral join on the view (one `expr:` per column still, same
subquery shape the planner can share) and measures again. Must stay within 06's list budget.

### Web list (01's ListView)

Wireframe `mockups/list-review-columns.html`. For a type in `review_workflow_types`:

- Columns after Status: **Review stage** (dot in the stage colour + name; "–" never, every entry
  has a stage) and **Assignee** (name, or "–"). Header sorts: stage by position, assignee by name.
- Filters popover: "Review stage" with is / is not and a select of the workflow's stages (from
  `review_stages`); "Assignee" with is / is not / is empty / is not empty and a person picker
  (`assignee_options` without an entry: params optional, then every active person; or "Me" first).
- Quick chip "Assigned to me" beside the search (ours, one click for the most common filter).
- Types without a workflow: unchanged.

### To publish (09's queue): two tabs (Q7)

Wireframe `mockups/to-publish-stages.html`.

- **Ready to publish** (09's queue, default tab): `entry_queue` rows Draft or Modified **and**
  `ready_to_publish = true`. Entries of types without a workflow behave as in 09. A line above
  the table names the rule: "Articles and Pages need the "Reviewed" stage before publishing." New
  column Review stage (dot + name) on workflow types.
- **In review**: draft and modified entries of workflow types **not** ready to publish, in the
  person's readable set, across types; chips per stage of the workflow with counts (To do, In
  progress, Ready to review), "Assigned to me" chip, content-type and locale selects; columns
  Entry, Content type, Locale, Review stage, Assignee, In stage since (relative), Last edited;
  sort: longest in stage first. Row actions: **Move to…** (a menu of `review_options` stages,
  asked when the menu opens, so it lists only the moves this person may make) and Open. Shown to
  everyone with a role (stage roles aren't served, so the web can't tell in advance who may move
  what; an author sees only their own entries here, the rule narrows them). The To publish menu
  entry itself is shown to everyone once a workflow exists, labelled "Review" for people who may
  not publish (they see only the In review tab). Empty state "Nothing is in review."
- Both tabs are live: a move makes the row jump tab.

`entry_queue` gains `review_stage_id`, `review_stage_name`, `review_stage_color`,
`review_stage_position`, `assignee_id`, `assignee_name`, `stage_changed_at`, `ready_to_publish`
(bool; true for types without a workflow) by a left join on `entry_review_state`; `filter` +=
`review_stage_id`, `assignee_id`, `ready_to_publish`; listens to `entry_review`, `review_stage`,
`review_workflow`, `review_workflow_type`.

### Home (09)

Wireframe `mockups/home-assigned.html`.

- New section **Assigned to you** (Strapi's widget, ours placed first because it is someone's
  request to you): `entry_queue` with `assignee_id = me`, any status, newest stage move first, top
  5 + "See all" (→ To publish › In review with "Assigned to me" on). Rows: title, type, locale
  chip, status badge, stage badge, "In Ready to review since 2 days". Shown to everyone; empty
  state "Nothing is assigned to you." (Strapi's "No entries" is ambiguous.)
- "Your drafts" and "Recently edited": a stage badge on rows of workflow types.
- "Waiting to be published": counts and lists only `ready_to_publish` rows; heading unchanged.

### Menu dots (09)

`waiting_by_type` counts only `ready_to_publish` rows for the publishing roles. An author's dot
(their own drafts) is unchanged. No new dot for "in review" (keeps the dot meaning "something for
you to do now").

Q7 (the user, 2026-12-17): the two tabs as above, the page called "Review" for people who
can't publish; wireframes approved (`mockups/*.approved.png`).

## How it is checked

Query tables and views can't be read in scenarios: `run_data_script` as Rita and as Arthur on the
seed (Rita's Ready to publish has no Article that isn't Reviewed; In review lists Arthur's draft at
Ready to review assigned to her); the access tests count `entry_queue` rows per person as in 09.
The web: browser checks of each wireframe state.

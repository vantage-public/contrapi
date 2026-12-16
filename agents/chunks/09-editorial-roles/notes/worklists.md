# Worklists per role (ours): Home, the review queue, the translator's queue, menu dots

## What Vantage already does

- Query tables (`rhai:` over SQL) for worklists, live through `postgres: listen`; served as
  read-only API entities with `filter` and `default_sort`.
- The datasource rules apply to a query table that has the guarded column: `created_by_id` on
  the worklist rows narrows an author's lists with no code of ours (to verify with
  `explain_access`, own-entries.md).
- The web reads them with `@vantage-ui/client` collections; live rows appear and leave.

## What Strapi does

Strapi's Home (`/admin`) has "Hello {firstname}" and widgets: Last edited entries, Last
published entries, Entries (chart), Profile (CM `src/index.ts` 50-106, `services/homepage.ts`).
They list what the person may read, not what waits for them. Those widgets are "Around the
request" (chunks.md); the three worklists below are ours, accepted 2026-12-16.

## Our design

### Data: `entry_queue` (query table) over a view `content_entry`

`tests/schema.sql` gets a view `content_entry` (like 07's `localized_entry`, but all 12 types and
with `created_by_id`, `updated_by_id`): `type, id, document_id, locale, published_at,
updated_at, created_by_id, updated_by_id, label`. `table/entry_queue.yaml` (query table, key
`type:document_id:locale`): one row per list row (the draft row of D&P types, the only row of
the others), columns `type`, `document_id`, `locale`, `title`, `status` (draft / modified /
published; same rule as 06's `status`, generic over the view with the tree from
`entry_tree_row`), `has_draft_and_publish` (bool), `created_by_id`, `updated_by_id`,
`updated_by_name`, `content_updated_at`. Listens to every content, component and block table.
API entity `entry_queue`, read-only, `filter: [type, locale, status, created_by_id,
updated_by_id]`, `default_sort: -content_updated_at`. Perf: 06's `waiting_by_type` needed care
(per-type subqueries, no outer join with `locale`); the implementer measures this one in the
performance phase.

### 1. Home (`/`, the landing page after sign-in)

"Home" first in the main nav (Strapi's place). Heading "Hello Arthur", and under it the
person's roles as a list with the languages after the roles they limit: "Author, Translator
(fr)". Sections by role; a person with several roles gets the **union**, each section once, in
this order (the stored roles decide which sections exist; the rows come from the server):

| order | section | shown for | rows |
|---|---|---|---|
| 1 | **Your drafts** | author | `entry_queue`, `created_by_id = me` (explicit: Theo reads everything), `status in [draft, modified]` |
| 2 | **Waiting to be published** (top 5, "See all" → To publish) | super_admin, editor, reviewer, translator with languages | as the To publish queue, in the person's languages where their publishing roles are limited |
| 3 | **Translations to do** (top 5, "See all" → Translations) | translator | `translation_todo`, their languages, state not `up_to_date` |
| 4 | **Recently edited** (top 10) | author, editor, super_admin, translator | `entry_queue`, `updated_by_id = me`, newest first |

Reviewer-only: section 2 alone. Theo (author + translator fr): 1, 2 (French), 3, 4.

Rows: content type, entry title (the list's title field), locale chip, status badge (06's
colours), "Edited 3 days ago by Edna Editor", click opens the edit view. Empty states per
section ("No drafts. Entries you create and haven't published show here." / "Nothing waiting
to be published."). Wireframe: `mockups/home.html`.

### 2. Review queue (`/content-manager/review`, "To publish" in the CM left menu)

For people who may publish in some language (`content::may_publish`): super admins, editors,
reviewers and translators with languages (Q6). `entry_queue` with `has_draft_and_publish =
true` and `status in [draft, modified]`, limited to the languages the person may publish in
(`may_publish_locale` over the configured locales: a translator `[fr]` sees French only, with
the line "Your languages: French (fr)"; Theo the same; an editor without languages, all).
A row the person may not publish never shows (the web filters by `locale in [...]`; the
server's `$actions` and the body refuse anyway). Columns: Content type, Entry, Locale,
Status, Last edited (relative, with who), Created by. Filters: content type, locale,
Draft / Modified chips. Sort: oldest edit first ("waiting longest", Q12). Row actions from
`$actions`: Publish (the 06 confirm with validation), Open. Bulk: select and Publish (06's bulk
dialog). Live: a row leaves when published. Empty state "Nothing is waiting to be published".
Strapi CE has no such screen (its "review" is the paid Review Workflows, chunk 12, which
replaces "waiting" with stages: this queue is the place 12 extends, not a stage of its own).
Wireframe: `mockups/review-queue.html`.

### 3. Translator's queue (07's Translations page)

`/content-manager/translations` as approved in 07 (`07-translations/mockups/worklist.html`):
for a person with languages, the tabs are only theirs ("French (fr)" alone); the header line
says "Your languages: French (fr)". No new wireframe. A translator lands on Home, whose
"Translations to do" links here.

### 4. Menu dots: "waiting for you" (01's decision)

The amber dot next to a content type means:

| role | the dot counts |
|---|---|
| editor, super_admin, reviewer | entries of the type waiting to be published (today's `waiting_by_type`), in the person's languages if limited |
| author (Q7, decided) | their own entries of the type in draft or modified (`waiting_by_type` gains the `created_by_id` grain; the web filters `created_by_id = me`, the rule narrows it for pure authors anyway) |
| translator | the type's translations to do in their languages (`translation_todo`, state missing / not_translated / outdated) plus French entries waiting to be published |

Several roles: the dot is amber if any count is above zero; the tooltip lists each non-zero
count on its own line ("2 of your drafts", "4 translations to do", "1 French entry waiting to be
published"). The menu's "To publish" and "Translations" entries carry their totals as pills
(07's pill), shown only to the roles they serve.

## Anti-patterns

- Strapi's home widgets list what you can read, not what waits for you; ours lists the work.
- A worklist filtered only in the screen for access: ours is narrowed by the rules (authors) and
  filtered for convenience (languages).

## How it is checked

Query-table rows can't be read in scenarios (07 note): the implementer checks `entry_queue`
with `run_data_script` as each seeded person (`session`), against the seed: Arthur's drafts =
"(Draft) 5 Reasons Why Your Content Needs to Go Orbital" (en); the review queue for Rita = that
entry plus whatever the demo editing made modified; Fran's todo = French only.
`scenarios/access/entry_queue.yaml` counts rows per person.

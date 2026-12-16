# Publish: one atomic action, the published row updated in place

How publishing copies a draft (with its component and block trees) over the published row, how
that write gets past the "published version can't be edited" rule without any client being able
to do the same, who may publish, and which field rules wait for publishing. Unpublish and discard
are in `unpublish-discard.md`, the list's bulk actions in `bulk.md`, the status in `status.md`,
the screens in `web.md`. Scenarios: `tests/scenarios/draft-publish.yaml`.

## What Vantage already does

- All-or-nothing writes over several tables: `atomic: true` on a `kind: script` action. Nothing to
  build beyond the action body.
- Every write the action makes runs the same table hooks as a client's save (`hook:` on the 7
  content tables and every component/block table): field rules, owner rule, published-row rule.
  The action adds no second copy of the rules.
- "What is running" as an unforgeable fact: a rule's `exceptions: { type: action, name: … }`
  claim is set by Vantage from the action being run; YAML, Rhai and API clients can't add one
  (`vantage-queries/references/multi-tenant.md`, "Which claim a build carries").
- Which columns a client may write: the API entity's `writable:` (`publishing`, `published_at`
  are never in it).
- Live updates: `notify: true`; the published row's write notifies `<table>_changed`, so open
  lists re-read their rows (and the draft's computed `status`, `status.md`).
- Who is signed in and their role: `session.role`, `session.user_id`; the desktop's own session
  is `role: super_admin`.

## What the user sees in Strapi

Edit view of a draft & publish type, right column: **Publish** (primary) under **Save**;
disabled when the entry is Published and the form is clean, on the Published tab, while cloning,
and without the publish permission. Tooltip "Ctrl / Cmd + Shift + Enter to publish". With a dirty
form, Publish saves and publishes in one request. Field errors appear under the fields with the
toast "There are validation errors in your document. Please fix them before saving." On success
the badge turns **Published** and the Information box's Published line updates. The relation
warning dialog ("This entry is related to N draft entries…", **Publish without relations**) is
03's (below).

Not used in the browser this round: the reference admin shows the register screen and we don't
register (Q6 lists the screens to confirm).

## What the original's code does

- `content-manager/server/src/controllers/collection-types.ts:publish`: permission
  `plugin::content-manager.explorer.publish` (`permission-checker.ts`: publish and unpublish share
  it; discard uses `explorer.update`); in one transaction updates the draft from the request body
  (when the user may update) and calls `documentManager.publish`.
- `core/src/services/document-service/repository.ts:publish`: reads the drafts of the document
  (deep-populated), **deletes the old published rows** (`entries.delete`, which deletes their
  components), creates new published rows from the drafts (`entries.publish`), then re-points
  relations that targeted the old published ids (`unidirectionalRelations`,
  `bidirectionalRelations`, `selfReferentialRelations`, `inverseMorphRelations` sync).
- `entity-validator`: the new row is validated as published (`isDraft: false`): `required`,
  `minLength`, `unique` uid among published rows of the locale (`validation.md` of 02).
- `first-published-at.ts`: stamps `firstPublishedAt` on the draft on first publish, only with the
  experimental flag `features.future.experimental_firstPublishedAt` (off in LaunchPad: the
  reference `articles` table has no such column). Q3.
- Default roles (`admin/server/src/services/role.ts:createRolesIfNoneExist`): Editor gets every
  content-type action; **Author gets the same minus `explorer.publish`**, each with the
  `admin::is-creator` condition. So authors can't publish or unpublish, even their own entries;
  they may discard changes on their own entries (update permission).

## What the database shows (reference Postgres, read-only)

- `articles` for document `oqtq05m9iz4bryv5ryjf5wz2`: en draft id 2 (`updated_at`
  2026-02-20 00:00:05.093) and en published **id 11** (`updated_at` the same .093,
  `published_at` .108); fr draft 5, published 10. The en published row was re-created at the last
  publish (a new id, higher than every other row): publishing deletes and inserts.
- `plans` document `dnz7ts4ymiwdmvemtbebn4k6`: draft 4 / published 7 (en), draft 8 / published
  **13** (fr, republished 2026-02-17). `plans_cmps` for row 13 points at perks 82-90, fresh copies;
  row 8's are 51-59. The published copy's components are new rows each publish.
- The published row carries the draft's `updated_at` exactly, `published_at` = the moment of
  publishing, and the draft's `created_at` / `created_by_id`.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Publish deletes the published row and inserts a new one (new id every publish), then repairs every relation that pointed at the old id | The published row is **updated in place**: same id, so nothing that points at it needs repairing (03's links, the web's open records, live subscriptions) |
| Component rows of the published copy deleted and re-created through a polymorphic join table | The published row's trees are replaced by copies of the draft's trees through real parent columns (04/05), inside the same transaction |
| "Can't edit the published version" exists only as the admin's missing UI; the API's `status: 'published'` writes it | A table hook refuses every writer (desktop included) unless the row is open for publishing; only the publish action can open it |
| Publish and the form's validation are two copies of the rules (yup in the browser, entity-validator on the server) | One set of rules in `lib/content.rhai`, run by the hooks; the web shows the refusal (02's rule) |
| `firstPublishedAt` stamped on the draft, then `updatedAt` patched back so the draft doesn't read Modified | Not built (Q3) |

## How publish gets past the published-row rule: the choice

Today (02, 04, 05) the hooks refuse any write to a published row and to any component or block
under one ("The published version can't be edited; edit the draft and publish it"), for every
writer, desktop included; the entry row has a loophole: an update that moves `published_at` is
let through. Publish must rewrite the published row and replace its trees. Options weighed:

| | how publish passes | can a client forge it? | desktop | verdict |
|---|---|---|---|---|
| A. Keep "published_at moves" (02) | the entry row's write moves `published_at` | no over the API (`writable:`), but nothing marks the component writes: a component hook can't tell publish from a client | still refused | **doesn't cover trees** |
| B. Move the rule to rule scripts with `exceptions: [publish_entries]` (03/04's recommendation) | the action claim lifts the rule | no (Vantage sets claims) | **the desktop's full access skips rule scripts**: the desktop and MCP-as-desktop could edit published rows, breaking 04/05's `nested-under-published-row`, `published-zone` and 02's `hook-guards`; a rule script can't walk from a link to its entry, so every one of 32 component tables would need a stored "I'm published" flag | rejected |
| C. `session.set("publishing", …)` in the action, the hook reads `session.publishing` | a session field | **yes**: the field is stored on the session row, so the same person's other sockets see it while the run lasts; refused on the desktop's own session | n/a | rejected |
| **D. A flag on the entry row, set first and cleared last inside the atomic action** | the hooks let writes under an entry through while its row has `publishing = true` | no: (1) `publishing` is never in an API `writable:`; (2) a table rule refuses any write that changes it unless the build carries the `publish_entries` action claim, for an editor or super admin; (3) the flag is only ever `true` inside the publish transaction: committed rows always have `false`, so no other connection ever reads it set (Postgres read committed) | the hooks still refuse the desktop; the desktop could set the flag by hand (full access skips the rule): accepted as an admin power, Q4 | **chosen** |

D keeps the hooks as the single place that says what may be written (every writer, every
surface), adds one column per content table, and gives chunk 03's link tables the same rule for
free (a link under an entry row is writable while that row is open for publishing).

## Our design

### Columns (7 draft & publish tables: article, global, page, plan, product, redirection, testimonial)

- `publishing` bool, `NOT NULL DEFAULT false`, label "Being published". Not in any API
  `columns:` or `writable:`; not shown on desktop pages (`columns:` of the binder leave it out).
- Table rule (the table's own `invariants:`, in each of the 7 table files):

  ```yaml
  invariants:
    publishing:
      script: |
        table.before_save(|record, stored| {
          let was = if stored == () { false } else { stored.publishing == true };
          if (record.publishing == true) != was { throw "Only publishing opens the published version"; }
        });
      exceptions:
        # publish_entries opens the published row for its own transaction (notes/publish.md)
        - { type: action, name: publish_entries, when: 'session.role == "super_admin" || session.role == "editor"' }
  ```

  Implementer checks: a table's own rule loads on the `contrapi` datasource although
  `admin_session` lives there (the load refuses only datasource-level `invariants:` there); the
  rule runs in scenario tests (`client-cannot-open-published` proves it).

### Hook rules (lib/content.rhai; messages binding)

`content::validate` (entry tables), replacing 02's "must also move `published_at`" loophole:

1. D&P type, update, `stored.published_at == ()` and `record.published_at != ()`, or the
   reverse → `Only publishing changes what is published` (a draft never becomes the published
   row, nor the reverse; publish writes the other row).
2. D&P type, update of a row with `stored.published_at != ()`: allowed only when
   `record.publishing == true || stored.publishing == true` (opening, writing while open,
   closing); otherwise `The published version can't be edited; edit the draft and publish it`.
3. 02's identity, owner and field rules as now. On a published row (`record.published_at !=
   ()`), also: every `uid` field unique among the **published** rows of the locale, other
   documents → `Slug "orbit" is already used by another published article in English`
   (`published_uid_taken(t, type, field, locale, value, document_id)`; 02's validation table,
   "slug unique among published rows … on publish"). Plain schema backs it: partial unique index
   `<type>_slug_published` on `(locale, slug) WHERE published_at IS NOT NULL` for article, page,
   product (`locale` NULL-safe as 01's draft index; the product slug is per locale like every
   LaunchPad field, corrected by 07).

`content::entry_refusal` (component and block hooks, 04 rule 4): refuse under a published entry
row only when `entry.row.publishing != true`. Same message.

Inserts of a published row (first publish) need nothing new from the hooks: clients can't
insert (`deny: insert` on the entities), and the rule above refuses `publishing: true` on any
insert outside the action. (A desktop insert of a published row stays possible, as today.)

### `lib/content.rhai` additions (names binding)

- `title_field(t)`: the type's main field: article `title`, blog_page `heading`, category
  `name`, faq `question`, global `admin_title`, logo `company`, page `slug`, plan `name`,
  product_page `heading`, product `name`, redirection `source`, testimonial `text`.
- `entry_label(t, row)`: that field's value, or `Untitled`.
- `published_uid_taken(...)` (above).
- `publish_problem(h, t, draft)`: the first rule a draft breaks **as published**, or `()`:
  `check(t, draft with published_at set)`, the published-slug rule, then
  `component_check(k, row, false)` for every row of `component_tree(h, t, draft.id)`. The same
  functions the hooks call; nothing restated. Used by `publish_entries` (to refuse before writing
  and to name the entry) and `check_publish` (`bulk.md`).
- `copy_tree(h, parent_type, from_id, to_id, keep_stamps)`: 04's `copy_components` with one
  more argument; `keep_stamps: true` also copies each row's `updated_at` (publish, discard: the
  copies must carry the source's stamps so `status` compares equal, `status.md`).
  `copy_components(h, t, from, to)` stays as `copy_tree(h, t, from, to, false)` for clone_entry.
  05's `copy_columns` applies to both.
- `delete_tree(h, tree)`: deletes the rows of a collected `component_tree`, children first, each
  only if still there (Postgres cascades may have removed it); returns the count. `delete_entries`
  may switch to it (same loop it has now).

### `action/publish_entries.yaml` (new; `kind: script`, `atomic: true`, label "Publish", icon `Send`)

One action for the edit view (one document) and the list (several), as `delete_entries` is.

- params: `type` (string), `document_ids` (array), `locale` (string, required on localized
  types); returns `published: int`, `components: int`.
- Body, in this order, nothing written before step 5:
  1. role: not the desktop and `session.role` not `super_admin` / `editor` →
     `fail("You may not publish entries")` (Strapi's Author has no publish).
  2. `content::is_type(type)` else `fail("Unknown content type")`;
     `!has_draft_and_publish(type)` → `fail(type_name(type) + " has no draft & publish")`.
  3. ids empty → `fail("Pick the entries to publish")`; more than 100 →
     `fail("Publish at most 100 entries at once")`; localized type without locale →
     `fail("Name the locale to publish")`.
  4. per document: the draft row (document, locale, `published_at` NULL); missing →
     `fail("An entry to publish no longer exists")`; then `publish_problem(h, type, draft)`;
     the first problem fails the whole call: with one document `fail(problem)` (the message
     starts with the field label, so the edit view puts it under the field, 02's rule); with
     several `fail(entry_label + ": " + problem)` ("Orbit (draft): Description is required").
  5. per document, in the given order:
     - `rec` = the draft's `fields(type)` values, `updated_at` = draft's, `published_at` =
       `now()`, `publishing: true`, `updated_by_id` = `session.user_id` when the session has one
       (so the published row's `updated_by` is **who published**: the edit view's "Published …
       by Sam", ours; Strapi records nobody);
     - published row exists → `patch(pub.id, rec)`; else `insert(rec + document_id, locale,
       created_at, created_by_id from the draft)`;
     - old published tree: `delete_tree(h, component_tree(h, type, pub.id))` (the row is open,
       so the component hooks let it through);
     - `copy_tree(h, type, draft.id, pub.id, true)`;
     - `patch(pub.id, #{ publishing: false })`.
  6. return `#{ published: n, components: copied rows }`.
- The draft row is not written: its `status` changes because its published sibling did
  (`status.md`).
- Relations (03, paused; build nothing now): the draft's link rows are copied onto the published
  row the same way, in step 5 between the tree copy and closing (03's consistency.md: article
  categories with the same positions; plan/category `product_document_id` is a column and comes
  with `rec`); the link tables' hooks get the same "open for publishing" rule. Strapi's
  "relations not published" confirm is 03's (below).

### Who may publish, and how it is enforced

| who | publish / unpublish | discard changes | how |
|---|---|---|---|
| Super Admin, desktop | any entry | any | role check in the actions; the rule's exception `when:` |
| Editor | any entry | any | same |
| Author | **no** (own entries neither) | own entries only | `fail("You may not publish entries")` / `…unpublish…` first; the flag rule's `when:` refuses an author even if a body forgot the check; discard uses `content::may_change` (owner) |

Chunk 09 moves the role lists into its roles YAML; the action keeps calling one `lib` check
(`may_publish(role)`), not a copied list.

### Required fields only on publish (02's rule, checked)

`content::check(type, record)` already skips `required` and `min_length` when
`has_draft_and_publish(type) && record.published_at == ()`; publish writes a row with
`published_at` set, so they apply then. Components: `component_check(k, row, draft)` with
`draft` = the entry row is a draft; the copies land under the published row, so they are checked
as published. Max length, whole numbers, enums, rich text and slug characters hold on drafts too.
This matches 02 `validation.md` and 04 `storage.md` rule 6; the new piece is the published-slug
rule above. Types without D&P check everything on every save (unchanged).

### API (`api/admin.yaml`)

`actions:` add `publish_entries`, `unpublish_entries`, `discard_draft`, `check_publish`.
Entities unchanged except: `publishing` never listed; D&P entities keep `published_at` readable,
not writable.

### What 02's spec and tests say that changes

- 02 `save-and-create.md` "an update of a row whose stored `published_at` is set must also move
  `published_at`": replaced by rule 2 above.
- `tests/scenarios/edit-entries.yaml` `hook-guards`, step "Publishing (a new published_at) may
  write the published row once the entry is complete" (desktop, `patch(2, #{ …, published_at:
  now() })`): fails under rule 2 (no flag). Not 04/05's, so left for the implementer: replace it
  with the same patch plus `publishing: true` (the desktop's full access skips the flag rule),
  then a closing `patch(2, #{ publishing: false })`, or drop it (publish is covered in
  `draft-publish.yaml`).

## How it is checked

- Writes and refusals: `tests/scenarios/draft-publish.yaml` (`publish`, `whole-tree`,
  `required-on-publish`, `published-slug-taken`, `client-cannot-open-published`, the author
  what-ifs) and 04's `publish-carries-components`, `publish-requires-component-fields`.
- Over the API: a client `patch({ publishing: true })` and `patch({ published_at: … })` on
  `articles` refused (`writable:`); `invoke publish_entries` as an author refused with "You may
  not publish entries"; `api_status` clean.
- Live: two browser tabs on the article list; publishing in one turns the badge Published in the
  other without a reload.

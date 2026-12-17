# An entry's stage and assignee: per document × locale

Where the stage and the assignee of an entry live, how the draft and published rows share them,
how they are moved and changed, and the edit view's "Review Workflows" panel. Who may move what:
`stage-permissions.md`. Publishing: `required-stage-to-publish.md`.

## What Vantage already does

- All-or-nothing writes with the body's own checks: `kind: script` actions with `atomic: true`;
  `fail("…")` reaches the web whole (`vantage-actions`).
- The editorial rule (09, `datasource/contrapi.yaml` `invariants.locale`) already narrows reads
  for pure authors and checks writes by language on any table with `locale` and `created_by_id`:
  `entry_review` joins its list and gets both for free; reviewers get an action exception, as for
  `publish_entries`.
- Computed list columns: `expr:` columns over SQL, filterable and sortable like stored ones
  (`vantage-queries/references/columns.md`), live through `postgres.listen`.
- A typed result for the web: `returns:` on a script action (`vantage-faq` script-results).
- Live updates: the move writes `entry_review`; lists listening to it re-read their rows.

## What Strapi does

- `register.ts` `extendReviewWorkflowContentTypes`: every visible content type gets two hidden
  one-to-one relations, `strapi_stage` → stage and `strapi_assignee` → admin user, each through a
  join table (`<table>_strapi_stage_lnk`, `<table>_strapi_assignee_lnk`), "to persist data when
  downgrading to CE".
- They sit on **rows**, but every write goes through `strapi.documents(uid).update({ documentId,
  locale })`, i.e. the **draft row of one locale**. So the stage is per document × locale: the
  French version can be in To do while the English one is Reviewed. Publishing copies the draft's
  relations, so the published row carries a copy of the stage as it was at publish; nothing reads
  it (the edit view hides the panel on the Published tab: `useIsReviewWorkflowVisible`).
- `document-service-middleware.ts`:
  - `assignStageOnCreate`: a create, a clone, or an update that creates a new locale gets the
    workflow's **first** stage when none is given.
  - `handleStageOnUpdate`: only when the update carries a stage; emits the webhook event
    `review-workflows.updateEntryStage` with `from` / `to` (`history-webhook-notifications.md`).
    An ordinary content save **does not** touch the stage: no reset when content changes, none on
    publish, unpublish or discard.
- `controllers/stages.ts` `updateEntity` (PUT `/content-manager/:kind/:model/:id/stage?locale=`):
  loads the entry **without a read-permission check**, checks "may move out of the current stage"
  and "may move into the target", that the type has a workflow ("Review workflows is not activated
  on Content Type …") and the stage belongs to it; errors "Forbidden stage transition" (403).
  `services/stages.ts` `updateEntity` then puts `updated_at` back with raw SQL so the entry
  doesn't read **Modified**.
- `listAvailableStages` (GET `…/stages`): read permission checked; returns the stages other than
  the current one that the user may move to, empty when they may not leave the current one, with
  `meta: { stageCount, workflowCount, canTransition }`.
- `controllers/assignees.ts` + `services/assignees.ts`: changing the assignee needs "may move out
  of the current stage" ("Stage transition permission is required"); the user must exist
  ("Selected user does not exist"); `null` clears; `updated_at` restored the same way; audit
  event `entry.assignee.update` (Enterprise audit logs). "TODO: check if user has update
  permission on the entity" in the source: anyone with the stage permission may reassign.
- `plugins/i18n/server/src/services/fill-from-locale.ts` leaves `strapi_stage` and
  `strapi_assignee` out of "fill in from another locale"; content history leaves them out too
  (`content-manager/server/src/history/constants.ts`).
- Edit view (`admin/src/routes/content-manager/model/id/components/`): side panel "Review
  Workflows" (`Panel.tsx`) with **Review stage** (`StageSelect.tsx`: a select of coloured
  stages, the current one shown; disabled when no move is possible, with hints "Save this entry to
  set a review stage.", "This workflow has only one stage. Add stages to move entries between
  them.", "You do not have permission to change the review stage."; toasts "Review stage
  updated." / "Could not update the review stage.") and **Assignee** (`AssigneeSelect.tsx`: a
  searchable combobox of admin users by first name, last name, username, email, 10 at a time with
  "load more", a clear button "Clear assignee", toast "Assignee updated."; hidden without
  `admin::users.read`). Hidden on the Published tab and for types without a workflow. The
  preview header shows both compact.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Two join tables per content type for to-one values, kept "for downgrades" | one table, `entry_review`, keyed by type × document × locale |
| Stage stored on rows, so the published row carries a stale copy | stored once per document × locale; the published row has none |
| Moving the stage writes the content row, then restores `updated_at` behind the ORM's back so the status isn't Modified | the content rows aren't written: the status can't change |
| Every row of a type rewritten when the type joins a workflow | no row means "the first stage" |
| `updateEntity` loads the entry without a read check: anyone with the stage permission moves any entry they know the id of; an assignee can be anyone, even someone who can't open it | the rule narrows the read (authors see their own) and checks the language; the assignee must be able to open the entry (Q6) |
| "Forbidden stage transition" for every refusal | the message names what is missing (`stage-permissions.md`) |

## Our design

### Table `entry_review` (`contrapi`, `tests/schema.sql`)

| column | type | meaning |
|---|---|---|
| `id` | text PK | `<type>:<document_id>:<locale or "">`, from `content::review_key(t, document_id, locale)` (the same key as `entry_queue.key`) |
| `type` | text NOT NULL | content type key |
| `document_id` | text NOT NULL | |
| `locale` | text NULL | NULL on logo and redirection, like their rows |
| `stage_id` | int NULL → `review_stage` ON DELETE SET NULL | the stage; read only through `review_state` (below) |
| `assignee_id` | text NULL → `admin_name` (has_one `assignee`) | |
| `created_by_id` | text NULL | the entry's creator, copied from its draft row when the row is made: the editorial rule's owner column (09 Q3's stamp, same meaning as on component rows) |
| `stage_changed_at` | timestamp NULL | shown as "In Ready to review since 2 days" and sorts the In review queue |
| `stage_changed_by_id` | text NULL → `admin_name` (has_one `stage_changed_by`) | shown as "moved by Rita": a display fact like `updated_by_id`, not the audit trail (that is `review_log`) |

`UNIQUE (type, document_id, locale)` NULLS NOT DISTINCT (Postgres 15+; else the id is the key).
API entity: none (the lists read it through computed columns; the panel through `review_options`).
`log_changes: { into: review_log }`.

**Draft and published rows share it.** It belongs to the document's version in one language,
not to a row. Publish, unpublish and discard don't touch it (Strapi's behaviour); the stage
keeps its value after publishing, and a content save never moves it back (Q1, the user
2026-12-17: no reset, like Strapi).

**No row means the first stage.** `content::review_state(h, t, document_id, locale)` (the one
place in Rhai) returns `#{ workflow, stages, stage, required_stage, ready_to_publish, assignee_id,
row }`:

1. The type's workflow (`review_workflow_type`), else `#{ workflow: () }`: no review.
2. Its stages ordered by `position`.
3. `stage`: the row's `stage_id` when that stage is one of the workflow's stages; otherwise
   (no row, NULL, or a stage of a workflow the type has left) the first stage.
4. `ready_to_publish`: no required stage, or `stage.id == required_stage.id`.

This replaces Strapi's writes at create, clone, new locale and type assignment: a new entry,
clone, translation, a desktop Add, an imported row are all in the first stage with nothing
written. Consequence (accepted): reordering stages on the desktop moves entries that were never
moved along with the first stage.

The lists read the same rule from a Postgres view `entry_review_state` (`tests/schema.sql`, beside
`content_entry`): one row per `content_entry` list row with `type, document_id, locale,
created_by_id, workflow_id, stage_id, stage_name, stage_color, stage_position, required_stage_id,
ready_to_publish, assignee_id, assignee_name, stage_changed_at`. Scenarios can't read SQL, so
`review_state` is what the actions use; keep both in step (the same arrangement as 06's status).

### Who changes them

Only two actions write `entry_review`. Clients can't: no entity serves it.

`move_stage` (`kind: script`, `atomic: true`, label "Move to stage", icon `ArrowRightLeft`):
params `type`, `document_id`, `locale` (required on localized types), `stage_id` (int); returns
`stage_id: int`, `stage_name: string`. Body, nothing written before the last step:

1. `content::is_type(type)` else `Unknown content type`.
2. `review_state` has no workflow → `Articles have no review workflow` (new
   `content::type_label(t)`: the menu's names, Articles, Categories, FAQ, Logos, Pages, Plans,
   Products, Redirection, Testimonials, /blog, /products, Global; `type_name` returns the key
   for most types).
3. The draft row of the document × locale (`content::draft_row`, read through the rule: an author
   finds only their own) missing → `An entry to move no longer exists`.
4. `stage_id` not one of the workflow's stages → `That stage isn't in the "Default" workflow`.
5. Same as the current stage → return it, write nothing.
6. Not the desktop: `stage-permissions.md` checks, in order: language, out of the current stage,
   into the target.
7. Upsert `entry_review` (id from `review_key`): `stage_id`, `stage_changed_at = now()`,
   `stage_changed_by_id = session.user_id` (`()` on the desktop), and on insert `type`,
   `document_id`, `locale`, `created_by_id` from the draft row.

`assign_entry` (`kind: script`, `atomic: true`, label "Assign", icon `UserRound`): params `type`,
`document_id`, `locale`, `assignee_id` (string, `required: false`: empty clears); returns
`assignee_id: string` (`required: false`), `assignee_name: string` (`required: false`). Steps
1-3 as above, then:

4. Not the desktop: the language check, and "may move out of the current stage" (Strapi's rule:
   who may move the entry may reassign it) → `You may not change the assignee while the entry is in "Ready to review"`.
5. `assignee_id` set: the person exists and is active (`admin_user.active`), else
   `Pick someone to assign` (unknown) / `Gina Gone is switched off; pick someone else`; and may
   open the entry (`content::may_read_entry_as(roles, user_id, draft)`: any role but author reads
   all; a pure author only their own; Q6) else
   `Ann Author can't open this entry; pick someone who can`.
6. Same as now → nothing written. Else upsert `assignee_id` (no stage fields touched).

Both run with the editorial rule; reviewers (who write nothing else) get exceptions on the `locale`
rule beside `publish_entries`:

```yaml
- { type: action, name: move_stage, when: 'session.roles.contains("reviewer")' }
- { type: action, name: assign_entry, when: 'session.roles.contains("reviewer")' }
```

and `entry_review` joins the rule's `owned` list (reads narrowed for pure authors by
`created_by_id`, writes checked by language and owner for everyone else). The body's checks are
what hold for reviewers.

### What the web asks: `review_options` and `assignee_options`

`review_options` (`kind: script`, read only, label "Review stage options"): params `type`,
`document_id`, `locale`; returns

| field | |
|---|---|
| `has_workflow` (bool), `workflow_name` | |
| `stage_id`, `stage_name`, `stage_color` | the current stage (first stage when no row) |
| `allowed_stage_ids` (array) | stages this person may move the entry to now: empty when they may not leave the current one; the desktop gets every other stage |
| `hint` (string, optional) | why `allowed_stage_ids` is empty: `This workflow has only one stage. Add stages to move entries between them.` / `You may not move entries out of "Ready to review"` / `You may not change the review stage of entries in English (en)` |
| `required_stage_name` (optional), `ready_to_publish` (bool) | for the Publish button (`required-stage-to-publish.md`) |
| `assignee_id`, `assignee_name` (optional), `may_assign` (bool) | |
| `stage_changed_at`, `stage_changed_by_name` (optional) | "In Ready to review since 2 days · moved by Arthur Author" |

Called on opening the edit view, on switching locale, and after a move or an assignment. The
stage list itself (names, colours) comes from the `review_stages` entity (live).

`assignee_options` (read only): params `type`, `document_id`, `locale`, `search` (optional);
returns `people: array` of `#{ id, name, roles }` (roles as "Editor, Reviewer"): active people who
may open the entry, name contains `search` (case-insensitive), ordered by name, at most 20 (the
combobox asks again as the person types; no "load more"). People aren't served as an entity (09).

### The edit view (web): the Review Workflows panel

Wireframe `mockups/edit-view-review-panel.html`. In the right column under the Entry panel (06),
for a type with a workflow, on the Draft tab only:

- **Review stage**: a select showing the current stage as a coloured dot and name; the options are
  the current stage (disabled, "current") and `allowed_stage_ids` in `position` order. Picking one
  runs `move_stage`; toast "Review stage updated."; a refusal shows under the field (06's inline
  error), the select returns to the stored stage. Disabled with the hint when the list is empty.
  Under it, muted: "In Ready to review since 2 days · moved by Arthur Author" (nothing when never
  moved).
- **Assignee**: combobox over `assignee_options` (search as you type), the current person shown,
  a clear button "Clear assignee"; disabled with "You may not change the assignee while the entry
  is in …" when `may_assign` is false. Toast "Assignee updated."
- A new entry or a locale not created yet: the panel shows "Save this entry to set a review
  stage." and no controls (Strapi's words).
- The form being dirty doesn't matter: a move writes nothing of the form (Strapi the same).
- Keyboard (01's ⌘K / shortcuts): none new; the select is reachable by Tab.
- Hidden on the Published tab and for types without a workflow.

### What other actions do with `entry_review`

| action | |
|---|---|
| `create_entry`, `clone_entry`, `create_translation`, desktop Add | nothing: first stage (Strapi assigns it explicitly) |
| `save_filled_translation` (fill from locale) | nothing: the stage and assignee are the target's (Strapi leaves them out too) |
| `publish_entries`, `unpublish_entries`, `discard_draft` | nothing (Q1) |
| `delete_entries` | deletes the `entry_review` rows of the pairs it deletes (one locale, or every locale), in its transaction, after the rows |
| `delete_locale` (desktop) | deletes `entry_review` rows of that locale (its content rows go with it, 07) |
| `retire_role` (09, desktop) | also deletes the retired role's `review_stage_role` rows |

## How it is checked

- Scenarios (`scenarios/review-workflows.yaml`): `author-moves-own-entry` (and its what-ifs),
  `per-locale`, `assign`, `delete-takes-review-rows`, `no-reset-on-edit`, `type-without-workflow`,
  `stage-must-belong`, `desktop-not-restricted`.
- Reads per person (an author sees only their own `entry_review` rows; Theo's French ones are
  readable but the English of others' not writable): access tests `tests/access/entry_review.yaml`,
  captured and reviewed with the user like 09's.
- The `entry_review_state` view against `review_state`: `run_data_script` as Rita on the seed:
  the demo row reads Ready to review, every other Article and Page row To do.
- The panel: web check with Arthur (own draft: may move To do → In progress → Ready to review,
  then the select is disabled with the hint) and Rita.

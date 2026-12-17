# Workflows and stages: tables configured on the desktop

Strapi's Settings › Review Workflows (list of workflows, the workflow page with its stages,
colours, role permissions, content types and "Required stage for publishing") becomes four
tables edited on the desktop. No web screen (decision: stages and roles are YAML/desktop data;
the desktop admin is the only one who configures).

## What Vantage already does

- Desktop binder pages over each table give list, add, edit, delete, search; relation tabs show
  a workflow's stages and types read-only. Nothing to build but the page files.
- Table `hook:` scripts refuse bad rows for every writer (desktop included): names, colours, one
  workflow per type, "the required stage is one of the workflow's stages"
  (`vantage-queries/references/hooks.md`).
- "Can't delete while used": `before_delete` counts and throws (`vantage-faq`,
  delete-while-used); the move-then-delete is an `atomic: true` action.
- Plain schema keeps what it can: `UNIQUE (workflow_id, name)`, foreign keys, the type as the
  primary key of `review_workflow_type`.
- Live: `notify: true` on the `contrapi` datasource; the web's stage list and the content lists
  pick up a renamed or recoloured stage without a reload.
- The audit of who changed the configuration: `log_changes` into `review_log`
  (`history-webhook-notifications.md`).

## What Strapi does

- `plugin::review-workflows.workflow` (`strapi_workflows`): `name` (required, unique: checked in
  `services/workflows.ts` `assertWorkflowNameIsUnique`, "A workflow with this name already
  exists."), `stages` (one-to-many, ordered by `strapi_workflows_stages_workflow_lnk.workflow_stage_ord`),
  `stageRequiredToPublish` (one-to-one to a stage, optional), `contentTypes` (a **JSON array** of
  content-type uids, searched with `$jsonSupersetOf` / `$contains`).
- `plugin::review-workflows.workflow-stage` (`strapi_workflows_stages`): `name`, `color`
  (default `#4945FF`), `workflow`, `permissions` (many-to-many to `admin_permissions`, action
  `admin::review-workflows.stage.transition` with `actionParameters: { from: <stageId> }` or
  `{ to: <stageId> }`): `stage-permissions.md`.
- `services/validation.ts`: at least one stage ("A workflow must have at least one stage."), stage
  names unique within a workflow ("Stage names must be unique."), licence limits (200 workflows,
  200 stages; Enterprise plans fewer).
- A content type belongs to **one** workflow. Assigning it to another removes it from the first
  (`workflow-content-types.ts` `transferContentTypes`) and sets **every row** of the type (draft
  and published) to the new workflow's first stage (`stages.ts` `updateEntitiesStage`). Removing
  a type deletes all its stage links (`deleteAllEntitiesStage`); assignees stay.
- Deleting stages in the editor moves their entries to the nearest previous surviving stage, else
  the next (`stages.ts` `replaceStages`, `findNearestMatchingStage`); the save asks "All entries
  assigned to deleted stages will be moved to the previous stage. Are you sure you want to save?"
- The last workflow can't be deleted ("Can not delete the last workflow").
- First boot creates "Default" with To do, Ready to review, In progress, Reviewed
  (`constants/default-stages.json`), no content types, no required stage, no permissions.
- Settings screen (`admin/src/routes/settings/id.tsx`, `components/Stages.tsx`,
  `WorkflowAttributes.tsx`): Workflow name, Associated to (content types, grouped Collection
  Types / Single Types), "Required stage for publishing" with the hint "Entries can only be
  published from this stage.", stage cards with Stage name, Color, "Roles that can move entries
  to this stage", "Roles that can move entries out of this stage", "Apply to all stages",
  Duplicate stage, Delete, drag to reorder, Add stage (a new stage has no roles: only Super Admins
  may move entries to or from it).

## What the database shows (reference Postgres, read only)

`strapi_workflows`: one row, `Default`, `content_types = []`. `strapi_workflows_stages` 1-4 with
the workflow link order **To do (#4945FF), Ready to review (#9736E8), In progress (#EE5E52),
Reviewed (#328048)**: the JSON's order, not "To do, In progress, Ready to review, Reviewed" as
one would read them (Q2). `strapi_workflows_stages_permissions_lnk` and
`strapi_workflows_stage_required_to_publish_lnk` are empty; no `*_strapi_stage_lnk` or
`*_strapi_assignee_lnk` tables exist (the free edition never extends the content types).

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| A workflow's content types as a JSON array searched with `$contains`; "edge cases can happen" where a type is in two workflows (`workflow-content-types.ts`) | `review_workflow_type` keyed by the type: one workflow per type by the primary key |
| Stage permissions as rows of the general permission table with `actionParameters.from/to`, diffed and re-registered on every save | `review_stage_role (stage_id, direction, role)`: plain link rows, roles from the YAML enum |
| Order kept in a separate link table's float column | `review_stage.position` |
| Assigning a type rewrites the stage link of every row (draft **and** published) with raw SQL | no rows written: an entry with no `entry_review` row is in the first stage (`entry-stage-and-assignee.md`) |
| Deleting the required stage silently drops "required to publish" (the one-to-one link goes) | refused: pick another required stage first |
| The last workflow can't be deleted (the settings UI needs one) | any workflow can go once no type uses it |
| Licence limits on workflows and stages | none |

## Our design

### Tables (`contrapi` datasource, `tests/schema.sql`)

| table | columns | notes |
|---|---|---|
| `review_workflow` | `id` int auto, `name` text NOT NULL UNIQUE (title, searchable), `required_stage_id` int NULL → `review_stage` (has_one `required_stage`), `created_at`, `updated_at` | has_many `stages` (`review_stage.workflow_id`), `types` (`review_workflow_type.workflow_id`) |
| `review_stage` | `id` int auto, `workflow_id` int NOT NULL → `review_workflow` ON DELETE CASCADE, `name` text NOT NULL (title), `color` text NOT NULL DEFAULT `'#4945FF'`, `position` int NOT NULL; `UNIQUE (workflow_id, name)` | has_many `roles` (`review_stage_role.stage_id`); default sort `position` |
| `review_stage_role` | `id` text `<stage_id>:<direction>:<role>` (link-table id from the triple), `stage_id` int → `review_stage` ON DELETE CASCADE, `direction` enum `to` / `from` (labels "May move entries here" / "May move entries out"), `role` enum = `admin_user_role.role`'s five values | `stage-permissions.md` |
| `review_workflow_type` | `type` text PRIMARY KEY (id, enum of the 12 content types, label from `content::type_name`), `workflow_id` int NOT NULL → `review_workflow` | "Associated to" |

None has a `locale` column, so the editorial rule doesn't touch them; none is served to the web
except read-only (below). Labels: "Review workflow", "Review stage", "Stage role", "Content type
in a workflow".

### Hooks (messages binding; `lib/content.rhai` `review_*` helpers)

- `review_workflow` `validate`: name required, at most 255 characters (`Name is required`,
  `Name can not be longer than 255 characters`, Strapi's words); another workflow with the name →
  `A workflow with this name already exists` (the UNIQUE index backs it); `required_stage_id` set
  and not a stage of this workflow → `The stage required to publish must be one of this workflow's stages`.
  `before_delete`: types still assigned → `"Default" is used by Articles, Pages; remove them from it first`.
  Its stages and their roles go by `ON DELETE CASCADE`.
- `review_stage` `normalise`: trim the name; colour upper-cased. `validate`: name required, ≤255,
  unique in the workflow (`Stage names must be unique`), colour `#RRGGBB`
  (`Color must be a hex colour such as #4945FF`), `workflow_id` can't change after insert
  (`A stage can't move to another workflow`). `before_delete`: the workflow's only stage →
  `A workflow must have at least one stage`; the workflow's required stage →
  `"Reviewed" is required to publish in "Default"; choose another required stage first`;
  entries on it (`entry_review` rows with this `stage_id`) →
  `2 entries are in "Ready to review"; use Delete stage to move them to the previous stage`
  (one: `1 entry is in "Ready to review"; use Delete stage to move it to the previous stage`).
  Type names in messages come from `content::type_label` (entry-stage-and-assignee.md).
- `review_stage_role` `normalise`: the id from the triple. `validate`: role and direction in their
  enums (the enum refuses).
- `review_workflow_type` `validate`: `content::is_type(type)` else `Unknown content type`.

### Desktop actions

- `delete_stage` (`kind: script`, `table: review_stage`, row action, `atomic: true`, label
  "Delete stage", icon `Trash2`, confirm first through `delete_stage_confirm` (`kind: confirm`,
  title "Delete stage", description "Entries in ${row.name} move to the previous stage.")):
  checks the hook's first two refusals itself, then patches every `entry_review` row on the stage
  to the nearest earlier stage by `position` (else the next), then deletes the stage. Returns
  `#{ moved: n }`. Not served to the web.
- No action for assigning types: the binder's Add / Edit / Delete on `review_workflow_type`.
  Moving a type to another workflow is an edit of its `workflow_id`; its entries then read the new
  workflow's first stage (their old `entry_review.stage_id` no longer belongs, below) and keep
  their assignees. Removing it: its entries have no stage; rows stay, ignored, and come back to
  life only if the stage's workflow is assigned to the type again (accepted: no data loss, nothing
  shown meanwhile).
- "Apply to all stages" and "Duplicate stage" aren't rebuilt: the binder's Add with the role rows
  is enough for a desktop admin (Q4 offers the seed instead).

### Desktop pages (plain binders, menu group "Review workflows")

`page/review_workflows.yaml` (binder over `review_workflow`: name, required stage name, stage
count rollup, types joined; tabs Stages, Content types), `page/review_stages.yaml` (binder over
`review_stage`: workflow, position, name, colour swatch (`color:` hint), row action Delete stage;
tab Roles), `page/review_stage_roles.yaml`, `page/review_workflow_types.yaml`,
`page/review_history.yaml` (`history-webhook-notifications.md`).

### Served to the web (read only, `api/admin.yaml`)

- `review_stages`: `observe: review_stage`, `deny: [insert, update, delete]`, columns
  `[workflow_id, name, color, position]`, filter `[workflow_id]`, default sort `position`,
  `api: { load: instant }`: badges, the stage filter's options, the queue's chips.
- `review_workflow_types`: `observe: review_workflow_type`, read-only, columns
  `[workflow_id, workflow.name, workflow.required_stage_id]`, `api: { load: instant }`: which
  types show the stage column, filter and panel. Role rows are not served (09: people and roles
  aren't).

### Seed (`seed/`)

`review_workflow.json` (Default), `review_stage.json` (Q2: logical order, Strapi's colours by
name), `review_stage_role.json` (Q4's proposal), `review_workflow_type.json` (Q3: Article and
Page, required stage Reviewed), `entry_review.json` (one demo row: Arthur's "(Draft) 5 Reasons…"
in Ready to review, assigned to Rita, for Home and the queue).

## How it is checked

- Hook refusals and `delete_stage`: scenarios `stage-delete-moves-entries`,
  `stage-delete-refusals`, `type-moved-to-another-workflow` (`scenarios/review-workflows.yaml`).
- Pages: `ui_navigate` each desktop page; `run_data_script` reads of the seed.
- Not in access tests: none of these tables has a `locale` column; they are desktop-written and
  served read-only (`deny:`), checked with the API smoke script.

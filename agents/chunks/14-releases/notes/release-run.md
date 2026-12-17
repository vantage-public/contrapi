# Release now: the run

## What Vantage already does

- `atomic { … } rollback (e) { … }` in a `kind: script` body: every write of the block lands
  together or not at all; the arm runs after the rollback, outside the transaction, so it can
  record the failure (`vantage-actions/references/action-kinds.md`, "atomic"). This is
  Strapi's savepoint and its `fail()` recording in one construct.
- Postgres locks a written row until the transaction ends: the `epoch` check
  (action-kinds.md, "Two editors of one record") is the release lock Strapi builds with
  `SELECT … FOR UPDATE` (`utils/transactions.ts` `lockRelease`).
- Publish and unpublish themselves: 06/07's `publish_entries`, `unpublish_entries` and
  `check_publish` with their `lib/content.rhai` helpers (`locale_pairs`, `draft_row`,
  `published_row`, `publish_problem`, `copy_tree`, `delete_tree`, `component_tree`). Nothing
  of the publish itself is rebuilt.
- `fail("…")` reaches the web whole; the run's answer is typed with `returns:`.

## Constraint found: an atomic body can't call another action

`actions.x()` inside `atomic` (block or `atomic: true` body) throws "actions can't be called
inside atomic" (action-kinds.md, "Refused inside a block"). `publish_entries` and
`unpublish_entries` are `atomic: true` and take **one type** at a time, so a release that spans
article + plan + page can't be "one call per type" and still be all or nothing.

Design: move the write loops of `publish_entries` and `unpublish_entries` into
`lib/content.rhai` (the bodies keep their checks and call the lib):

```rhai
// The writes of one publish (publish_entries' loop body today): the draft and its trees over
// the published row, `publishing` held open. Returns the components copied.
fn publish_draft(h, t, draft, user_id) { … }
// The writes of one unpublish: the published row and its trees; () when it isn't published.
fn unpublish_version(h, t, document_id, locale) { … }
```

`publish_entries`, `unpublish_entries` and `release_publish` then all write through the same
two functions; the behaviour of 06/07 doesn't change (their scenarios must stay green).

The `publishing` rule's exception names the action (`table/<7 types>.yaml` `invariants.
publishing.exceptions`, and the editorial rule's exceptions in `datasource/contrapi.yaml`
for reviewers and translators). Add `release_publish` beside `publish_entries` /
`unpublish_entries` in all of them, with the same `when:`.

## What Strapi does

`server/src/services/release-run.ts` `runLocked`, `services/release.ts` `publish`:

1. Lock the release; refuse if it already ran ("Release already published").
2. Actions in run order: content types in relation-dependency order (`utils/publish-order.ts`,
   a relation's target before its source), within a type publishes before unpublishes, each in
   the order added.
3. Check every publish action's draft first ("a publish that fails validation halfway can
   already have removed the entry's published version").
4. Blocked (`isReleaseBlocked`): a **manual** run is refused with the first entry's error and
   writes nothing but the checked validities; a **scheduled** run freezes as `failed` (every
   other entry `skipped_held` in `all_or_nothing`).
5. `all_or_nothing`: one savepoint for all entries; the first error rolls back all, the entry
   that failed gets `skipped_invalid` / `skipped_error`, the rest `skipped_held`, the release
   freezes `failed`. `allow_partial`: one savepoint per entry; failures are skipped, the rest
   go out; `done` when nothing skipped, `partial` otherwise, `failed` when everything skipped.
6. An unpublish of an entry already unpublished counts as released; of an entry deleted since,
   "Entry not found" (skipped).
7. Record each entry's outcome and the release's `status`, `releasedAt`, totals. Then the
   `releases.publish` webhook, telemetry and the audit event.
8. Messages (admin `translations/en.json`): "Release was published successfully.", "Released
   {released} of {total} entries, {skipped} skipped", "Nothing was released: {error}",
   "Nothing was released, held back by {entry} and N other entries: {error}"; refused:
   "This release is empty." / "Some entries aren't ready. This release only publishes when
   every entry is ready." / "Nothing in this release is ready to publish."

## Anti-patterns

| Strapi | ours |
|---|---|
| A run that rolls back records nothing about which entry broke it unless it wraps everything in hand-made savepoints and "run conflict" detection (`isRunConflict`, ~60 lines) | one `atomic` block; its `rollback (e)` arm writes the failure with the entry's sentence |
| A manual run refused for a blocked release still writes the checked validities | a refused manual run writes nothing; the detail page reads readiness live |
| Error reasons stripped of row contents after the fact | `fail()` sentences we write ourselves, naming the entry and the field, never a database error |

## Our design: `release_publish`

`action/release_publish.yaml`, `kind: script`, **not** `atomic: true` (its body holds the
block, so the arm can record a failure), `label: Publish`, `icon: Send`.

- `params: { release_id: { type: int } }`. (Postponed with scheduling: a `trigger` param,
  `scheduled` only from `release_due_run`.)
- `returns: { state: { type: string }, published: { type: int }, unpublished: { type: int },
  skipped: { type: int }, message: { type: string } }`.
- Listed in the API's `actions:` (the web's Publish button on the release page).

Body, in order:

1. Load the release; unknown → `fail("This release no longer exists")`; `state != "planned"`
   → `fail("This release has already run")`.
2. Rights (rights.md): the caller must be allowed to publish **every** entry's
   language (`content::may_publish_locale`); else `fail("You may not publish entries in
   English (en)")`, the same sentence as `publish_entries`. Desktop skips (README decision).
3. Empty → `fail("This release is empty")`. (Postponed: a scheduled empty release freezes
   `done`.)
4. Read the actions in run order: by `content::types()` order, publishes before unpublishes
   within a type, then by id. Relation-dependency order arrives with chunk 03 (paused): until
   then no relation can make the order matter.
5. Check (no writes): each publish action's draft through `content::publish_problem`; a gone
   entry is "This entry no longer exists"; unpublish actions are ready unless gone.
6. Blocked (Strapi's rule, model.md):
   - by hand (the only trigger built) → `fail(first problem)`, worded "{entry title} ({locale}): {problem}" as
     `check_publish`/`pair_problem` already does; writes nothing;
   - scheduled (**postponed**) → freeze (one `atomic` block): `state: failed`, outcomes `skipped_invalid` with
     the sentence for the bad ones, `skipped_held` for the rest (`all_or_nothing`), totals,
     `released_at`.
7. Run:
   - `all_or_nothing`: one `atomic { … } rollback (e) { … }` block. First write: the release
     row's `epoch` (`epoch = read + 1`, then re-read: a second concurrent run waits on the row
     lock, then sees `state != "planned"` and fails "This release has already run"). Then each
     action through `content::publish_draft` / `unpublish_version`, then the outcomes
     (`published` / `unpublished`), entry titles, totals, `state: done`, `released_at`.
     The arm (outside the transaction): `state: failed`, the entry being written gets
     `skipped_error` with `reason` = the error's sentence, the others `skipped_held`.
   - `allow_partial` (Q2): one `atomic` block per action (publish + its outcome), the arm
     marking that entry `skipped_error`; then one block for totals and `state`
     (`done` / `partial` / `failed` when everything skipped). Not-ready entries are skipped
     before (`skipped_invalid`) without a block.
8. Published rows' `updated_by_id`: the caller. (Postponed: scheduled → `scheduled_by_id`.)
9. Answer `#{ state, published, unpublished, skipped, message }` with Strapi's sentences:
   "Release was published successfully." / "Released 3 of 4 entries, 1 skipped" / "Nothing was
   released: {error}".

### Limits

- The atomic block has 30 s, fixed. `publish_entries` already publishes 100 entries with their
  trees in one block; a release is capped at **100 entries** (`add_to_release` refuses the
  101st: "A release holds at most 100 entries"), Q8.
- The 30 s cap and `concurrency` mean two releases never interleave on the desktop; on the
  server the workflow runs one at a time (`concurrency: 1`).

### Desktop

The release binder (`page/releases.yaml`) gets an inline row entry "Publish now" whose body is
`actions.release_publish(#{ release_id: row.id })`, shown while `row.state == "planned"`. The
desktop run skips the rights check only; every data check still applies.

## Scenario

`scenarios/releases.yaml`: `release-now` (all or nothing, mixed types and an unpublish),
`release-now-blocked` (refused with the entry's reason, nothing written),
`release-now-run-fails` (a write fails mid-run: rolled back, frozen `failed`, outcomes),
`release-partial` (allow partial), `release-twice` (second run refused).

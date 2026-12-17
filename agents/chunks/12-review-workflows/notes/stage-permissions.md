# Who may move an entry to which stage

## What Vantage already does

- Roles are the session's `roles` list (09); a decision "may this person run this action on this
  row" is the action body's (`vantage-queries/references/roles.md`, "which actions a role may
  run"). The data the decision reads (which role may enter or leave which stage) is a desktop
  table, `review_stage_role`.
- Languages: the editorial rule already refuses a write to `entry_review` outside the person's
  languages (editor, translator) and to another author's entry; the body says it first, in words.
- The desktop's own session is never restricted (agents/README.md): `session.is_desktop()` skips
  these checks; data checks (stage in the workflow, entry exists) still hold.
- What the web shows per entry comes from the server (`review_options.allowed_stage_ids`), as 09's
  `record_actions` does for buttons: an API row action's `when:` can't read the session
  (FEEDBACK.md), and it couldn't express "to which stage" anyway.

## What Strapi does

- One permission action, `admin::review-workflows.stage.transition` ("Change stage", section
  internal), registered per role per stage with `actionParameters.from = <stage>` ("Roles that can
  move entries out of this stage") or `.to = <stage>` ("Roles that can move entries to this
  stage") (`services/stage-permissions.ts`).
- `can(action, fromStage)`: Super Admin always; else the user's ability. `canTransitionToStage`:
  Super Admin always; else any of the user's roles has a `to` permission on the target. A user's
  roles add up.
- A move needs both. Changing the assignee needs `from` on the current stage only.
- A new stage has no roles: only Super Admins may move entries to or out of it. Upgrading to a
  version with stage permissions gave every role every stage, both ways (migrations
  `set-stages-roles.ts`, `setup-stage-transfer-to-roles.ts`).
- Not checked: whether the user may read or update the entry (`updateEntity`), nor its locale.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Stage moves ignore content permissions and locales: an Author with the permission moves anyone's entry by id; a French translator moves English entries | the move reads the entry through the editorial rule and checks the language like publishing does (Q5) |
| One message for every refusal: "Forbidden stage transition" | it names the stage or the language |
| A stage nobody was given is a trap only Super Admins get out of, with no warning | same rule (familiar), but the stages page shows each stage's roles in its grid, and `review_options.hint` says which stage blocks |

## Our design

### The rights (union over the person's roles, 09's rule)

```rhai
// lib/content.rhai (names binding)
// Roles that may move entries into / out of a stage: review_stage_role rows, direction "to"/"from".
fn stage_roles(h, stage_id, direction) { … }               // array of role names
fn may_enter_stage(h, session, stage_id) {                 // Super Admin always
    has(session, "super_admin") || stage_roles(h, stage_id, "to").some(|r| has(session, r))
}
fn may_leave_stage(h, session, stage_id) {
    has(session, "super_admin") || stage_roles(h, stage_id, "from").some(|r| has(session, r))
}
// Languages, as for publishing: translators only theirs; editors and reviewers within theirs
// when they have any; authors any (ownership is the rule's); Super Admin any.
fn may_review_locale(session, locale) {
    has(session, "super_admin") || has(session, "author")
      || ((has(session, "editor") || has(session, "reviewer")) && lang_ok(session, locale))
      || translator_lang(session, locale)
}
```

A subtlety of the union: a person whose role that may move the stage differs from the role that
covers the language (Theo: author everywhere + translator for French; "Reviewed" lets only
editors and reviewers in) is judged per check, not per role: Theo may move his own English entry
out of To do (author), and nobody's entry into Reviewed. Accepted: the same as Strapi's abilities,
which add up per permission.

**Fixed 2026-12-17 (security, branch `fix-review-rights`):** the sketch above let the author
right short-circuit the language check, and since `move_stage` / `assign_entry` lift the
editorial rule for reviewers, an author who also reviews French could move someone else's
English entry. Now (lib/content.rhai): `review_roles(session, draft, locale)` keeps only the
roles that apply to this entry, each with its own check (author only on the caller's own draft,
`created_by_id`; editor / reviewer `lang_ok`; translator `translator_lang`; Super Admin always);
`may_review_locale(session, draft, locale)` is "some role applies", and the stage checks
(`may_leave_stage` / `may_enter_stage`) add up over those roles only (`review_session`).
`review_refusal(h, session, state, draft, locale, verb)` takes the draft. Theo's example above
still holds. Scenarios: `author-reviewer-fr-on-others-english`, `author-reviewer-fr-on-own-english`.

### Checks in `move_stage` (order and messages binding)

1. `!may_review_locale(session, locale)` →
   `You may not change the review stage of entries in English (en)` (`content::locale_name`).
2. `!may_leave_stage(h, session, current)` → `You may not move entries out of "Ready to review"`.
3. `!may_enter_stage(h, session, target)` → `You may not move entries to "Reviewed"`.

`assign_entry`: 1 and 2 (with 2's message
`You may not change the assignee while the entry is in "Ready to review"`).

`review_options.allowed_stage_ids`: `[]` when 1 or 2 fails (with that message as `hint`), else
every other stage of the workflow passing 3. The desktop: every other stage.

### The seed (Q4, accepted by the user 2026-12-17)

| stage (position) | may move entries here (`to`) | may move entries out (`from`) |
|---|---|---|
| To do (1) | author, editor | author, editor, translator |
| In progress (2) | author, editor, translator, reviewer | author, editor, translator |
| Ready to review (3) | author, editor, translator, reviewer | editor, reviewer |
| Reviewed (4) | editor, reviewer | editor, reviewer |

Super Admin is never listed: always allowed. What it gives: authors and translators take their
work from To do to Ready to review and then can't touch it; reviewers send it back to In progress
or on to Reviewed; editors do anything. With Reviewed required to publish (Q3), an author can't
get an entry published without a reviewer or an editor, and a reviewer can't publish what nobody
marked ready… unless they move it themselves (they may enter Ready to review): intended, a
reviewer may review on their own initiative.

### Where the decision is not

- Not in the editorial rule: a rule script can't read `review_stage_role` (another table, not a
  relation of the row). The rule keeps its job (language, owner); the body decides stages.
- Not in a `when:` on the actions: the web asks `review_options`.

## How it is checked

Scenarios: `author-moves-own-entry` with `author-cant-move-back-from-ready` and
`author-cant-skip-to-reviewed`, `reviewer-reviews-and-publishes`, `translator-languages`,
`desktop-not-restricted`, `assign` (the `from` rule for assignees).

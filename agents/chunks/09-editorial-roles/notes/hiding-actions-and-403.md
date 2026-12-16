# Hiding what a role can't do, and the 403 state

## What Vantage already does

- An API entity's `row_actions` entries (`{ use: <action>, label, when }`) are checked per
  record: each record carries `$actions`, the keys whose `when:` holds for this session and row,
  and the server refuses an invoke where it doesn't (`` `<label>` isn't available for this
  record ``). `/v1/schema` lists them. (`vantage-api/references/api-yaml.md`, "Actions".)
  A `when:` sees `session` and `row`, can't `import`. The action file's own `when:` is used when
  the entry has none, so one `when:` per action file serves all 12 entities.
- A key also listed under the API's `actions:` still runs bare (bulk, no `when:`): the body's
  own check is the gate there.
- Refused reads and writes reach the client as `rejected` with `code: forbidden`, `rule`,
  `reason`; a record the session can't see is `no record` / missing.

## What Strapi does

`content-manager/admin/src/features/DocumentRBAC.tsx` computes `canCreate`, `canRead`,
`canUpdate`, `canDelete`, `canPublish` and the field lists from the user's permissions, per
document when a condition applies (`requiresEntity`). Buttons the user can't use are hidden or
disabled; the fields they can't update are read-only. A page whose read permission fails shows
`Page.NoPermissions` (`admin/src/components/PageHelpers.tsx` 94-110): an empty-state picture
and "You don't have the permissions to access that content"
(`app.components.EmptyStateLayout.content-permissions`). The left menu leaves out the types the
user can't read.

## Our design

### `$actions` per record

Each content entity in `api/admin.yaml` gets `row_actions` for the per-record actions the edit
view and the list's row menu show. The `when:` lives in each action file (once), written from
the rights table (roles-and-rights.md), as a union over `session.roles` (any role that allows
it); `row` is the record:

| action (entry key) | label | `when:` (any of) |
|---|---|---|
| `publish_entries` | Publish | super_admin; editor or reviewer with `lang_ok(row.locale)`; translator with `row.locale` in `session.locales` |
| `unpublish_entries` | Unpublish | same |
| `discard_draft` | Discard changes | super_admin; editor with `lang_ok`; author when `row.created_by_id == session.user_id`; translator in its languages |
| `delete_entries` | Delete | super_admin; editor with `lang_ok`; author on own rows (the "all languages" choice then asks to confirm others' versions, own-entries.md) |
| `clone_entry` | Duplicate | super_admin, editor, author (the clone is theirs) |
| `create_translation` | Create a translation | super_admin; editor; author on own rows; translator (target language checked in the body) |
| `save_entry` (marker, below) | Save | the rule's `may_write`, inline |

Written inline (no import), e.g. for Publish:

```rhai
session.roles.contains("super_admin")
  || ((session.roles.contains("editor") || session.roles.contains("reviewer"))
      && (row.locale == () || session.locales.len() == 0 || session.locales.contains(row.locale)))
  || (session.roles.contains("translator") && row.locale != () && session.locales.contains(row.locale))
```

(`when:` is one expression. Verify each gate compiles: one that doesn't stays closed silently.)

The bodies accept `row` when invoked per record (`ids = [row.id]`, the type from the entity)
and `args` when invoked bare (bulk); both paths keep the body's rights check.

**Edit.** Saving is a patch on the entity (`writable:`), not an action, so nothing puts "may
edit" in `$actions`. Recommended: a `save_entry` row-action entry whose body is a no-op
returning the record, there only so `$actions` says whether this person may edit this row; the
form is read-only without it, with the reason in a banner ("Reviewers publish entries; they
don't change them" / "You may change only your languages: French (fr)"). The rule refuses the
patch regardless. (Q10, decided: the implementer adds it if needed.)

### The web

- `mayPublish()` and the localStorage role go for per-record decisions; the edit view and the
  list read `$actions`. The stored `roles` and `locales` (arrays, from `sign_in`'s result)
  shape only navigation: which home sections and menu entries exist, and the line under the
  greeting ("Author, Translator (fr)": the role names joined, the languages after the roles they
  limit).
- Hidden, not disabled, when none of the person's roles has the action (an author sees no Publish button);
  disabled with a tooltip when it is the record's state (published already, wrong tab), as 06
  built it.
- Bulk bar: Publish and Unpublish appear only for roles that may publish; a bulk run over rows
  the person may not change fails whole (06: all or nothing), naming the first refused entry.
- Strapi greys the menu types a role can't read; every role reads every type here, so the menu
  is the same for everyone (with its role-specific dots, worklists.md).

### The 403 state

Shown in place of the page when:

1. the entry in the URL doesn't reach the session (`no record`: an author opening another's
   entry, or a deleted one): title "You don't have the permissions to access that content"
   (Strapi's words), a line "It may belong to someone else, or it was deleted.", a button
   "Back to the list" and a link "Home". (Strapi tells "not found" and "not allowed" apart; a
   rule-hidden row looks the same as a missing one to us; decided Q8: one message, it doesn't
   reveal what exists.)
2. the person has no role the rules know (they read nothing): the same title, the line "Your
   account has no role yet. Ask an administrator to give you one.", and "Sign out".
3. A write refusal is not a 403: it shows inline where 02 shows save errors, with the reason.

Messages are plain sentences. Never show the `rule` field of a refusal, a rule or table name,
or a raw error to the person (the `reason` texts in own-entries.md are written for them); rule
names belong in the logs and `explain_access`.

Wireframe: `mockups/review-queue.html`, state 4.

## Anti-patterns

- Strapi computes the abilities twice (server and `DocumentRBAC`) from the same permission rows.
- Our own: Publish shown or hidden from a role in localStorage that the server never confirms.

## How it is checked

- `$actions` per person: `run_data_script` / web probe as each seeded person (Arthur sees no
  `publish_entries`; `discard_draft` only on his own; Rita sees `publish_entries`, no
  `save_entry`; Theo sees `publish_entries` on French rows only, `save_entry` on his English
  testimonial and on French rows). The access tests' `action:` operation covers table
  actions; these API entries are checked through the API (`vantage-faq` api-entity-tests).
- The 403 state: open `/content-manager/collection-types/article/<Edna's document>` signed in
  as Arthur (web check, not a scenario).

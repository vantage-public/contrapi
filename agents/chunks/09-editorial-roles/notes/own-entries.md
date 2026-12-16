# The editorial rule: own entries, languages, roles (one datasource rule)

Revised 2026-12-16: several roles per person (Q2), so read and write rights are a **union**; Q3
taken (components carry their entry's owner and locale); Q9 (authors delete every version).

## What Vantage already does

- A datasource rule `script:` keyed on a column guards every table that has that column:
  `table.where(..)` narrows reads and confines writes, `before_insert/update/save/delete` add
  write checks (`vantage-queries/references/multi-tenant.md`, "Rule scripts"; `roles.md` §3-4).
- It applies inside action bodies, relation tabs, MCP and the API. Hooks still see every row.
- Several rules on one table all apply (AND). So "may write if any of my roles may" must be one
  script: two rules (an owner rule and a language rule) would let an Author + Translator (fr)
  change only rows that are both his and French.
- `exceptions:` lift a rule for a named action, with `when:` naming who; the body then checks
  access itself with explicit queries (multi-tenant.md, "A role, or an exception").
- The desktop's own session skips it (full access).
- Refusal text reaches the web (`rejected`, `code: forbidden`, `reason`).

## What Strapi does

`admin::is-creator` (`admin/server/src/config/admin-conditions.ts`) → `createdBy.id = <me>` on
every Author permission, read included (`services/role.ts` 361-365); i18n adds
`locale IN (locales)` per permission (`plugins/i18n/server/src/services/permissions/engine.ts`).
A user's roles add up: one ability from all their permissions. Each locale row and the
draft/published rows have their own `created_by_id`.

## Today (01-07)

`content::may_change(role, user_id, rows)` in `validate`, `entry_refusal` and six bodies;
`may_write_locale` → `true`. Reads never narrowed.

## Our design

### Where the rule sits

Keyed on `locale`: the one column every guarded table has (the 12 content tables, `locale`
NULL on logo and redirection; the component and block tables after Q3; `translation`; the
worklist query tables). On `datasource/contrapi.yaml`:

```yaml
invariants:
  locale:
    script: |
      // Editorial rights (notes/roles-and-rights.md, "The roles"): the UNION of the person's
      // roles. Reads: everyone reads every row, except a person whose only reading role is
      // author, who reads the rows they created. Writes: allowed if any role allows it.
      let content = [ /* the 12 content tables */ ];
      let parts   = [ /* the 31 component tables and block */ ];
      let worklists = ["entry_queue", "waiting_by_type", "translation_todo", "localized_entry"];
      let other   = ["translation"];
      if !(content + parts + worklists + other).contains(table_name) {
        throw `table ${table_name} has a locale this rule doesn't know; list it here or give it its own rule`;
      }
      let owned = content + parts + ["entry_queue", "waiting_by_type", "translation_todo"];  // tables with created_by_id
      let roles = session.roles;
      let mine = session.locales;
      let me = session.user_id;
      let admin = roles.contains("super_admin");
      let editor = roles.contains("editor");
      let author = roles.contains("author");
      let reviewer = roles.contains("reviewer");
      let translator = roles.contains("translator");

      // Reads
      let reads_all = admin || editor || reviewer || translator;
      if !reads_all && owned.contains(table_name) {
        if author { table.where("created_by_id", me); } else { table.where("created_by_id", "-"); }
      }

      // Writes: one test per row, the union of the roles
      let lang_ok = |loc| loc == () || mine.len() == 0 || mine.contains(loc);
      let may_write = |row| {
        if admin { return true; }
        if editor && lang_ok.call(row.locale) { return true; }
        if author && (!owned.contains(table_name) || row.created_by_id == me) { return true; }
        if translator && row.locale != () && mine.contains(row.locale) { return true; }
        false
      };
      let may_delete = |row| {
        if admin { return true; }
        if editor && lang_ok.call(row.locale) { return true; }
        if author && (!owned.contains(table_name) || row.created_by_id == me) { return true; }
        false
      };
      // The message for a refused row: the first that applies.
      let why = |row| {
        if roles.len() == 0 { return "Your account has no role; ask an administrator"; }
        if translator && !author && !editor && !admin && mine.len() == 0 { return "You have no languages assigned; ask an administrator"; }
        if reviewer && !author && !editor && !admin && !translator { return "Reviewers publish entries; they don't change them"; }
        if author && translator { return "You may only change your own entries, or entries in your languages"; }
        if author { return "You may only change your own entries"; }
        if row.locale == () { return "You may not change this entry"; }
        `You may not change entries in ${row.locale}`
      };
      table.before_save(|record, stored| {
        if !may_write.call(record) || (stored != () && !may_write.call(stored)) { throw why.call(record); }
      });
      table.before_delete(|id, row| if !may_delete.call(row) { throw why.call(row) });
    exceptions:
      # Reviewers change nothing, but publish_entries / unpublish_entries write the published
      # row and its tree for them; the body checks may_publish_locale for every language.
      - { type: action, name: publish_entries, when: 'session.roles.contains("reviewer")' }
      - { type: action, name: unpublish_entries, when: 'session.roles.contains("reviewer")' }
      # An author deleting in all languages removes other people's versions too (Q9), after
      # confirming them; the body checks the author created one version of each document.
      - { type: action, name: delete_entries, when: 'session.roles.contains("author")' }
      - { type: action, name: check_delete, when: 'session.roles.contains("author")' }
```

Notes:
- `translation` has no `created_by_id`: an author may write translation records (create_translation
  of their own entry writes one; the entry row it creates is checked on its own table).
- Translators and unlocalized rows (locale NULL): `row.locale != ()` keeps them read only (Q14
  open; if the user says "edit", drop that condition for `content` tables only).
- Rhai closures in a rule script: `lang_ok`, `may_write`, `may_delete`, `why` capture the
  variables above (the docs' examples capture `mine`, `me`, `refuse`). If closures calling
  closures misbehave in a rule script, inline them into the two hooks: verify when building.
- An exception lifts the whole rule for that action **for every session matching `when:`**, also a
  reviewer who is an author too: the bodies re-check everything they write (below).

### Component and block rows carry their entry's owner and locale (Q3, decided)

Add `created_by_id` and `locale` to the 31 component tables and `block`, stamped in
`content::component_before_insert` beside `entry_type` / `entry_id` (from `entry_of`: the entry
row's `created_by_id` and `locale`), refused after insert (`component_moved`'s list), copied by
`copy_tree` (keep stamps). The rule then guards them like entries. `entry_refusal` keeps only
the published-row lock. The seed fills both from the parent entry (make_seed walks the parents
as the hook does). Fixtures: `tests/fixtures/components.json`, `dynamic-zones.json` gain them.

### The identity tables move to their own datasource

A datasource with `invariants:` can't hold the session or identity tables (load error).
`datasource/people.yaml`: `type: postgres`, the same `${secret.postgres_url}`, no rules, holding
`admin_user`, `admin_session`, `admin_user_role`, `admin_user_locale`. `admin_name` (the read key
for "Created by") stays on `contrapi`; it has no `locale` column, so the rule doesn't touch it.
Verify: `created_by.name` still resolves; `session:` accepts tables on a second datasource.

### Delete in all languages (Q9)

`delete_entries` runs under the author exception above, so its body checks access itself:

- Without `all_locales`: the rows of that locale; an author must have created each (explicit
  `created_by_id == session.user_id` test), editors and super admins as before, editors limited
  to their languages.
- With `all_locales` (or an unlocalized type): every version of each document. An author may do
  it when **they created at least one version** of that document (any locale, draft row).
  Versions created by someone else (or by nobody: the import) are "other people's".
- A new read action `check_delete(type, document_ids, locale?, all_locales?)` returns, per
  document, `others: [{ locale, locale_name, created_by_name }]` (name "Imported" for NULL);
  the web's confirmation names them: "This also deletes the French (fr) version by Fran
  Translator." Under the same exception (it reads rows authors can't see), returning only
  locale, language name and creator name, never content.
- `delete_entries` gains `confirm_others: bool`. When other people's versions exist and it isn't
  `true`: `fail("This also deletes versions by other people: French (fr) by Fran Translator. Confirm to delete them too")`,
  nothing deleted.
- A translator never deletes (rights table). Editors and super admins need no confirmation
  (they may delete anything), but the dialog still lists the languages, as 07 does.
- Strapi refuses the whole delete instead (`collection-types.ts` `delete`); the user chose to
  permit it (anti-pattern avoided: a delete the author can't finish and can't see why).

### What changes in the bodies and hooks

- `content::validate`: drop the `may_change` and `may_write_locale` blocks; keep identity,
  the published-row lock, field rules, slugs.
- `entry_refusal`: the published-row lock only.
- `discard_draft`, `save_filled_translation`, `mark_translated`, `create_translation`: drop
  `may_change`; keep the early named language checks (`may_write_locale(session, locale)`); a
  row the author can't see isn't found.
- `publish_entries`, `unpublish_entries`: `may_publish_locale(session, l)` for every language
  (they run without the rule for reviewers).
- Existing scenarios expecting "You may only change your own entries" from an action on another
  person's entry (07 `author-fills-others-entry`, 06's author steps) now get the not-found
  message; update their text. Scenario sessions change from `role: x` to `roles: [x]`.

### Read narrowing on the worklist tables

`entry_queue`, `waiting_by_type`, `translation_todo` select the entry's `created_by_id`, so the
rule narrows them for pure authors. `localized_entry` (no `created_by_id`, not served) stays
unnarrowed. Verify with `explain_access` as an author.

## Anti-patterns

- Strapi checks the list query and each action separately; ours is one rule for reads and writes.
- Two rules that AND together would break combined roles; one rule computes the union.
- Our own: owner checks in hooks (needed `is_desktop`), reads never narrowed.

## How it is checked

Access tests (`scenarios/access/`), one file per ruled table, with every person in the seed,
including Theo (author + translator fr). Scenarios: `component-stamps`,
`component-of-others`, `author-deletes-all-languages`.

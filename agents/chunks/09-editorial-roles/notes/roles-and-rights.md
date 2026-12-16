# Roles and their rights

Revised 2026-12-16 after the user's answers (questions.md "Answered"): several roles per
person (Q2), reviewer publishes only (Q4), translators also publish their languages (Q6),
authors may delete other people's language versions after a confirmation (Q9).

## What Vantage already does

- Roles live in the session. With several per person, the session field is a list:
  `roles: { list: true }`, read as `session.roles.contains("editor")` in rule scripts, `when:`
  gates and bodies, changed only with `session.add` / `remove` / `revoke_all`
  (`vantage-queries/references/roles.md` §1; `sessions-and-audit.md` `fields.<f>.list`;
  `vantage-actions/references/sign-in.md`). Vantage has no `roles:` block; every role
  decision is a rule, an action body, a `when:` or an API (roles.md table).
- Datasource rules (`invariants:` with a `script:`) narrow reads, check writes and reach every
  surface: web saves, actions, relation tabs, MCP, the API. Refusals arrive with their reason.
- Several datasource rules on one table all apply (AND). A union of rights ("may write if any
  of my roles may") therefore has to be decided inside **one** rule script (own-entries.md).
- The desktop's own session has full access: every rule gets a default exception only it
  matches. That is the "desktop admin is never restricted" decision, for free.
- "View as" (`session.assume` with `roles` and `locales`), `explain_access` /
  `run_data_script` with a `session`, and access tests check any combination.
- Per-column rights would be `table.remove_column`. Not needed (below).

## What Strapi does

- Three roles made at first boot (`admin/server/src/services/role.ts` `createRolesIfNoneExist`,
  309-373): **Super Admin**, **Editor** (create, read, update, delete, publish everything),
  **Author** (the Editor's permissions minus publish, each with `admin::is-creator`,
  `config/admin-conditions.ts`: `{ 'createdBy.id': user.id }`; read included).
- A user may hold **several roles**; their permissions add up (the engine builds one ability
  from every role's permissions: an action is allowed if any permission allows it).
- A permission is `action × subject` with `conditions`, `properties.fields` and (i18n)
  `properties.locales`, one locale list **per permission**, so per role
  (`plugins/i18n/server/src/services/permissions/engine.ts`: `null` = all, missing or `[]` =
  none; Super Admin skips it). A custom "Translator FR" role is a role whose permissions,
  Publish included, are limited to `fr`.
- `content-manager/server/src/services/permission-checker.ts` checks per request;
  `content-manager/admin/src/features/DocumentRBAC.tsx` hides what the user can't do.
- Deleting a document in all locales checks every locale version and refuses the whole delete
  if any is not allowed (`content-manager/server/src/controllers/collection-types.ts` `delete`).
  We permit it for authors after a confirmation (Q9, below).

## What the reference database shows

`admin_roles`: 1 Super Admin, 2 Editor, 3 Author. Content-manager permissions:

| role | create | read | update | delete | publish | conditions | locales |
|---|---|---|---|---|---|---|---|
| Super Admin | 13 types | 30 subjects | 13 | 13 | 13 | none | `["fr","en"]` on localized types |
| Editor | 12 | 12 | 12 | 2 (logo, redirection) | 2 (logo, redirection) | none | missing |
| Author | 12 | 12 | 12 | 2 (logo, redirection) | none | `admin::is-creator` | missing |

Two oddities of this database, not of Strapi's design: Editor and Author delete and publish only
the two unlocalized types, and their localized permissions have no `locales`, which i18n reads as
"none": as stored an Editor sees no article (Q1). We follow Strapi's intent (role.ts).
`admin_users` is empty.

## The roles (ours)

Five roles: `super_admin`, `editor`, `author`, `reviewer`, `translator`. A person holds **any
set** of them (`admin_user_role`, user-admin.md). Separately, a person has **languages**
(`admin_user_locale`; the session's `locales` list).

Rights of each role on its own:

| right | super_admin | editor | author | reviewer | translator |
|---|---|---|---|---|---|
| read entries | all | all | own (`created_by_id` = me) | all | all (Q5) |
| create a new entry | ✓ | ✓ | ✓ | – | – |
| create a translation | ✓ | ✓ | of own entries | – | ✓ (its languages) |
| edit (save, fill in, mark translated, discard) | all | all | own | – (Q4) | its languages |
| delete a language version | all | all | own | – | – |
| delete in all languages | all | all | a document with a version of theirs, every version, after confirming the others' (Q9) | – | – |
| publish / unpublish | ✓ | ✓ | – | ✓ | its languages (Q6) |
| unlocalized types (logos, redirections) | ✓ | ✓ | own | publish only | read only (Q14) |

**Languages limit** the rights of `translator` always (no languages = writes nothing), and of
`editor` and `reviewer` when the person has any; never `author` (Strapi's Author has every
locale; their limit is ownership) nor `super_admin`. A Translator-only role mirrors Strapi's
custom "Translator FR". One languages list per person, not one per role: the combinations
LaunchPad needs don't call for more (an Author everywhere who translates into French is
`author` + `translator` with `[fr]`).

**Several roles = the union.** A person may do something if **any** of their roles may, each
with its own limit. Examples from the seed:

| person | roles, languages | may |
|---|---|---|
| Arthur Author | author | read and change his own entries, any language; no publish |
| Fran Translator | translator, `[fr]` | read all; edit, translate, publish French |
| Theo Writer | author + translator, `[fr]` | read all (translator reads all); change his own entries in any language **and** any French version; publish French only |
| Rita Reviewer | reviewer | read all; publish and unpublish anything |
| Edna Editor | editor | everything but people |
| Tester Testing | super_admin | everything |

Who reads only their own rows: a person none of whose roles reads everything (pure author).
Deny by default: no roles, or roles nobody named, read nothing on owned tables and write
nothing.

## Where each rule goes

| rule | where | replaces |
|---|---|---|
| who reads which rows; who writes which rows (owner, languages, roles) | **one** datasource rule, keyed on `locale` (own-entries.md): the union needs one script | `content::may_change` and `may_write_locale` in `content::validate` and `entry_refusal`; owner checks in action bodies |
| who may run create / translate / publish / delete | the action body, through the lib helpers over the session's lists (`may_create`, `may_delete`, `may_write_locale`, `may_publish_locale`, below) | `["super_admin","editor","author"].contains(session.role)` in six bodies; `may_publish(role)` |
| author deletes other people's versions (Q9) | `delete_entries` under a rule exception for authors, its body checking ownership itself, with `confirm_others` | the all-or-nothing owner check |
| what the web shows per record | row-action `when:` → `$actions` (hiding-actions-and-403.md) | localStorage `mayPublish()` |
| who may open the published row | table rule `publishing` (06): its `publish_entries` exception's `when:` becomes "may publish" over the list (below) | `session.role == "super_admin" \|\| …"editor"` in 7 tables |

Stays in hooks (data and state): field rules, slugs, JSON, one parent per component, "an
entry's document and locale can't change", the published-row lock (`is_desktop` passes it: a
state lock, 06 Q4).

### `lib/content.rhai`: the rights over a role list

```rhai
// Rights of a set of roles (notes/roles-and-rights.md). Union: any role that allows it.
fn has(session, role) { session.roles.contains(role) }
fn may_create(session) { has(session, "super_admin") || has(session, "editor") || has(session, "author") }
fn lang_ok(session, locale) {               // for language-limited roles (editor, reviewer)
    locale == () || session.locales.len() == 0 || session.locales.contains(locale)
}
fn translator_lang(session, locale) {        // translator: only its languages, never none
    locale != () && has(session, "translator") && session.locales.contains(locale)
}
fn may_write_locale(session, locale) {       // 07's name: may this person write in this language at all
    has(session, "super_admin") || has(session, "author")
      || (has(session, "editor") && lang_ok(session, locale)) || translator_lang(session, locale)
}
fn may_publish_locale(session, locale) {     // 07's name
    has(session, "super_admin")
      || ((has(session, "editor") || has(session, "reviewer")) && lang_ok(session, locale))
      || translator_lang(session, locale)
}
fn may_publish(session) {                    // in some language: shows the To publish queue
    has(session, "super_admin") || has(session, "editor") || has(session, "reviewer")
      || (has(session, "translator") && session.locales.len() > 0)
}
fn may_delete(session) { has(session, "super_admin") || has(session, "editor") || has(session, "author") }
fn may_read_locale(session, locale) { true }  // Q5
```

The helpers take the session (07's signatures already do); `session.role` is gone everywhere.
`may_change` goes (the rule decides). Datasource rule scripts and `when:` can't `import`
(`vantage-rhai`, "Where import works"), so the rule script and the action files' `when:` write
the same tests inline; each says which line of the table above it implements.

The 06 `publishing` exceptions (7 tables) become
`when: 'session.roles.contains("super_admin") || session.roles.contains("editor") || session.roles.contains("reviewer") || session.roles.contains("translator")'`;
`publish_entries`' body is what limits the languages.

## Per field

LaunchPad's roles grant every field, and its localized types have no shared non-localized fields
(07 create-and-fill.md), so a translator's save can't reach another language through one. No
per-field rule; `table.remove_column` and a `record`/`stored` comparison if ever needed.

## Anti-patterns

| in Strapi (or in our 01-07 code) | what we do |
|---|---|
| Permissions as rows edited in a matrix UI (Roles UI 5,671 lines), a locale list per permission | rights in one rule script and one lib function; one languages list per person |
| A localized permission with no `locales` silently grants nothing | no languages = every language for editor/reviewer; a translator without languages is told so |
| Abilities computed twice (server and `DocumentRBAC`) | the server computes `$actions`; the web shows what it gets |
| Our own: `session.role` (one role) and the role list copied into six bodies; owner checks in hooks; reads never narrowed | a `roles` list; one rights function; one datasource rule |
| Our own: Publish shown from a role kept in localStorage | `$actions` per record |
| Showing internal rule names in messages | messages are plain sentences; rule names stay in logs and `explain_access` |

## How it is checked

- Action logic per role and combination: `scenarios/editorial-roles.yaml`.
- Reads and writes per person: access tests `scenarios/access/` (capture, review with the user).
- Desktop full access: `explain_access` on `article` without a session shows the lifted rule.

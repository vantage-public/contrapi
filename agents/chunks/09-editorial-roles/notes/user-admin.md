# People: roles and languages, on the desktop

Revised 2026-12-16: several roles per person (Q2).

## What Vantage already does

- The desktop's own session opens the identity table like any table: a binder lists, adds and
  edits people; `hidden` columns (the hash) stay out (`vantage-queries/references/multi-tenant.md`,
  "The people table"). Relation tabs give add and remove for link tables.
- List session fields (`fields.<f>.list`, `sessions-and-audit.md`): an array in rules, `when:`
  and bodies; on a session table the column holds JSON text; changed only by
  `session.add(f, v)` / `session.remove(f, v)` (the **current** session) and
  `session.revoke_all(f, v)` (takes `v` out of that field in **every** session the server holds
  and every session row, whoever's) (`vantage-actions/references/sign-in.md`).
- `session.end_all(id)` ends every session of one person; `session.set_password(id, new)` resets
  a password and ends their sessions (desktop only, exists in `action/set_password.yaml`).
- `valid:` already signs out a switched-off person (`identity.active`).
- "View as" (`session.assume(#{ app, fields: #{ roles: [...], locales: [...] } })`).

## What Strapi does

Settings › Users (`/admin/settings/users/:id`): name, email, password, active, and **roles**, a
multi-select: a user holds several roles, permissions add up. A role edited or taken away
applies at the user's next request (the ability is rebuilt per request from the database).

## Our design

### Tables (people datasource, own-entries.md)

- `admin_user`: `role` column **goes** (one role was 01's shortcut). `id`, `name`, `email`,
  `password_hash` (hidden), `active`.
- `admin_user_role`: `id` (string, auto), `user_id` → `admin_user` (mandatory), `role` (string,
  `enum: [super_admin, editor, author, reviewer, translator]`, mandatory); `UNIQUE (user_id,
  role)` in `tests/schema.sql`. Reference on `admin_user`: `roles: { table: admin_user_role,
  kind: has_many, foreign_key: user_id }`.
- `admin_user_locale`: `id`, `user_id`, `locale_code` (locale-rights.md). Reference
  `languages`.
- `admin_session`: `role` column goes; `roles` and `locales` text columns (JSON) for the two
  list fields.

### Session

```yaml
session:
  desktop: '#{ user_name: user + "@desktop", roles: ["super_admin"], desktop: true }'
  principal: |
    if identity == () { #{ name: session.user_name, roles: session.roles } }
    else { #{ name: identity.name, id: session.user_id, roles: session.roles } }
  fields:
    user_id: {}
    user_name: {}
    roles: { list: true }
    locales: { list: true }
    desktop: {}
```

(If `desktop:` can't return a list for a list field, leave `roles` out there: the desktop has
full access and no rule reads its roles; `is_desktop` is what bodies test. Verify.)

### Sign-in: filling the two lists (Q11)

What the docs say:
- `session.create(id, #{ … })` "inserts a session row for identity `id` with those
  session-table columns". A list field's column holds JSON text. Nothing says whether a Rhai
  array in that map is accepted for a list field.
- `session.add` / `remove` change **the current session**. In the sign-in body the current
  session is the signed-out one, not the row `create` just inserted, so `add` after `create`
  does not reach the new session by anything the docs say.

So the design, in order (the implementer verifies the first on the running app):
1. `session.create(id, #{ user_name: person.name, roles: role_codes, locales: locale_codes })`
   with Rhai arrays. Check with `run_data_script` / the web that `session.roles` reads as the
   array afterwards.
2. If refused: the same with JSON text (`roles: role_codes.to_json()`), since the column holds
   JSON text; verify it reads back as a list.
3. If neither: a FEEDBACK.md entry ("a sign-in can't fill a list field of the session it
   creates") and, meanwhile, plain text fields `roles` / `locales` holding a comma list that the
   rule script and lib split (`session.roles.split(",")`): the documented fallback, worse because
   rules then can't use the list verbs.

The sign-in result gains `roles` and `locales` (arrays) for the web's navigation.
A person with no roles may sign in; they see the 403 state (hiding-actions-and-403.md).

### A change reaching live sessions

| change on the desktop | effect | how |
|---|---|---|
| a role taken from one person, or added | their sessions end; they sign in again with the new set | `session.end_all(person)` |
| a language taken or added | same | `session.end_all(person)` |
| switched off | signed out at the next check | `valid:` (exists) + `end_all` for at once |
| a role retired for everyone (e.g. no more `reviewer` role) | the role leaves every live session at once, nobody signed out | `session.revoke_all("roles", "reviewer")`, then the `admin_user_role` rows deleted |

`revoke_all` is **not** the tool for one person: it removes the value from every session of
every person. Taking a role from one person is `end_all(person)`: losing a right should not
wait for a re-check. (Adding a role could keep the session and `add` the value, but `add` only
reaches the current session, which on the desktop is the desktop's own: so `end_all` too.)

Implementation: desktop-only action `end_sessions(person)` (`session.is_desktop()` check, not in
the API), called from the `admin_user` binder's form `on_save` (role or active changed) and
from the Roles and Languages relation tabs' add and remove. Action `retire_role(role)` (desktop
only, confirm dialog "Remove the role Reviewer from everyone? N people lose it now.") does the
`revoke_all` and the deletes.

### The desktop page

`page/admin_users.yaml` (binder, exists): columns name, email, roles (a display column of the
joined role names, e.g. "Author, Translator"), languages ("fr"), active. Relation tabs Roles
and Languages. Row actions: Set password (exists), Sign out everywhere (`end_sessions`), View as
(identity menu: assume this person's roles and languages).

### Seed

`seed/admin_user.json` (six people, fixed ids, no role column), `seed/admin_user_role.json`,
`seed/admin_user_locale.json`, `seed/content_owner.json`. `tests/make_seed.py` reads them
instead of its three hard-coded people, then the owner updates after the content rows.
Passwords are still set from the desktop.

## Anti-patterns

- Strapi: a role taken away still works until the next request rebuilds the ability; for a
  cached admin JWT, until it expires. Ours: their sessions end at once.
- A comma-joined `roles` text column on the person: a link table instead (and a list field in
  the session).
- User admin as web screens: ours is desktop only, nothing about people in `api/admin.yaml`.

## How it is checked

- `scenarios/access/admin_user.yaml` and `admin_user_role.yaml`: every web person refused.
- On the desktop: take Translator from Theo; his web session ends (web check). Retire a role:
  `revoke_all` count matches the live sessions holding it.

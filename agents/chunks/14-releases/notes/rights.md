# Who may manage and run releases

## What Vantage already does

- Roles and languages are session lists (`session.roles`, `session.locales`, chunk 09) and the
  rights are `lib/content.rhai` functions over them: `may_publish(session)`,
  `may_publish_locale(session, locale)`, `has`, `is_desktop` (09 roles-and-rights.md).
- The desktop's own session passes every access and state lock (README decision): any release
  can be created, changed, run or deleted from the desktop pages.
- Datasource rules narrow reads and check writes on every surface; an API entity's `deny:`
  makes clients write only through actions; actions check rights in their bodies (09 pattern).
- "View as" (`session.assume`), `explain_access` and access tests check each role.

## What Strapi does

- Seven plugin permissions (`server/src/constants.ts` `ACTIONS`): Read, Create, Edit, Delete,
  Publish, "Add an entry to a release", "Remove an entry from a release"; plus Settings read /
  edit (default timezone). By default only Super Admin has them (`admin` services grant no
  release permission to Editor or Author).
- The run itself publishes **every** entry, whoever pressed Publish: it calls the document
  service directly, with no content-manager permission check per entry or locale
  (`release-run.ts` `releaseEntry`). A person with "Publish" on releases but no publish right on
  articles can publish articles through a release.
- The detail page hides entries' content the user can't read (`controllers/release-action.ts`
  sanitizes each entry with the content type's permissions manager).

## Anti-patterns

| Strapi | ours |
|---|---|
| Releases bypass the per-type and per-locale publish rights: release permissions are a second, unrelated set | the same rights as publishing by hand (09): you may put into a release, and run, only what you may publish |
| Seven more checkbox permissions in the Roles matrix | no new role; the existing ones decide |

## Our design (proposal; Q1, Q4 decide the open parts)

| who | read releases | create, edit, delete a planned release | add / remove / switch an entry | Publish now | scheduled run |
|---|---|---|---|---|---|
| Super Admin | all | ✓ | any | ✓ | — |
| Editor | all | ✓ | entries in their languages (all when they have none) | when they may publish every entry's language | — |
| Reviewer | all | ✓ | as Editor | as Editor | — |
| Translator (fr) | all | ✓ | French versions only | only a release whose entries are all French | — |
| Author | the releases their own entries are in, read-only, in the edit view (Q1) | – | – | – | — |
| scheduler (service account, `run_as`) | **postponed** with scheduling | – | – | – | runs due releases |
| desktop admin | all | ✓ | any | any | — |

- "create, edit, delete": `may_publish(session)` (anyone who may publish in some language).
  A release belongs to no one: any of these people may edit or delete any planned release, as
  in Strapi where the permission isn't per creator. Q1 (answered): authors see the releases
  their own entries are in, read-only.
- "add / remove / switch": `may_publish_locale(session, action.locale)` for each entry;
  unlocalized types (logo, redirection): `may_publish_locale(session, ())` as 09 already
  handles.
- "Publish now": all or nothing on rights too: one entry in a language the caller may not
  publish refuses the whole run with "You may not publish entries in English (en)".
- "scheduled run" (**postponed** with scheduling; Q4 asked again then). Proposed: the release remembers `scheduled_by_id` (whoever last set or
  changed the date); at run time each entry is checked against **that person's current**
  roles and languages (read from `admin_user_role` / `admin_user_locale`, because the scheduler
  has no session of theirs). An entry they may no longer publish is `skipped_not_allowed`
  ("{name} may no longer publish entries in English (en)") and counts as not ready. If that
  person is switched off, nothing is published (`failed`). Strapi checks nothing at run time.

### Where it goes

- `release`, `release_action`: API entities with `deny: { actions: [insert, update, delete] }`;
  every write through `save_release`, `delete_release`, `add_to_release`,
  `remove_from_release`, `set_release_action_type`, `release_publish`.
- Reads: a table rule on `release` and `release_action` (rule `release_reader`, inline script:
  `may_publish` written out over `session.roles`/`session.locales`, as 09's rule scripts do
  since they can't import). Pure authors (Q1): the `release_action` rows of documents they
  created and those releases' names (through `entry_release`), read-only; nothing else.
- `save_release` / `delete_release`: `content::may_publish(session)` in the body; "You may not
  manage releases".
- The web shows buttons from `record_actions`-style answers (09: an API row action's `when:`
  can't read the session, FEEDBACK.md), so `release_rights(release_id)` returns
  `{ manage, publish }` for the release page; the Add to release button shows when
  `may_publish_locale` for the entry's locale (the edit view already knows it for Publish).
- `publishing` rule exceptions: `release_publish` added beside `publish_entries` on the 7 draft
  & publish tables and on the editorial rule (release-run.md).

### The scheduler account (postponed)

`run_as: { login: scheduler@contrapi.invalid }`: an `admin_user` row that can't sign in (no
password, Q5), with role `super_admin` so the rules let it write published rows. Its rights are
not what limits the run: the body checks `scheduled_by_id`'s rights (Q4). The implementer checks
how `run_as` fills `session.roles` (a declared session field vs. an identity column; the
roles list comes from `admin_user_role` only at sign-in today) before relying on it.

## How it is checked

- Access tests (`tests/access/release.yaml`, `release_action.yaml`): each 09 person reads,
  and is refused writes, as the table says.
- Action refusals per role: scenarios `author-cant-manage`, `translator-cant-run-english`,
  `translator-adds-french`, `scheduled-by-lost-rights` (Q4, parked).

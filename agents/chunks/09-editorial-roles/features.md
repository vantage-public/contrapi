# 09 Editorial roles: features

Studied 2026-12-16 from `refs/strapi` (v5.66.0) and the reference Postgres (`launchpad-postgres-1`,
read only). The reference Strapi has no admin user since the move to Postgres (`admin_users` is
empty), so its screens were not opened (questions.md Q1). Revised the same day after the user's
answers: several roles per person, reviewer publishes only, translators publish their languages,
authors may delete other people's versions after confirming. Specs: `notes/`. Tests:
`tests/scenarios/editorial-roles.yaml`, `tests/access/` (moved in from `scenarios/`).
Wireframes: `mockups/`. Built 2026-12-16 (implementer; screenshots in `shots/`).

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Roles: Super Admin, Editor, Author (Strapi's three), plus Reviewer and Translator (ours, as custom roles in Strapi would be) | Settings › Roles (`/admin/settings/roles`) | admin `services/role.ts` `createRolesIfNoneExist` | `admin_roles`, `admin_permissions` | built | | roles-and-rights.md; `admin_user_role.role` enum |
| Several roles per person; rights are the union (Strapi's roles add up) | Settings › Users › Roles (multi-select) | admin permission engine | `admin_users_roles_lnk` → our `admin_user_role` | built | editorial-roles.yaml#author-translator; access: every file (Theo) | roles-and-rights.md, user-admin.md; session `roles: { list: true }` |
| One rights table, defined once (lib for actions, one rule script for rows) | Roles › edit | `role.ts` 361-372, `permission-checker.ts` | `admin_permissions.conditions/properties` | built | | `lib/content.rhai` (rights section), `datasource/contrapi.yaml` `invariants.locale` |
| Author reads, edits and deletes only the entries they created (`admin::is-creator`) | list, edit view | `config/admin-conditions.ts` | `created_by_id` | built | access: article, faq, logo, seo, block | own-entries.md |
| One datasource rule (keyed on `locale`) for owner, languages and roles, replacing the hooks' checks | | (ours) | | built | access: all | own-entries.md; written for speed (a `switch`, super admins return at once): a hook builds ~46 tables |
| Component and block rows carry their entry's owner and locale (Q3) | | (ours) | `created_by_id`, `locale` on 31 component tables and `block` | built | editorial-roles.yaml#component-stamps, #component-of-others | own-entries.md; schema backfill `STAMPS BEGIN/END` |
| Languages per person (Strapi's `locales` property): translators always, editors and reviewers when set | Roles › Locales column | i18n `permissions/engine.ts`, `conditions.ts` | `admin_user_locale` | built | editorial-roles.yaml#translator-*, #editor-limited-to-english | locale-rights.md |
| `may_read_locale` / `may_write_locale` / `may_publish_locale` over the role and language lists (07's hooks) | | `lib/content.rhai` | | built | editorial-roles.yaml | roles-and-rights.md, locale-rights.md |
| Reviewer: reads all, publishes and unpublishes, changes nothing (Q4) | | (ours) | | built | editorial-roles.yaml#reviewer-* | roles-and-rights.md; rule exception on publish/unpublish |
| Translator: translates, edits, publishes and unpublishes in their languages; no new entries, no deletes (Q6) | | (ours) | | built | editorial-roles.yaml#translator-* | translators also need the publish/unpublish exception (unpublishing deletes the published row and tree) |
| Author deletes a document in all languages, other people's versions included, after a confirmation naming them (Q9; Strapi refuses) | list row menu, bulk delete | CM `controllers/collection-types.ts` `delete` | | built | editorial-roles.yaml#author-deletes-all-languages, #author-deletes-translators-version, #translator-author-cant-delete-original | `check_delete`, `delete_entries confirm_others`; the web's delete dialog names them. Only the entry's author: the creator of its original version (`content::document_owner`: the default-locale row, else the earliest); a translation of one's own isn't enough |
| Per-field rights | Roles › field checkboxes | `properties.fields` | | won't (not needed) | | roles-and-rights.md: LaunchPad's roles grant every field |
| Hiding actions a person can't do (`$actions` from `when:` over the role list) | edit view header, list bulk bar, row menu | `features/DocumentRBAC.tsx` | | built (workaround) | | `when:` on the action files, but an API row action's `when:` can't read the session (FEEDBACK.md); the web asks `record_actions` (same tests, lib) instead |
| The 403 state, one message for "not yours" and "deleted" (Q8); no internal names in messages | `/content-manager/...` | `PageHelpers.tsx` `NoPermissions` | | built | | web `components/NoPermissions.tsx`; the "no role yet" state too |
| User admin on the desktop: roles and languages per person; a change ends their sessions; retiring a role for everyone | Settings › Users | admin `services/user.ts` | `admin_user_role`, `admin_user_locale` | built | | `page/admin_users.yaml`: Roles and languages, Sign out everywhere, Switch off/on, Retire a role |
| Session carries `roles` and `locales` lists from sign-in | | | `admin_session` | built | | Q11: `session.create` takes the arrays (stored as JSON text) |
| Home: sections per role, union for several roles; roles shown as "Author, Translator (fr)" (ours) | Home (`/admin`) | CM `services/homepage.ts` (Strapi's widgets are "Around the request") | | built | | worklists.md, mockups/home.html; web `pages/Home.tsx` |
| To publish queue: draft and modified entries, in the languages the person may publish (ours) | | | | built | | worklists.md, mockups/review-queue.html; web `pages/ReviewQueue.tsx`; bulk publish for one type and locale at a time |
| Translator's queue: 07's worklist limited to their languages (ours) | `/content-manager/translations` | | | built | | worklists.md |
| Menu dots "waiting for you" per role, combined for several roles (01's decision, Q7) | left menu | | | built | | worklists.md; `waiting_by_type` per creator |
| Seed: six people incl. Author + Translator (fr); who created which seed entries | | | `admin_user`, `admin_user_role`, `admin_user_locale`, `created_by_id` | built | | seed/; `tests/make_seed.py` |
| Access tests, one file per ruled table | | | | built (captured, to review with the user) | tests/access/ (51 files, 514 cases) | access-tests.md |

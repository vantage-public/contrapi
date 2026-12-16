# 09 Editorial roles: questions

## Open

- Q1 (Strapi's screens): the reference Strapi has no admin user since the Postgres move
  (`admin_users` is empty), so http://localhost:1337/admin shows the register screen; not
  registered (brief). To compare with the user once someone is signed in:
  - http://localhost:1337/admin/settings/roles (the three roles, user counts)
  - http://localhost:1337/admin/settings/roles/3 (Author: the matrix with "is creator" conditions
    and the Locales column on localized types)
  - http://localhost:1337/admin/settings/users/:id (the Roles multi-select: several per user)
  - http://localhost:1337/admin/content-manager/collection-types/api::article.article signed in as
    an Author (needs a second admin user): their list, the missing Publish button, and another's
    entry by URL (the No permissions page).
  Note for that session: in the reference database the Editor and Author have publish/delete only
  on Logo and Redirection and no `locales` on localized types, so as stored an Editor sees no
  article (roles-and-rights.md). Should the reference roles be reset first?
- Q11 (Vantage, for the implementer to verify): can `session.create(id, #{ roles: [...],
  locales: [...] })` fill the `list: true` fields of the session it creates? The docs say
  `create` takes "session-table columns" (a list field's column holds JSON text) and that
  `session.add` changes the **current** session (the signed-out one, in a sign-in body), so
  `add` after `create` isn't documented to reach the new session. Order to try: arrays, then
  JSON text; if neither, FEEDBACK.md and comma-text fields (user-admin.md, "Sign-in").
- Q13 Wireframes for approval: `mockups/home.html` (eight states: author, empty author, editor,
  reviewer, translator with To publish (French) and Translations, Author + Translator (fr),
  translator without languages, error) and `mockups/review-queue.html` (reviewer list, empty,
  translator limited to French, the 403 state, no role, error). Roles shown as a list
  ("Author, Translator (fr)"); no internal rule names in any message.
- Q14 (new, from Q6): translators and unlocalized types (Logos, Redirection, which have no
  language): read only (spec'd: they have no language to translate into) or editable like an
  editor would? (/content-manager/collection-types/logo signed in as Fran.)

## Answered

- Q13 (wireframes, the user 2026-12-16): Home and To publish approved as updated
  (`mockups/*.approved.png`).
- Q14 (the user 2026-12-16): Logos and Redirections are read-only for translators. The user
  also asked whether translations should use Vantage's JSON translated fields, then decided:
  keep Strapi's database format (one row per locale). Translators write only rows in their
  languages; every field of such a row is theirs to translate.

From the user, 2026-12-16:
- Q4 Reviewer: publish only (reads everything, publishes and unpublishes, changes no content).
- Q6 Translator: translate **and publish/unpublish their languages** ("what strapi allows
  translator to do? i think that they should also be able to publish"). Strapi has no built-in
  translator role; a custom role's permissions (Publish included) can each be limited to chosen
  locales. So translators also get the To publish queue limited to their languages.
  → roles-and-rights.md, locale-rights.md, worklists.md; scenarios `translator-*`.
- Q9 Delete in all languages with another person's version: **permit** — delete every version,
  after a confirmation that names the other people's versions. (Strapi refuses the whole delete:
  `content-manager/server/src/controllers/collection-types.ts` `delete` checks every locale.)
  → own-entries.md "Delete in all languages" (`check_delete`, `confirm_others`); scenario
  `author-deletes-all-languages`.

Decided by the coordinator, 2026-12-16:
- Q2 (the user, after asking what Vantage supports): **several roles per person, like Strapi**.
  Session list field `roles: { list: true }`; rights are the union of the person's roles;
  languages stay a separate list (`locales`); people's roles in `admin_user_role`, copied into
  the session at sign-in. Access tests cover the seed's combinations (Theo: Author + Translator
  fr). → roles-and-rights.md, own-entries.md (one rule computes the union), user-admin.md.
- Q3 stamp owner and locale on component and block tables so the rules cover them.
- Q5 translators read every language.
- Q7 an author's menu dot counts their own Draft/Modified entries.
- Q8 one 403 message for "not yours" and "deleted" (doesn't reveal what exists).
- Q10 a no-op `save_entry` row action may carry `when:` so the server says who may edit, if the
  implementer needs it.
- Q11 the implementer checks `session.create` with a list field; FEEDBACK.md if it can't (kept
  open above with what the docs say).
- Q12 the review queue is oldest first.
- Messages never show internal rule names (review-queue state 5 now shows the plain sentence).

## Postponed

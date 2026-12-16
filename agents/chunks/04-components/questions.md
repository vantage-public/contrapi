# 04 Components: questions

## Open

- Q1 (Strapi screens to confirm, all of web-form.md "What the user sees"): the reference admin
  shows the register screen (http://localhost:1337/admin/auth/register-admin), so the component
  widgets were read from the 5.58 source, not used. Once someone is signed in, open:
  - http://localhost:1337/admin/content-manager/collection-types/api::plan.plan (Starter Shuttle,
    English draft): CTA (single, set), Perks and Additional perks (repeatable): accordion, drag
    handle, "Add an entry", the count in the label;
  - http://localhost:1337/admin/content-manager/single-types/api::global.global?plugins[i18n][locale]=en:
    navbar and footer with nested link lists; seo;
  - http://localhost:1337/admin/content-manager/single-types/api::blog-page.blog-page?plugins[i18n][locale]=en:
    empty the seo meta title and Save (no draft & publish: refused?).
  Question for the user: anything on these screens we should do differently than the spec says?
- Q2 (unused component): `items.left-navbar-items` is defined in LaunchPad but used by no field
  and has no rows. Recommended: leave it out (the navbar uses `shared.link`). Leave it out, or
  build an empty table for completeness?
- Q3 ("Modified" after a component change): /admin/content-manager/collection-types/api::plan.plan,
  a published plan; change a perk and Save. In Strapi the entry becomes Modified and "Last
  update" moves, because every save rewrites the entry. Ours writes only the perk row. Recommended:
  component rows carry `updated_at` (specced), and chunk 06's status and the Information box take
  the latest of the entry row and its component rows. Alternative: the web's Save also touches the
  entry row (an extra write on every component save). Which?
- Q4 (rules LaunchPad doesn't use): Strapi supports required component fields, repeatable `min`
  / `max` and the "maximum number of fields" toast; no LaunchPad field uses them. Recommended:
  don't build them now (the content model is YAML; add them with the first type that needs one,
  as an entry-level check at publish). Agree?
- Q5 ("Use existing content…"): Strapi 5.66 can copy a component from another entry into a field;
  the running LaunchPad (5.58) can't. Recommended: postpone (our "Duplicate" covers the common
  case). Postpone or add to 04?
- Q6 (wording): Strapi calls removing a single component "Reset Entry" (the trash button).
  Recommended: "Remove" (it deletes the component on Save). Keep Strapi's words or use ours?

## Answered

Decided by the coordinator on 2026-12-16, taking the analyst's recommendations (small,
reversible, no user-facing trade-off beyond what is written):

- Q2: `items.left-navbar-items` is left out (no field uses it, 0 rows).
- Q3: chunk 06's `status` takes the latest `updated_at` of the entry row and its component rows;
  the web's Save does not touch the entry row for a component-only change.
- Q4: required component fields and repeatable min/max are not built now (LaunchPad uses none).
- Q5: "Use existing content…" is postponed.
- Q6: the button that removes one component is labelled "Remove".

## Postponed

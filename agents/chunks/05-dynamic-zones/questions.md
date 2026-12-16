# 05 Dynamic zones: questions

## Open

- Q1 (Strapi screens to confirm, web-zone.md "What the user sees"): the reference admin shows the
  register screen (http://localhost:1337/admin/auth/register-admin), so the zone was read from
  the 5.58 source. Once someone is signed in, open:
  - http://localhost:1337/admin/content-manager/collection-types/api::page.page (the "home" page,
    English draft): the 8 blocks, the "Dynamic Zone (8)" pill, a block's header and its "More
    actions" menu (Add component above / below), the picker under "Add a component to Dynamic
    Zone";
  - http://localhost:1337/admin/content-manager/collection-types/api::article.article (any draft):
    the picker shows only related_articles and CTA;
  - `PUT http://localhost:1337/api/pages/<documentId>` with a full-access API token (Settings >
    API Tokens) and a zone holding a `dynamic-zone.related-articles` item (not allowed on
    pages): does Strapi store it? The source says yes; we refuse it. Our own check, no user
    decision needed.
  Question for the user: anything on these screens we should do differently than the spec says?
- Q2 (picker grouping): every LaunchPad block is in one category, so Strapi's picker shows one
  group "Dynamic-zone". Recommended: keep one group, named "Dynamic zone". Alternative: our own
  groups (Page sections: Hero, Features, How it works, Launches, CTA, Form next to section; Lists:
  Brands, FAQ, Pricing, Testimonials, Related articles, Related products). Which?
- Q3 (names): Strapi shows the display names as typed: "Form_Next_To_Section", "How_It_Works",
  "related_articles", "related_products". Recommended: "Form next to section", "How it works",
  "Related articles", "Related products" (as 02 humanised field labels). Keep Strapi's or ours?
- Q4 (deleting a block): Strapi removes a block from the form at once, no confirmation; it is
  deleted on Save, and leaving without saving keeps it. Recommended: the same (Revert brings it
  back, as 04). Or ask "Delete Hero and everything in it?" for a block with nested components?

## Answered

Decided by the coordinator on 2026-12-16, taking the analyst's recommendations:

- Q2: the picker has one group, "Dynamic zone", as Strapi has it.
- Q3: readable names ("Form next to section", "How it works", "Related articles", "Related
  products").
- Q4: deleting a block needs no confirmation; it is removed on Save (the unsaved-changes guard
  still covers leaving).

## Postponed

- Zone min / max / required and "Use existing content…": none used by LaunchPad / not in 5.58;
  follow 04's answers to Q4 and Q5.

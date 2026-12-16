# 04 Components: features

Specced 2026-12-16 from the source (Strapi 5.66 checkout, LaunchPad on 5.58), the LaunchPad
schemas and the reference Postgres. The reference admin shows the register screen, so the UI
wasn't used (Q1). Notes: `notes/storage.md`, `notes/web-form.md`, `notes/entries.md`.
Scenarios: `tests/scenarios/components.yaml` (fixture `tests/fixtures/components.json`).

Built 2026-12-16 (round 1): the 7 tables, hooks, seed, desktop pages, API entities,
`describe_fields`, delete and duplicate carrying components, and the web form
(`web/admin/src/components/edit/componentDraft.ts`, `components.tsx`, gallery sections).
Partly: another editor's change to a component row shows live in the form, but 02's "changed
elsewhere" banner doesn't name component fields yet.

Scope: components reached through plain component fields of content types (seo, navbar,
footer, plan CTA, perks, additional perks, product perks, testimonial user) and the links under
navbar and footer. Components only inside dynamic zones (the 12 blocks, cards, steps, launches,
form, section, inputs, social icon links, graph and ray items) are designed in `storage.md`
(their own fields) and built, linked and edited in 05.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| One table per component type, a parent column per place, exactly one set | | `document-service/components.ts` | `components_*`, `*_cmps` | built | components.yaml#perks, add-two-places, add-no-place | storage.md; 7 tables in 04, 24 in 05 |
| Same type in several places (seo ×5, link ×5, perk ×3, button, person) | | | `*_cmps.field` | built | components.yaml#perks (perks vs additional perks) | storage.md, naming rule |
| Single component: add ("No entry yet. Click to add one."), edit, remove ("Reset Entry") | `Component/Initializer`, `NonRepeatable`, `Input` | `updateComponents` | | built | components.yaml#single, single-place-taken | web-form.md |
| Repeatable: add ("Add an entry"), delete, count in the label | `Component/Repeatable` | `writeComponentUpdates` | `*_cmps.order` | built | components.yaml#perks | web-form.md |
| Repeatable: reorder by drag, keyboard, move up/down on narrow screens | `Repeatable` (`useDragAndDrop`) | | `*_cmps.order` | built | components.yaml#perks (reorder step) | web-form.md; announcements |
| Repeatable: collapse, one open at a time, header = main field | `Repeatable` (Accordion) | | admin store `mainField` | built | | web-form.md; browser check |
| Nested components (navbar / footer → links) | `NonRepeatable` recursion | | `components_global_*_cmps` | built | components.yaml#nested, nested-under-published-row | storage.md; deeper nesting in 05 |
| A component can't move to another parent | | `deleteOldComponents` ("not related to the entity") | | built | components.yaml#move-to-another-place | |
| Required, min and max length inside components; draft vs no-D&P types | `utils/validation.ts` | `entity-validator` | | built | components.yaml#field-rules, draft-max-length, blog-page-required, blog-page-min-length | storage.md, web-form.md |
| Enumeration and JSON inputs wired (target, variant, span, input type, structured data) | `InputRenderer` | | | built | components.yaml#bad-target, bad-json, single (variant default) | 02 built the inputs |
| Who may change: an entry's owner; a published row's components read-only | | `permission-checker` | | built | components.yaml#author-own-components (+3 what-ifs), add-under-published-row, nested-under-published-row | 06 decides publish's way through |
| Save writes each changed component row (record writes, not an action) | `DocumentActions` | `updateComponents` | | built | components.yaml#perks | web-form.md, "Why record writes" |
| Delete entries carries components | ListView delete | `entries.ts:delete` | | built | components.yaml#delete-carries-components, delete-global-tree, author-deletes-others-plan | entries.md; extends delete_entries |
| Duplicate carries components | Duplicate | `controllers/utils/clone.ts` | | built | components.yaml#clone-carries-components, author-clones-others-plan, clone-testimonial | entries.md; clone_entry becomes atomic |
| Publish / unpublish / discard carry components | | `repository.ts` publish | | not yet | components.yaml#publish-carries-components, publish-requires-component-fields (skip) | chunk 06; entries.md lists what it must do |
| "Modified" after a component-only change | | `document-metadata.ts` | | postponed | components.yaml#modified-by-components (skip) | Q3 |
| `describe_fields` sends component fields | | | | built | | web-form.md |
| Desktop admin pages per component table, relation tabs on parents | | | | built | | Vantage binder; storage.md |
| Seed import of component rows | | | | built | | seed/ (31 files); 04 loads its 7 tables |
| Relation fields inside components (navbar.logo, footer.logo, card and block relations) | | | `*_lnk` | not yet | | waits for 03 |
| Media fields inside components (seo meta image, person image, social icon image) | | | `files_related_mph` | not yet | | waits for 08 |
| Parent linking and editing of dynamic-zone-only components | | | | not yet | | chunk 05 |
| Repeatable min / max, required component fields | `Repeatable` max toast, `arrayValidator` | | | postponed | | Q4: LaunchPad's model uses none |
| "Use existing content…" / "Replace content…" (copy a component from another entry) | `ComponentCopyModal` (5.66) | | | postponed | | Q5: not in LaunchPad's 5.58 |
| `items.left-navbar-items` component (unused, 0 rows) | | | `components_items_left_navbar_items` | postponed | | Q2 |

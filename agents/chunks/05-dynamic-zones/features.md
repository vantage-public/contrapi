# 05 Dynamic zones: features

Specced 2026-12-16 from the source (Strapi 5.66 checkout; the 5.58 build LaunchPad runs, in
`refs/launchpad/strapi/node_modules`), the LaunchPad schemas and the reference Postgres. The
reference admin shows the register screen, so the UI wasn't used (Q1). Notes:
`notes/storage.md`, `notes/web-zone.md`, `notes/entries.md`. Scenarios:
`tests/scenarios/dynamic-zones.yaml` (fixture `tests/fixtures/dynamic-zones.json`). Seed:
`seed/` (block + the 12 `*_block` tables; the rest from 04's seed).

Tables: `block` and the 24 dynamic-zone-only component tables (25, not 1 as `chunks.md` says),
plus 05's parent columns on `button`, `person`, `link`.

Built 2026-12-16 (implementer): tables, hooks and catalogue in `lib/content.rhai`, API entities,
desktop pages under Components, the web zone (`web/admin/src/components/edit/dynamicZone.tsx`,
gallery in `pages/ZoneGallery.tsx`), seed import, probe section. Scenarios green; checks and
budget in `NOTES.md`.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| `block` table: a zone's order across types, one owner column per zone, `component` | | `document-service/components.ts` | `<owner>_cmps` (`field`, `order`, `component_type`) | built | dynamic-zones.yaml#add-blocks, block-in-two-zones, block-under-missing-entry | storage.md, "The choice" |
| One row per block in its component's table (`block_id`), of the block's own type | | `createComponents` | `components_dynamic_zone_*` | built | add-blocks (fill), component-of-another-type, component-twice-in-block, component-without-block | |
| The 12 nested-only tables (cards, step, launch, form, section, social icon link, input, top item, ray items) and 05's places on button, person, link | `FormInputs/Component` | | `components_*_cmps` | built | allowed-lists (link four levels down), delete-block | storage.md; fields from 04's storage.md |
| Allowed components per type: page 10, blog_page and product_page 12, article 2, product 2, on every write | picker lists only these | only the picker (API accepts any component) | | built | block-not-allowed-on-page, block-unknown-component, hero-not-allowed-on-article, related-articles-not-allowed-on-product, allowed-lists | anti-pattern fixed |
| Add a block from the picker ("Add a component to Dynamic zone", "Pick one component", grouped by category) | `AddComponentButton`, `ComponentPicker`, `ComponentCategory` | | | built | add-blocks | web-zone.md; Q2, Q3 |
| Add component above / below ("More actions") | `DynamicComponent` menu | | | built | add-blocks (add above) | web-zone.md |
| Reorder blocks across types: drag, keyboard with announcements, Move up / down | `DynamicComponent` (`useDragAndDrop`) | | `order` | built | reorder, reorder-published-zone | |
| A block can't change its component or move to another entry | | `deleteOldDZComponents` | | built | change-block-component, move-block-to-another-entry | |
| Delete a block with its component tree (children first on Save) | "Delete <name>" | `deleteComponents` | | built | delete-block, delete-block-before-its-component, delete-features-before-its-cards | |
| Collapse / expand each block; header = icon, name, " - heading"; new block opens | `DynamicComponent` (Accordion) | | store `mainField` | built | | web-zone.md; browser check |
| Edit block fields and nested components (hero CTAs, features cards, steps, launches, form inputs, section users, social icon links) | `ComponentFields` (04) | | | built | author-own-blocks | 04's widgets reused |
| Who may change: the entry's owner; a published row's zone is read-only | | `permission-checker` | | built | published-zone, author-edits-others-block, author-adds-block-to-others-product, author-removes-others-block, author-edits-link-deep-in-others-blog-page | |
| Save writes changed rows only (blocks, contents, nested) | `DocumentActions` | `updateComponents` | | built | add-blocks, reorder | web-zone.md, "Save" |
| Delete entries carries the zone | ListView delete | `entries.ts:delete` | | built | delete-entry-carries-zone, author-deletes-others-product | entries.md |
| Duplicate carries the zone | Duplicate | `clone.ts` | | built | clone-carries-zone, author-clones-others-product | entries.md |
| Publish / unpublish / discard carry the zone | | `repository.ts` publish | | not yet | publish-carries-zone (skip) | chunk 06 |
| `describe_fields` sends the zone and its allowed components | | | | built | | web-zone.md |
| API entities: `blocks` and 24 component entities | | | | built | | storage.md |
| Desktop admin pages and the "Dynamic zone" tab on the five owners | | | | built | | Vantage binder |
| Seed import of the zones (85 blocks) | | | | built | | seed/ |
| Relation fields inside blocks (logos, faqs, plans, articles, products, testimonials) | | | `*_lnk` | not yet | | waits for 03 |
| Media fields inside blocks (social icon image, person image) | | | `files_related_mph` | not yet | | waits for 08 |
| Zone min / max / required, "maximum number of fields" toast, missing / extra components | `Field.tsx` | `utils/validation.ts` | | postponed | | LaunchPad sets none (as 04 Q4) |
| "Use existing content…" into a zone | `ComponentCopyModal` (5.66) | | | postponed | | not in 5.58 (as 04 Q5) |

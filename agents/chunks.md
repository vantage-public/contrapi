# Chunks: Contrapi (rebuild of Strapi 5 for the LaunchPad site)

Surveyed 2026-12-16 from `refs/strapi` (v5.66.0) and `refs/launchpad` (Strapi 5.58.0 pinned in
`strapi/package.json`; seed exported from 5.50.0). `refs/launchpad/strapi/.tmp/data.db` did not
exist yet at survey time, so row counts come from the seed export
(`refs/launchpad/strapi/data/export_20250116105447.tar.gz`, read with `tar -xOzf … | jq`, never
extracted). Re-check Strapi's own table names against `data.db` once the Docker copy has started.

## How sizes are counted

- **Screens**: the admin pages and dialogs a person works in for the chunk (Strapi routes plus
  modal dialogs with their own form), not counting confirmations.
- **Tables**: the native Vantage tables the chunk adds under the decisions in `agents/README.md`
  (one per content type, one per component type, a `block` table for dynamic-zone order, link
  tables for many-to-many). Not Strapi's own tables.
- **Lines**: non-blank lines of `.ts`/`.tsx`/`.js` in the Strapi source the chunk maps to, tests,
  `__tests__`, mocks, `dist` and `translations` excluded
  (`find … | xargs cat | grep -cv '^\s*$'`). Shared engine code is counted once, in the chunk that
  first needs it. "YAML" in the size says how much of it Vantage covers through YAML instead of
  screens; those lines are not counted in the total.
- **Left after Vantage** (in each chunk's notes): what remains ours once the binder pages,
  references, `session:`, roles and rules Vantage already gives are taken away.

## Chunks

| # | chunk | status | features | depends on | size (screens / tables / lines) | PR |
|---|---|---|---|---|---|---|
| 01 | Content lists (with the content model's 12 types, seed and sign-in) | reviewing (UX review vs Strapi and performance pass left) | 21/21 built or partly | | 2 / 13 / 6,650 | #1 #2 #7 |
| 02 | Edit view: fields, validation, save | reviewing | 23/23 built | 01 | 2 / 0 / 10,400 | #8 |
| 03 | Relations | built on version keys Postgres computes, branch relations-generated-key (no merge, no release yet) | 25/26 built (1 postponed: create from the picker) | 02 | 1 / 1 (+8 in 04) / 3,000 | |
| 04 | Components (single, repeatable, nested) | reviewing (round 1 built; Q1 Strapi screens open) | 17/25 built (rest wait for 03/05/08) | 02 | 0 / 7 (+24 in 05) / 4,400 | |
| 05 | Dynamic zones | reviewing (built; Q1 Strapi screens open) | built, rest wait for 03/08 | 04 | 1 / 25 (`block` + 24 `*_block`) / 1,400 | #11 |
| 06 | Draft & publish | reviewing (built; desktop bypass to verify after reopen) | 15/19 built, 3 wait for 03 | 02 | 2 / 0 / 3,450 | #12 |
| 07 | Translations (i18n) | reviewing (built; Q6 Strapi screens open) | built | 06 | 3 / 1 / 6,000 (+800 YAML) | #13 |
| 08 | Media Library (folders, upload to GCS, metadata, formats, media fields) | building (two buckets, public addresses as data, GCS keyless) | 0/15 | 02 | 6 / 4 / 30,000 | |
| 09 | Editorial roles: creators, reviewers, translators | reviewing (built; access tests await the user) | built | 06, 07 | 3 / 0 / 1,900 (+7,000 YAML) | #14 |
| 10 | Strapi-compatible REST API | specced; waits for vantage-server to serve method/{name} routes | 0/9 | 01-08 | 0 / 0 / 9,300 | |
| 11 | Preview from the edit view | not started (postponed: needs 10) | 0/4 | 10 | 1 / 0 / 3,700 | |
| 12 | Review workflows (stages, assignees, stage permissions) | reviewing (built, PR #15; access tests await the user) | built | 06, 09 | 4 / 2 / 7,600 | |
| 13 | Content history (versions, restore) | specced (wireframe + Q2-Q7 with the user) | 0/21 | 06 | 2 / 1 / 3,400 | |
| 14 | Releases (publish a set together, scheduled) | specced (4 wireframes + Q1-Q15 with the user) | 0/30 | 06 | 4 / 2 / 12,200 | |

**Agreed order (2026-12-16):** 01, 02, 08, 03, 04, 05, 06, 07, 09, 12, 13, 14; 10 and 11
postponed. The Media Library comes third so images show in lists and forms early.

**Our additions (accepted 2026-12-16), each a feature of the chunk it touches:**
- Live updates in the web admin (01 lists, 02 open entry: a banner when someone else changed it),
  over Vantage's WebSocket API. The LaunchPad site itself is untouched.
- Keyboard-first: a ⌘K command palette to any type or entry (01), shortcuts for save, publish,
  next/previous entry (02, 06).
- Side-by-side translation: source locale beside the target, field by field, with what changed in
  the source since the last translation (07).

Chunks 12-14 were picked by the user on 2026-12-16 (paid Strapi features LaunchPad doesn't use).
The reference Strapi runs the free edition and the user has no licence: spec these three from
the source and Strapi's docs, and approve HTML mockups instead of the live screens.

The LaunchPad content model is spread over the chunks that first need each part: the 12
content-type tables in 01, link tables in 03, the 32 component tables in 04, `block` in 05,
`locale` in 07, media tables in 08. Each chunk imports its slice of the seed.

## 01 Content lists

The Content Manager's left menu (Collection types, Single types) and the list view of each
collection type. This is the part the user asked to see first.

- Tables: `article`, `blog_page`, `category`, `faq`, `global`, `logo`, `page`, `plan`,
  `product_page`, `product`, `redirection`, `testimonial` (scalar columns only here; relations,
  components and media follow in their chunks), plus the person table behind `session:`.
- Features: left menu of types with search; list columns per type; quick search; filters
  (funnel); sort by column; pagination with page size; a single type opens straight into its
  edit view; row actions (edit, duplicate, delete); bulk delete; status and locale columns shown
  read-only until 06/07; seed import of the 12 types.
- Sign-in folded in at Vantage's minimum (`session:` and the stock sign-in screen).
- Source: `content-manager/admin/src/pages/ListView` (4,011), server
  `controllers/collection-types.ts` (890), `single-types.ts` (298), `content-types.ts` (122),
  services ~300, `core/src/services/document-service/{entries,repository}.ts` (1,043).
  "Configure the view" (`pages/ListConfiguration`, 866) is covered by YAML.
- Seed (rows / documents / published rows): article 11/3/5, blog-page 2/1/2, category 18/9/18,
  faq 14/7/14, global 4/1/2, logo 16/16/16, page 16/4/8, plan 16/4/8, product-page 2/1/2,
  product 20/5/10, redirection 4/2/2, testimonial 14/7/7. Two locales (en 65 rows, fr 52).
- Left after Vantage: small. Binder pages give list, search, sort and filter on the desktop; the
  web list screen in the Strapi look is ours.

## 02 Edit view

The form for one entry, for both collection and single types.

- Features: string, text, integer, boolean, enumeration and JSON inputs (`seo.structuredData`);
  UID slug generated from its target field with an availability check (`article.slug` from
  `title`, `product.slug` from `name`, `page.slug` default `slug`); the Blocks rich-text editor
  (`article.content`); required, min and max length (`seo.metaTitle` max 60,
  `seo.metaDescription` min 50, `article.description` required, `logo.image` required); create,
  save, delete, duplicate (clone); the side panel with created/updated by and when; unsaved-change
  guard; media fields shown read-only until 08.
- Source: EditView `Header` 732, `FormLayout` 288, `InputRenderer` 398, `Panels` 195, `UID` 304,
  `BlocksInput` 4,028, CM hooks 2,841, server `uid` 157, `core/src/services/entity-validator`
  1,444. Excluded: `Wysiwyg` (1,896, markdown rich text, unused by LaunchPad). Edit layout
  configuration (`EditConfigurationPage`, 143) is covered by YAML.
- Left after Vantage: medium. The desktop Details form is given; the Blocks editor and the slug
  generator are ours, on the web.

## 03 Relations

- Features: relation picker with search (to-one and to-many); ordered to-many lists with drag to
  reorder; connect and disconnect; open a related entry in a modal; relations from a component to
  a content type; draft/published badge on each related entry; product↔plan and
  product↔category as two-sided relations.
- Tables (link tables, ordered): `article_category` (many-to-many), and from components
  `social_media_card_logo`, `brands_logo`, `faq_block_faq`, `pricing_plan`,
  `related_articles_article`, `related_products_product`, `testimonials_testimonial`. Names are a
  proposal for the analyst. `plan.product`, `category.product`, `navbar.logo`, `footer.logo` are
  plain references (no link table).
- Specced 2026-12-16: `agents/chunks/03-relations/` (storage.md has the key scheme that replaces
  the multi-key `keys:` of the decision below: one hook-set `entry_key` / `draft_key` per row).
  Component link tables move to chunk 04.
- Source: FormInputs `Relations` 2,435, server `controllers/relations.ts` 483, part of
  document-service `transform` (1,287, shared with 04).
- Left after Vantage: small on the desktop (references and relation tabs), medium on the web
  (the ordered picker).

## 04 Components

- Features: single components (`seo`, `navbar`, `footer`, `CTA`); repeatable components
  (`perks`, `CTAs`, `steps`, `launches`, links) with add, remove, drag to reorder, collapse;
  nested components (features → graph card → top items; form-next-to-section → form → inputs);
  the same component used by several parents (`shared.button`, `shared.link`, `shared.user`,
  `shared.perks` used twice on one parent as `perks` and `additional_perks`); required fields
  inside components; seed import of component rows.
- Tables: one per component type, 32 (cards 4, dynamic-zone 12, global 2, items 4, shared 10),
  each with a parent reference and an order column.
- Source: FormInputs `Component` 3,145, document-service `components.ts` 1,145, CM
  `services/components.ts` 126.
- Left after Vantage: medium. The shared-parent case is a design question (see "Couldn't place").

## 05 Dynamic zones

- Features: add a block from a picker grouped by category; reorder blocks; delete; collapse;
  per-type allowed lists (page 10 types, blog-page and product-page 12, article 2, product 2);
  seed import of the zones.
- Tables: `block` (owner, zone field, position, component type, component row).
- Seed: 85 dynamic-zone blocks (corrected by the 05 analyst from 89) across 12 block types (related-products 20, cta 12,
  related-articles 11, brands 8, pricing 8, others 4 each, testimonials 2).
- Source: FormInputs `DynamicZone` 1,370; storage shared with 04.
- Left after Vantage: medium; the block picker and ordering are ours.

## 06 Draft & publish

On for article, global, page, plan, product, redirection, testimonial; off for blog-page,
category, faq, logo, product-page.

- Features: status Draft / Published / Modified in list and edit view; publish; unpublish;
  discard draft changes; save without publishing; required fields enforced only on publish;
  warning when publishing an entry whose relations are still drafts; bulk publish and unpublish
  from the list (with the validation table); first-published date.
- Source: `DocumentActions` 1,698, `DocumentStatus` 42, ListView `BulkActions` 1,033,
  document-service `draft-and-publish.ts` 100, `first-published-at.ts` 41,
  `publication-filter.ts` 22, CM `document-metadata.ts` 500.
- Left after Vantage: large. Strapi keeps a draft row and a published row per document; how we
  store the published copy (and its components and blocks) is the chunk's main design decision.

## 07 Translations (i18n)

Localized: every type except `logo` and `redirection`. Locales in the seed: en (default), fr.

- Features: locale switcher in list and edit view; the locales column in the list; create a
  translation of an entry; fill in from another locale; non-localized fields kept the same across
  locales; publish or unpublish several locales at once; delete one locale version; the default
  locale; translator view of what is missing in a locale; relations and media per locale.
- Tables: `locale`; each localized table gets document id and locale columns (design for the
  analyst).
- Source: i18n admin 3,858 and server 3,378, minus Strapi AI translations (~570) and GraphQL (93);
  document-service `internationalization.ts` 213. The locales settings page (Create, Edit,
  Delete, LocaleTable, ~800) is covered by YAML (a `locale` binder on the desktop).
- Left after Vantage: medium to large (the document/locale identity, fill-from-locale).

## 08 Media Library

- Features: folder tree and breadcrumbs; create, rename, move, delete folders; upload by drag and
  drop and from a URL; upload progress; grid and list view; sort and filter (type, date); search;
  file details: name, alternative text, caption, replace file, download, copy link; bulk move and
  delete; image formats (thumbnail, small, medium, large) generated on upload; size optimisation
  and auto-orientation; the media picker in the edit view (single, multiple, allowed types);
  where a file is used; storage in GCS through its S3 interface (`object-store`).
- Tables: `file`, `folder`, `file_format` (or formats on `file`), `file_usage` (which entry and
  field uses which file). Proposal for the analyst.
- Seed: 3 folders (logos, users, meta-images), 43 files, 115 asset files including formats.
- Source: upload server 10,373 minus MCP 1,861, Strapi AI ~540, metrics and GraphQL ~290, about
  7,700; admin: the new Media Library is the default in 5.66 (pages 14,989, components 4,186,
  services 1,609, store, hooks, utils ~1,560; about 22,300). The legacy UI (`legacy/`, 11,152)
  is behind `useLegacyMediaLibrary`; LaunchPad on 5.58 may still show the legacy one. Check in the
  running copy. Media settings (responsive formats, optimisation) are covered by YAML.
- Left after Vantage: large. Vantage gives uploads, file stores and thumbnails
  (`vantage-actions/references/files.md`, `file-stores.md`); the library screens are ours.

## 09 Editorial roles: creators, reviewers, translators

The web UI per person: Strapi's default admin roles Author (creates, edits only own entries, no
publish), Editor (edits and publishes all), Super Admin; translators limited to some locales.

- Features: role definitions in YAML (who reads, creates, edits, publishes, per type, per locale,
  per field); "own entries only" rule for authors; per-locale rights for translators; a creator's
  home (my drafts, recently edited); a reviewer's queue (modified and draft entries waiting to be
  published); a translator's queue (entries missing a locale or changed in the default locale
  since); hiding actions a role can't do; the 403 state.
- Source: CM `permission-checker.ts` 146, `permission.ts` 94, `features/DocumentRBAC.tsx` 183,
  i18n permissions 356, admin Home 798, CM homepage 501. The Roles UI (5,671) and Users UI
  (1,368 + EE 251) are covered by YAML.
- Left after Vantage: medium. Roles and rules are Vantage's; the three worklists are ours.
  Strapi CE has no "review" step of its own: reviewing here means "may publish". A real review
  step is Strapi's paid Review Workflows (see the decision list below).

## 10 Strapi-compatible REST API (postponed by the user)

`/api/<plural>` with filters, populate, sort, pagination, locale, status; single types; the
users-permissions Public role (30 permissions in the seed); LaunchPad's custom populate
middlewares (`src/api/*/middlewares`, 838 lines with routes and controllers); `api.ts` limits
(default 25, max 100, withCount). Needs the FEEDBACK.md request for project-defined routes.
Source: `core/src/core-api` 2,582, `utils` convert-query-params 813, sanitize 942, validate
1,441, users-permissions server ~3,500 of 5,549 (the rest is end-user auth, "Around the
request").

## 11 Preview (postponed: needs 10)

LaunchPad uses it: `config/admin.ts` maps page, product, product-page, article and blog-page to
frontend paths, and Next.js has `/api/preview` and `/api/exit-preview` (draft mode). Features:
Preview button in the edit view; draft or published version; the side-by-side preview page;
per-locale URL. Source: CM preview admin 1,454, server 2,226. The side-by-side live preview with
inline editing is the paid `cms-advanced-preview`.

## Strapi features and what LaunchPad exercises

For the user to decide what the reference site should also demonstrate.

| Strapi feature | plan | LaunchPad uses it | where it goes |
|---|---|---|---|
| Collection and single types | free | yes: 9 collection, 3 single | 01 |
| Relations (1-1, 1-n, n-1, n-n, from components) | free | yes | 03 |
| Components, nested, repeatable | free | yes: 32 types, 3 levels deep | 04 |
| Dynamic zones | free | yes: 5 types have one | 05 |
| Draft & publish | free | yes: 7 of 12 types | 06 |
| i18n | free | yes: en and fr, 10 of 12 types | 07 |
| Media Library, image formats | free | yes: 3 folders, 43 files | 08 |
| UID fields, Blocks rich text, JSON, enumerations | free | yes | 02 |
| Markdown rich text (Wysiwyg) | free | no | not planned |
| Admin roles Author / Editor / Super Admin | free | default roles only, no extra users seeded | 09 |
| Users & permissions (Public role on the API) | free | yes: Public role with find/findOne | 10 |
| End-user sign-up and login (users-permissions) | free | no: Next.js `sign-up` page is static | Around the request |
| Preview | free (basic) | yes: handler in `config/admin.ts` | 11 |
| Live / side-by-side preview with editing | paid (Growth) | no | 11, if chosen |
| Review workflows (stages, assignees) | paid (Enterprise) | no: the seed has Strapi's auto-created "Default" workflow (To do, In progress, Ready to review, Reviewed) assigned to no content type | candidate, user to decide; fits "reviewers" |
| Content history (versions, restore) | paid (Growth) | no | candidate; Vantage's audit trail covers "who changed what" |
| Releases (publish a set together, schedule) | paid (Growth) | no | candidate |
| Audit logs | paid (Enterprise) | no | Vantage built-in (`log_changes`), desktop only |
| SSO | paid (Enterprise) | no | Around the request |
| Custom order of list entries | future flag | no | candidate (small) |
| Strapi AI (alt text, translations) | paid | no | Around the request |
| SEO plugin (`@strapi/plugin-seo`, marketplace) | free plugin | installed in package.json, uses the `shared.seo` component | the component is in 04; the plugin's SEO-check panel is Around the request |
| GraphQL plugin | free | no | not planned |
| Content Manager / Media MCP server | free | no | Around the request (Vantage has its own MCP) |

Candidate chunk sizes if the user picks them: review workflows 4 screens / 2 tables / 7,600;
content history 2 / 1 / 3,400; releases 4 / 2 / 12,200; custom order 0 / 0 / 1,550.

## Covered by Vantage YAML (desktop app, no screens rebuilt)

- Content-Type Builder (admin 23,596, server 7,272): `table/*.yaml`.
- Admin roles and permissions (Roles 5,671): Vantage roles and rules.
- Admin users (Users 1,368, EE 251): a binder over the person table.
- Configure the view for lists, edit forms and components (866 + 143 + 201): page and form YAML.
- Locales settings (~800): a `locale` binder.
- Media Library settings (responsive formats, optimisation, auto-orientation): YAML settings.
- Users & permissions roles, providers, email templates, advanced settings (admin 782).
- Review workflow stages, if the user picks that candidate.

## Around the request

Not in any chunk. Recommendation: leave out unless the user picks one.

- Admin registration of the first Super Admin, invite and accept, forgot and reset password
  (Auth 1,348)
- Profile page and active sessions page (522, 293)
- Onboarding: use-case page (179), guided tour (1,606), NPS survey, "promote EE" banners, the
  LaunchPad demo welcome widget (`src/admin/app.tsx`)
- Admin home page widgets of Strapi (798 + 501), beyond the role worklists in 09
- Marketplace and Installed plugins (123), purchase pages (~410)
- Email plugin and providers (1,581)
- API tokens (1,233), admin tokens (608), transfer tokens (635) and data transfer (10,166)
- Webhooks (1,681)
- Application info / overview settings (1,684, EE 596)
- SSO (298 and the EE auth pages)
- End-user auth of users-permissions: register, login, email confirmation, providers
- Strapi AI for media metadata and translations
- Strapi's MCP servers (Content Manager 3,672, upload 1,861)
- Strapi Cloud, Sentry and Documentation plugins
- The SEO plugin's analysis panel
- Strapi Releases' `releases.publish` webhook, telemetry, the purchase page, `unstable_addGroupBy`
- The end-user `User` collection type of users-permissions (listed in Strapi's Content Manager menu)

## Decided (2026-12-16, with the user)

- **One component type under several parents.** One table per component type, with one nullable
  parent column per place it can live in (`hero_id`, `cta_id`, `plan_id`; `plan_perks_id` and
  `plan_additional_perks_id` for the two perk fields) and an order column. Each parent shows its
  components as a plain relation; a hook checks exactly one parent is set.
- **Draft and published copies.** Two rows per document and locale, as Strapi does: `document_id`,
  `locale`, `published_at`. Edits touch the draft row only; publish is an atomic action that
  copies the draft, with its components and blocks, over the published row.
- **Document identity across locales and states.** Relations store the target's `document_id`;
  a read picks the target row in the same locale and status (multi-key `keys:` on the reference).
- **Strapi's own table names**: confirmed in `data.db` (`components_dynamic_zone_heroes`,
  `*_cmps`, `*_lnk`).

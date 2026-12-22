# 10 Strapi-compatible REST API: features

Specced 2026-12-22 (analyst) on Vantage 1.21.6 from Strapi's source (`refs/strapi` v5.66:
`core-api`, `utils/convert-query-params.ts`, `pagination`, `sanitize`, `validate`),
LaunchPad's four frontends (`refs/launchpad/{next,astro,nuxt,tanstack}`, every call site) and
its custom populate middlewares, and **90 golden request/response pairs captured from the
running reference Strapi** (LaunchPad on Strapi 5.58, Postgres): `fixtures/`. Two probes on the
desktop (copies in `experiments/`, reverted) confirmed the design's three load-bearing facts:
`path: /` with `GET /api/{plural}` routes, a session-less run reading through an `app.name`
branch of the editorial rule, and a `postgres: rhai:` query table taking JSON args.

Notes: `notes/overview.md` (start here), `query-params.md`, `response-shape.md`,
`populate-and-performance.md`, `access-and-tokens.md`, `writes.md`, `end-user-auth.md`,
`deployment-switch-benchmark.md`, `contract-tests.md`. Parked tests: `scenarios/strapi-translator.yaml`
(translator logic), `scenarios/strapi_contract.mjs` (ours vs golden; self-test against Strapi:
90/90).

Where: no screens; one desktop page (API tokens). Proposed rounds: **R1** reads LaunchPad needs
(the 23 `lp-*` goldens, scalars, components, zones, presets, Public role, placeholders for media
and relations) · **R2** the documented core (`core-*`, `err-*`), API tokens, the performance
pass · **R3** writes (Q3) · relations and media complete when 03 and 08 land.

| feature | LaunchPad uses | Strapi source | our design | round | status | test | notes |
|---|---|---|---|---|---|---|---|
| `api/strapi.yaml` at `path: /`, routes `GET/POST/PUT/DELETE /api/{plural}[/{documentId}]`, `GET /uploads/{file}`, `auth: none` | all four | `core-api/routes/index.ts` | five generic actions + `lib/strapi.rhai` | R1 | not yet | contract | overview.md (probe-verified) |
| Editorial rule branch for `app.name == "strapi"` (reads open, writes refused) | | | `datasource/contrapi.yaml` | R1 | not yet | curl | overview.md (probe-verified) |
| `table/strapi_rows.yaml`: one generic read (JSON rows, count, order) | | document service | query table, bound params | R1 | not yet | contract | populate-and-performance.md |
| Route names → tables (12 types, collection/single), unknown → 404 NotFoundError | all | `core-api/routes` | `strapi::route` | R1 | not yet | routes-and-names | response-shape.md |
| Collection `find`: `{ data: [...], meta.pagination }` | all | `controller/collection-type.ts:find` | `strapi_find` | R1 | not yet | lp-* | |
| `findOne` by documentId; 404 when missing or not in that status/locale | Next `fetchDocument` | `findOne` | `strapi_find_one` | R1 | not yet | lp-article-findOne-en, err-findOne-* | |
| Single types `GET /api/global|blog-page|product-page`; 404 in an unknown locale | all | `controller/single-type.ts` | `strapi_find` | R1 | not yet | lp-global-*, err-single-missing-locale | |
| Document shape v5: flat, `id`, `documentId`, scalars, timestamps `…Z`, `locale`; blocks/JSON as JSON | all | `transform.ts`, sanitize | `strapi::doc` | R1 | not yet | lp-*, routes-and-names | response-shape.md |
| Strapi names (`metaTitle`, `URL`, `CTA`, `CTAs`, `Title`), component uids `dynamic-zone.*` | all | schemas | `api_name`, `component_uid` | R1 | not yet | routes-and-names | |
| Components (single, repeatable, nested) with integer ids | all | `components.ts` | batched by parent column | R1 | not yet | lp-global-en, core-plans-* | |
| Dynamic zones with `__component`, zone order, `on` fragments | page, article, product, blog-page, product-page | `convertPopulateObject` | `block` then per type | R1 | not yet | lp-pages-*, populate-forms | |
| LaunchPad's six populate presets override the client's populate | all | `src/api/*/middlewares` | `populate_preset(t)`, listed in `/openapi.json` descriptions | R1 | not yet | populate-preset-wins | anti-pattern noted |
| `localizations` (other locales, same status) | all (localized slugs) | i18n | one read per level | R1 | not yet | lp-pages-homepage-en | |
| `locale`: default, `*`, unknown, and `filters[locale]` overriding it | Next/TanStack send `filters.locale` | i18n + filters | plan rule | R1 | not yet | plan-locale-*, core-locale-* | query-params.md |
| `status=draft|published` at every level; ignored on types without D&P | all (preview) | `convertStatusParams` | plan + query table | R1 | not yet | plan-dp-default | |
| Filters: `$eq` (implicit), `$eqi $ne $nei $lt $lte $gt $gte $in $notIn $contains $notContains $containsi $notContainsi $startsWith(i) $endsWith(i) $between $null $notNull $and $or $not`; `id`, `documentId` | `$eq` | `convertFiltersQueryParams`, operators | condition tree → SQL | R1 (`$eq`), R2 (rest) | not yet | plan-filters, core-f-* | |
| Component filters (`filters[perks][text]…`) | | | `comp` node → EXISTS | R2 | not yet | filter-component, core-f-component | |
| Relation filters (`filters[product][slug]…`) | | | `rel`/`link` nodes | after 03 | not yet | filter-relation-before-03, core-categories-relation-filter | answers no rows until 03 |
| `sort` (string, comma list, array, object; asc/desc any case), stable by id | Nuxt `publishedAt:desc` | `convertSortQueryParams` | plan.order | R1 | not yet | plan-sort-fields-paging | |
| `fields` (string, array, `*`; id/documentId always) | | `convertFieldsQueryParams` | plan.select | R2 | not yet | core-categories-fields-sort | |
| `pagination` page/pageSize, start/limit, withCount, default 25, max 100, `page=0` → 1 | Astro loader | `service/pagination.ts`, `config/api.ts` | plan.paging; count in the same read | R1 | not yet | plan-sort-fields-paging, core-faqs-* | |
| `populate`: `*`, string/array, object with `fields`/`filters`/`sort`/`populate`, `on` | (presets) | `convertPopulateQueryParams` | `populate_tree` | R2 | not yet | populate-forms, core-*populate* | |
| Errors `{ data: null, error: { status, name, message, details } }`: 400 Invalid key (+path, param), PaginationError, 401, 403, 404 | | `errors.ts`, validators | `strapi::error` | R1/R2 | not yet | filter-*, sort-*, fields-unknown, err-* | query-params.md |
| Batched reads: one per table per populate level, no N+1; budget per golden request | | | `read_plan` | R2 | not yet | read-plan-budget, query_log | populate-and-performance.md |
| Media fields: placeholder file object (`data:` SVG) until 08; real files and `/uploads/{file}` redirect after | all (images) | upload plugin | `media_placeholder()` | R1 / 08 | not yet | media-placeholder | Q2 |
| Relations (to-one, to-many, inverse, in components and zones) | all (categories, plans, related, brands, faqs, testimonials, logos) | `_lnk` tables | by document id, same locale, request status | after 03 | not yet (waits for 03) | contract (gaps allowed) | 03 being re-specced |
| Public role: find on 12 types, findOne on 9 collections, no writes (403) | all | users-permissions | `public_permissions()` | R1 | not yet | access | access-and-tokens.md |
| Drafts readable without a token (Strapi's behaviour), behind `app.strapi_public_drafts` | preview in all four | | switch | R1 | not yet | access | Q1 |
| API tokens (read-only, full-access, custom), `Authorization: Bearer`, 401 on bad/expired/revoked; issued in the desktop | | `admin::api-token` | `api_token` table, `issue_api_token`, desktop page | R2 | not yet | access, curl | access-and-tokens.md |
| Writes: POST, PUT, DELETE with `data`, `status=published`, locales (scalars) | none | `collection-type.ts` | three actions on `lib/content.rhai` | R3 | postponed | strapi-writes (parked) | Q3 |
| Writes of components, zones, relations | none | `components.ts` | | | postponed | | Q3 |
| End-user auth: `/api/auth/local`, `/register`, `/api/users/me` | Astro, Nuxt, TanStack | users-permissions | blocked: no password check outside the session identity | | postponed | | end-user-auth.md, Q9 |
| `strapi-encode-source-maps` (stega markers in draft) | all (preview) | `content-source-maps` | ignored | 11 | postponed | | chunk 11 |
| `_q` search, `populate[x][count]`, `publicationFilter`, `hasPublishedVersion` | none | | 400 / ignored | | postponed | | Q6 |
| Contract tests against the golden files | | | `strapi_contract.mjs` | R1–R2 | parked (script written, self-test 90/90 on Strapi) | | contract-tests.md |
| Switch LaunchPad by env (`NEXT_PUBLIC_API_URL`, `STRAPI_URL`, `VITE_STRAPI_URL`) | all | | no frontend change | R1 | not yet | manual | deployment-switch-benchmark.md |
| Deployment on vantage-server (second listener in the image) | | | `VANTAGE_API=admin=…,strapi=…` | | blocked (server 1.21.1 lacks routes) | | Q10 |
| Performance comparison (same data, Postgres, `oha`, cold/warm, p50/p95/p99) | | | method fixed | later | not yet | `benchmark.md` | deployment-switch-benchmark.md |

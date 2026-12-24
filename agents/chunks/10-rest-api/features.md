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

**Built 2026-12-24** (implementer, on vantage-server 1.21.5 and the desktop): `api/strapi.yaml`,
`action/strapi_{find,find_one,create,update,delete}.yaml`, `lib/strapi.rhai`,
`table/strapi_rows.yaml`, `table/api_token.yaml` + `page/api_token.yaml` (Settings › API tokens,
`issue_api_token`, `api_token_form`, `api_token_issued`), the editorial rule's `strapi` branch.
Tests: `tests/scenarios/strapi-translator.yaml` (29 steps green), `tests/strapi/contract.mjs`
over `tests/strapi/golden/` (moved from `fixtures/`), `tests/access/strapi_api.yaml`. Local stack
run: `stack/stack-check.sh`; measurements: `tools/measure.mjs`, `stack/measure-*.tsv`, NOTES.md.
Curl checks (desktop, 2026-12-24): no token `GET /api/faqs` 200, `POST /api/faqs` 403
ForbiddenError, `GET /api/blog-page/x` 404; `Bearer nonsense` 401 UnauthorizedError; read-only
token `GET` 200, `PUT` 403; the same token revoked 401, a full-access token past `expires_at`
401; full-access create (faq 201, plan draft 201, plan with status published 201: two rows),
update (200, only the field sent changes), update + publish, a new locale through PUT, slug taken
400 with the hook's words, `perks` in data 400 "not supported by contrapi yet", missing `data`
400, DELETE of one locale 204 (the other stays), `locale=*` 204, missing 404; `api_token` is in
no API (`/v1/schema` and `/openapi.json`). Drafts with `strapi_public_drafts` off: covered by the
scenario `access` (403), not toggled live. LaunchPad switch (Next, `NEXT_PUBLIC_API_URL` = the
desktop API): home, a blog article and a product page render (`shots/`); sections fed by
relations (testimonials, brands, pricing plans, related products/articles) are empty
until 03.

Where: no screens; one desktop page (API tokens). Proposed rounds: **R1** reads LaunchPad needs
(the 23 `lp-*` goldens, scalars, components, zones, presets, Public role, placeholders for media
and relations) · **R2** the documented core (`core-*`, `err-*`), API tokens, the performance
pass · **R3** writes (Q3) · relations and media complete when 03 and 08 land.

| feature | LaunchPad uses | Strapi source | our design | round | status | test | notes |
|---|---|---|---|---|---|---|---|
| `api/strapi.yaml` at `path: /`, routes `GET/POST/PUT/DELETE /api/{plural}[/{documentId}]`, `GET /uploads/{file}`, `auth: none` | all four | `core-api/routes/index.ts` | five generic actions + `lib/strapi.rhai` | R1 | built | contract | overview.md (probe-verified) |
| Editorial rule branch for `app.name == "strapi"` (reads open, writes refused) | | | `datasource/contrapi.yaml` | R1 | built | curl | overview.md (probe-verified) |
| `table/strapi_rows.yaml`: one generic read (JSON rows, count, order) | | document service | query table, bound params | R1 | built | contract | populate-and-performance.md |
| Route names → tables (12 types, collection/single), unknown → 404 NotFoundError | all | `core-api/routes` | `strapi::route` | R1 | built | routes-and-names | response-shape.md |
| Collection `find`: `{ data: [...], meta.pagination }` | all | `controller/collection-type.ts:find` | `strapi_find` | R1 | built | lp-* | |
| `findOne` by documentId; 404 when missing or not in that status/locale | Next `fetchDocument` | `findOne` | `strapi_find_one` | R1 | built | lp-article-findOne-en, err-findOne-* | |
| Single types `GET /api/global|blog-page|product-page`; 404 in an unknown locale | all | `controller/single-type.ts` | `strapi_find` | R1 | built | lp-global-*, err-single-missing-locale | |
| Document shape v5: flat, `id`, `documentId`, scalars, timestamps `…Z`, `locale`; blocks/JSON as JSON | all | `transform.ts`, sanitize | `strapi::doc` | R1 | built | lp-*, routes-and-names | response-shape.md |
| Strapi names (`metaTitle`, `URL`, `CTA`, `CTAs`, `Title`), component uids `dynamic-zone.*` | all | schemas | `api_name`, `component_uid` | R1 | built | routes-and-names | |
| Components (single, repeatable, nested) with integer ids | all | `components.ts` | batched by parent column | R1 | built | lp-global-en, core-plans-* | |
| Dynamic zones with `__component`, zone order, `on` fragments | page, article, product, blog-page, product-page | `convertPopulateObject` | `block` then per type | R1 | built | lp-pages-*, populate-forms | |
| LaunchPad's six populate presets override the client's populate | all | `src/api/*/middlewares` | `populate_preset(t)`, listed in `/openapi.json` descriptions | R1 | built | populate-preset-wins | anti-pattern noted |
| `localizations` (other locales, same status) | all (localized slugs) | i18n | one read per level | R1 | built | lp-pages-homepage-en | |
| `locale`: default, `*`, unknown, and `filters[locale]` overriding it | Next/TanStack send `filters.locale` | i18n + filters | plan rule | R1 | built | plan-locale-*, core-locale-* | query-params.md |
| `status=draft|published` at every level; ignored on types without D&P | all (preview) | `convertStatusParams` | plan + query table | R1 | built | plan-dp-default | |
| Filters: `$eq` (implicit), `$eqi $ne $nei $lt $lte $gt $gte $in $notIn $contains $notContains $containsi $notContainsi $startsWith(i) $endsWith(i) $between $null $notNull $and $or $not`; `id`, `documentId` | `$eq` | `convertFiltersQueryParams`, operators | condition tree → SQL | R1 (`$eq`), R2 (rest) | built | plan-filters, core-f-* | |
| Component filters (`filters[perks][text]…`) | | | `comp` node → EXISTS | R2 | built | filter-component, core-f-component | |
| Relation filters (`filters[product][slug]…`) | | | `rel`/`link` nodes | after 03 | partly (accepted, matches no rows until 03) | filter-relation-before-03, core-categories-relation-filter | answers no rows until 03 |
| `sort` (string, comma list, array, object; asc/desc any case), stable by id | Nuxt `publishedAt:desc` | `convertSortQueryParams` | plan.order | R1 | built | plan-sort-fields-paging | |
| `fields` (string, array, `*`; id/documentId always) | | `convertFieldsQueryParams` | plan.select | R2 | built | core-categories-fields-sort | |
| `pagination` page/pageSize, start/limit, withCount, default 25, max 100, `page=0` → 1 | Astro loader | `service/pagination.ts`, `config/api.ts` | plan.paging; count in the same read | R1 | built | plan-sort-fields-paging, core-faqs-* | |
| `populate`: `*`, string/array, object with `fields`/`filters`/`sort`/`populate`, `on` | (presets) | `convertPopulateQueryParams` | `populate_tree` | R2 | built | populate-forms, core-*populate* | |
| Errors `{ data: null, error: { status, name, message, details } }`: 400 Invalid key (+path, param), PaginationError, 401, 403, 404 | | `errors.ts`, validators | `strapi::error` | R1/R2 | built | filter-*, sort-*, fields-unknown, err-* | query-params.md |
| Batched reads: one per table per populate level, no N+1; budget per golden request | | | `read_plan` | R2 | built | read-plan-budget, query_log | populate-and-performance.md |
| Media fields: real Strapi file objects from the `file` row (full public `url`, `formats`; architect 2026-12-24); no `/uploads/{file}` redirect (our addresses are full, nothing asks for `/uploads/`) | all (images) | upload plugin | `file_doc()` (lib/media.rhai `strapi_file`) | R1 / 08 | built | media-file | Q2 |
| Relations (to-one, to-many, inverse, in components and zones) | all (categories, plans, related, brands, faqs, testimonials, logos) | `_lnk` tables | by document id, same locale, request status | after 03 | built 2026-12-24 (incl. relation filters; one statement per populate level) | contract (no gaps; cross-locale seed links allowed), scenarios populate-to-one/-to-many | 03-relations/notes/populate.md |
| Public role: find on 12 types, findOne on 9 collections, no writes (403) | all | users-permissions | `public_permissions()` | R1 | built | access | access-and-tokens.md |
| Drafts readable without a token (Strapi's behaviour), behind `app.strapi_public_drafts` | preview in all four | | switch | R1 | built | access | Q1 |
| API tokens (read-only, full-access, custom), `Authorization: Bearer`, 401 on bad/expired/revoked; issued in the desktop | | `admin::api-token` | `api_token` table, `issue_api_token`, desktop page | R2 | built | access, curl | access-and-tokens.md |
| Writes: POST, PUT, DELETE with `data`, `status=published`, locales (scalars) | none | `collection-type.ts` | three actions on `lib/content.rhai` (`publish_draft`, the new shared `delete_rows`) | R3 | built (`locale`/`status` read from the body as well: a POST/PUT/DELETE route can't read its query string, FEEDBACK.md) | `tests/scenarios/strapi-writes.yaml` (lib `write_entry`: publishing needs the `publish` right, full-access or `<type>.publish`, and the review workflow's required stage, as publish_entries; refused before any write) + curl checks | Q3 |
| Writes of components, zones, relations | none | `components.ts` | | | postponed | | Q3 |
| End-user auth: `/api/auth/local`, `/register`, `/api/users/me` | Astro, Nuxt, TanStack | users-permissions | blocked: no password check outside the session identity | | postponed | | end-user-auth.md, Q9 |
| `strapi-encode-source-maps` (stega markers in draft) | all (preview) | `content-source-maps` | ignored | 11 | postponed | | chunk 11 |
| `_q` search, `populate[x][count]`, `publicationFilter`, `hasPublishedVersion` | none | | 400 / ignored | | built (`_q` and `populate[x][count]` 400; the other two ignored as unknown parameters) | | Q6 |
| Contract tests against the golden files | | | `tests/strapi/contract.mjs`, goldens moved to `tests/strapi/golden/` | R1–R2 | built: 90/90 on the 1.21.5 image (CI stack job), 86/90 on the desktop (4 = local data drift) | | contract-tests.md |
| Switch LaunchPad by env (`NEXT_PUBLIC_API_URL`, `STRAPI_URL`, `VITE_STRAPI_URL`) | all | | no frontend change | R1 | built | manual | deployment-switch-benchmark.md |
| Deployment on vantage-server (second listener in the image) | | | a second container of the same image, `VANTAGE_API=strapi` (`--static` isn't served with two APIs in one process, FEEDBACK.md) | | built on vantage-server 1.21.5 (CI stack job; production deploy not done) | stack-check.sh | Q10 |
| Performance comparison (same data, Postgres, `oha`, cold/warm, p50/p95/p99) | | | method fixed | later | not yet (our own query counts and p50/p95 in NOTES.md) | `benchmark.md` | deployment-switch-benchmark.md |

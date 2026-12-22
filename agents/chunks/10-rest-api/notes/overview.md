# Strapi-compatible REST API: the design

LaunchPad's four frontends switch from Strapi to contrapi by changing one URL (STRAPI_URL /
NEXT_PUBLIC_API_URL) and must render the same. This note is the shape of the whole chunk; the
other notes are its parts:

| note | covers |
|---|---|
| `query-params.md` | `filters`, `sort`, `fields`, `pagination`, `locale`, `status`: parsing, validation, the errors |
| `response-shape.md` | the JSON: documents, components, dynamic zones, relations, media, localizations, names |
| `populate-and-performance.md` | `populate` (`*`, arrays, objects, `on`), LaunchPad's fixed populate presets, how reads are batched, the query budget |
| `access-and-tokens.md` | the Public role, API tokens, drafts over the API, the editorial rule's branch |
| `writes.md` | POST / PUT / DELETE (API tokens only; LaunchPad sends none) |
| `end-user-auth.md` | `/api/auth/local`, `/api/auth/local/register`, `/api/users/me` (Astro, Nuxt, TanStack call them) |
| `deployment-switch-benchmark.md` | vantage-server, pointing LaunchPad at contrapi, the performance comparison |
| `contract-tests.md` | golden files, how ours are compared, the allowed differences |

## What Vantage already does

- HTTP routes with a method and `{name}` path parameters, answered by a `kind: script` action
  that reads `args` (query string with bracket nesting, path parameters, JSON body) and answers
  with `respond(status, body, headers)`: `kind: rest` `routes:` (Vantage 1.21.6, desktop;
  FEEDBACK.md "kind: rest can't serve a route…", fixed). Nothing to build.
- Nested query strings: `filters[$or][0][slug][$eq]=a` arrives as
  `args.filters["$or"][0].slug["$eq"] == "a"`, `populate[0]=a&populate[1]=b` as an array, values
  as text. Verified by the probe (`experiments/zz_root_probe.*`). Nothing to build.
- `request.bearer` under `auth: none` (the `Authorization: Bearer` token, else `()`). Verified.
  Nothing to build: the token check is ours (access-and-tokens.md).
- Rate limits, CORS (`access-control-allow-origin: *`), request logs, the 30 s run limit, the
  `api:<name>` feed: the API's. Nothing to build.
- Query tables over Postgres with the `sql::` builder, bound parameters, `parse_json` of an
  argument, `count(*) over ()`, `to_jsonb(t)`: verified by the probe (`experiments/zz_strapi_rows.yaml`).
  Nothing to build beyond our one query table.
- The content model's catalogue: `lib/content.rhai` (`types()`, `localized()`,
  `draft_and_publish()`, `singles()`, `fields(t)`, `child_places(parent)`,
  `zone_components(t)`, `component_fields(k)`, `block_components()`, `default_locale(h)`). We
  read it; we don't copy it.
- Writes: the existing actions and hooks (`save_entry`, `create_entry`, `delete_entries`,
  `publish_entries`, `unpublish_entries`), their rules and audit. `writes.md` reuses them.

What is ours: the translator from Strapi's parameters to reads, the Strapi response shape, the
Public role / API token check, and LaunchPad's populate presets.

## What the original does (refs/strapi v5.66, LaunchPad on 5.58)

- Routes per content type from `core-api/routes`: collection `GET /api/:pluralName`,
  `GET /api/:pluralName/:documentId`, `POST`, `PUT /:documentId`, `DELETE /:documentId`;
  single `GET|PUT|DELETE /api/:singularName`. Unknown path: 404 `NotFoundError`.
- Controller (`core-api/controller/collection-type.ts`): `validateQuery` → `sanitizeQuery`
  (drops what the caller's permissions can't read) → service `find` (document service
  `findMany` + `count`) → `sanitizeOutput` → `transformResponse` (`{ data, meta }`).
- Service (`core-api/service/core-service.ts:getFetchParams`): `status` defaults to
  `published`. Pagination from `config/api.ts` (LaunchPad: `defaultLimit 25`, `maxLimit 100`,
  `withCount true`), `service/pagination.ts`.
- Parameters: `utils/src/convert-query-params.ts` (sort, fields, populate, filters, status,
  pagination), `utils/src/validate` (unknown keys are 400 `ValidationError` "Invalid key x"),
  `utils/src/sanitize` (private and password fields removed).
- LaunchPad overrides `ctx.query.populate` on `find` and `findOne` of article, blog-page,
  global, page, product-page and product (`strapi/src/api/*/middlewares/*-populate.ts`): the
  client's `populate` is **ignored** on those six; they always answer their deep preset.
- Public role (users-permissions): `find` on all 12 types, `findOne` on the 9 collections
  (27 rows in `up_permissions` for `public`, plus 7 auth actions). No `create`, `update`,
  `delete`. Two API tokens exist (Read Only, Full Access); their keys are hashed, not known.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| A route, controller, service and middleware file per content type (`src/api/<type>/…`, 4 files × 12), all generated boilerplate | One API file, five generic actions, one library; a new type is a catalogue line |
| A populate middleware per type that overwrites whatever the client asked, so `fields`/`populate` silently do nothing on six types | The same presets (compatibility), as data in one function (`populate_preset(t)`), said in each action's `description` (it shows in `/openapi.json`). A response header can't say it: `respond` sets only `cache-control`, `vary`, `content-language`, `www-authenticate`, `location` and cookies |
| The Public role may read drafts: `?status=draft` needs no token (fixtures `lp-*-draft`) | Kept for LaunchPad compatibility, behind one switch; Q1 recommends locking drafts to API tokens |
| One query per relation per parent row in places (deep populate fans out), plus a separate `count` query | One read per table per populate level, batched with `IN`; the count rides on the page read (`count(*) over ()`) |
| API tokens are an admin settings page and a table of HMACs keyed with a salt | Tokens are rows in our own table, issued from the desktop, stored as SHA-256 (`access-and-tokens.md`) |

## Our design

### Files (names binding)

| file | what |
|---|---|
| `api/strapi.yaml` | `kind: rest`, `path: /`, the routes below, `auth: none` in every profile |
| `action/strapi_find.yaml` | `GET /api/{plural}`: a collection's list, or a single type's document |
| `action/strapi_find_one.yaml` | `GET /api/{plural}/{documentId}` |
| `action/strapi_create.yaml` | `POST /api/{plural}` (writes.md) |
| `action/strapi_update.yaml` | `PUT /api/{plural}/{documentId}` and `PUT /api/{plural}` for single types (writes.md) |
| `action/strapi_delete.yaml` | `DELETE /api/{plural}/{documentId}` and `DELETE /api/{plural}` (writes.md) |
| `action/strapi_media.yaml` | `GET /uploads/{file}`: a 302 to the file's public address (after chunk 08) |
| `lib/strapi.rhai` | the catalogue (API names, attribute names, component uids, presets, permissions) and the translator (parse, plan, read, populate, shape, errors) |
| `table/strapi_rows.yaml` | the one query table every read goes through (`populate-and-performance.md`) |
| `table/api_token.yaml` | on the `people` datasource; issued and revoked in the desktop (access-and-tokens.md) |
| `action/issue_api_token.yaml` | desktop: make a token, show it once |
| `page/api_token.yaml` + a menu entry | desktop: a binder over `api_token` (Settings → API tokens) |

### `api/strapi.yaml`

```yaml
# yaml-language-server: $schema=./api-schema-1.json
title: Strapi-compatible content API
kind: rest
path: /                                # Strapi's URLs are /api/<plural> and /uploads/<file>
actions: [strapi_find, strapi_find_one, strapi_create, strapi_update, strapi_delete, strapi_media]
routes:
  "GET /api/{plural}": strapi_find
  "GET /api/{plural}/{documentId}": strapi_find_one
  "POST /api/{plural}": strapi_create
  "PUT /api/{plural}": strapi_update               # single types
  "PUT /api/{plural}/{documentId}": strapi_update
  "DELETE /api/{plural}": strapi_delete            # single types
  "DELETE /api/{plural}/{documentId}": strapi_delete
  "GET /uploads/{file}": strapi_media              # after chunk 08
auth:
  local: none                                      # tokens are checked by lib/strapi.rhai
  ci: none
  prod: none
```

Why `path: /` and not `path: /api`: a route's first segment can't be a parameter
(`rest.md`), so under `/api` every type would need its own literal route and its own action
to know which type it serves. At `/` the first segment is the literal `api` and `{plural}` is
the second; the five generic actions get the type as `args.plural`. Verified on 1.21.6: all
eight routes answer, a literal route wins over `{plural}`, `/uploads/{file}` can answer 302
(`experiments/zz_root_probe.*`). Consequences: the API owns every path of its server (no
`media:`, no web frontend beside it; it runs on its own port, deployment note), and an unknown
path (`/api/a/b/c`, `/nothing`) answers Vantage's own 404 problem+json, not Strapi's error JSON
(an allowed difference, contract-tests.md).

No `entities:`: every operation is an action. No `rate_limit` by default (the benchmark would
measure the limiter, `deployment-switch-benchmark.md`); Q8 asks for production limits.

### The actions

Each is `kind: script`, `log_events: false` (reads only; the writes' audit is the hooks'),
with every parameter optional except the path ones, and a body of a few lines that hands
everything to the library:

```rhai
import "strapi" as strapi;
let out = strapi::find(#{ rows: (|a| table("strapi_rows", a).list()), token: table("api_token"),
                          locale: table("locale") }, args, request.bearer);
respond(out.status, out.body, out.headers)
```

(`table()` isn't available inside `lib/`; the body passes handles and a reader closure in, as
`lib/content.rhai` callers already do. If a closure that calls `table()` can't cross into the
module, pass `table("strapi_rows")`-shaped handles per call instead; first thing to check.)

`params:` declare `plural` and `documentId` as `{ type: string }`, and `filters`, `populate`,
`fields`, `sort`, `pagination` without a type (they are maps, arrays or text), `locale`,
`status` as `string`. Strapi's rarely used `_q` (search) is refused as an unknown parameter
(Q6). Any other top-level parameter is ignored, as the reference does (fixture
`err-unknown-param`).

### The editorial rule's branch (datasource/contrapi.yaml)

The datasource rule reads `session.roles`; under `auth: none` there is no session and every
read is refused (`rule contrapi.invariants.locale needs session.roles … this run is signed
out`, probe). So the rule script gets a first branch, before it reads `session`:

```rhai
if app.name == "strapi" {
  // The Strapi-compatible API: reads go through strapi_rows (no locale column, not guarded
  // here). It writes nothing; writes.md lifts this for its three actions with `exceptions:`.
  table.before_save(|record, stored| { throw "The content API changes nothing"; });
  table.before_delete(|id, row| { throw "The content API changes nothing"; });
  return;
}
```

Verified: with that branch the same probe read 14 FAQ rows with no session. Until `writes.md`
is built the branch refuses every write, so nothing reachable over `/api` can change content.

### Where it is checked

- Contract tests against the golden files (`contract-tests.md`): every `fixtures/*.json`.
- Business logic of the translator: parked scenarios `scenarios/strapi-translator.yaml`
  (pure functions of `lib/strapi.rhai`; no database).
- Access: `access-and-tokens.md` lists the curl checks (no token, bad token, read-only token
  writing, Public and drafts).
- Performance: `populate-and-performance.md` budgets, checked with `query_log` / `query_stats`.

## Dependencies on other chunks

| needs | from | until then |
|---|---|---|
| relation storage as 03's re-spec (in progress, 2026-12-22) names it: columns `plan.product_document_id`, `category.product_document_id`, `navbar.logo_document_id`, `footer.logo_document_id` (+ `*_position`); link tables `article_category`, `social_media_card_logo`, `brands_logo`, `faq_block_faq`, `pricing_plan`, `related_articles_article`, `related_products_product`, `testimonials_testimonial`; the catalogue `content::relation_fields`, `link_types`, `link_target` | 03 (being re-specced on Vantage 1.21 multi-key joins) | relation attributes answer `null` (to-one) / `[]` (to-many); `populate` on them is accepted; filters on them answer no rows. The translator reads relations by document id itself (populate-and-performance.md), so it needs only 03's **columns**, not its `references:` |
| media rows and public addresses | 08 (not built) | media attributes answer a placeholder file object (response-shape.md "Media") |
| `strapi-encode-source-maps: true` (draft preview markers) | 11 | ignored: strings come back without markers; LaunchPad strips them anyway |

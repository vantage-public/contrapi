# Contract tests: our answers against Strapi's golden files

> Built 2026-12-24: the golden files and `capture.sh` now live in `tests/strapi/golden/`, the
> script is `tests/strapi/contract.mjs` (run in CI's stack job). Media are compared since 08 is
> built: file addresses by their last segment (`media address`), or not at all where the stack has
> no bucket (`MEDIA_ADDRESSES=absent`, CI). Relations are compared since 03 is built
> (2026-12-24); only Strapi's cross-locale seed links are allowed (table below).

## What Vantage already does

- Scenario tests run actions and `lib/` functions on in-memory data (`test_run`); they can't
  run a Postgres query table's SQL, so they test the translator's pure functions only
  (`scenarios/strapi-translator.yaml`). Nothing to build.
- The API answers on a loopback URL (`api_status`); a plain HTTP client can replay requests.

## The golden files

`fixtures/<name>.json` = `{ request: { method, path }, status, headers: { content-type }, body }`,
captured from the reference Strapi (LaunchPad on Strapi 5.58, Postgres, 2026-12-22) by
`fixtures/capture.sh` from `fixtures/requests.txt` (read-only GETs; three refused writes that
change nothing; one bad token). 90 pairs:

- `lp-*` (23): every request shape LaunchPad's four frontends send (global en/fr/draft, pages by
  slug with `filters[locale]`, Astro/Nuxt `locale=` forms, products, product-page, blog-page,
  articles by locale/slug/sorted/paged, redirections, two `findOne`).
- `core-*` (49): the documented core: populate (`*`, array, object, nested filters, `on`
  through `*`, localizations), fields, sort forms, pagination (page, offset, count off, over
  max, `-1`), every filter operator incl. `$or $and $not $null $notNull $between $in $notIn
  $eqi $containsi $startsWith $endsWithi`, relation and component filters, `locale` default /
  `*` / filter override, single type with fields, `findOne` with fields and populate.
- `err-*` (18): 404s, 400s with their `details`, 403s for writes, 401 for a bad token.

Re-capture after a reseed of the reference: `agents/chunks/10-rest-api/fixtures/capture.sh`.

## The comparison (`scenarios/strapi_contract.mjs`, parked; Node 22, no packages)

`node agents/chunks/10-rest-api/scenarios/strapi_contract.mjs <contrapi-base-url>
[name-prefix]` replays every request in `requests.txt` against contrapi and compares with the
golden file after normalising both sides:

| difference | allowed? | how |
|---|---|---|
| JSON key order | yes | compared as parsed values |
| `createdAt`, `updatedAt`, `publishedAt` values | yes, when both are ISO strings or both `null` | replaced by `"<ts>"` / `null` |
| `id` of documents and components | yes, when both are integers | replaced by `"<id>"`; `documentId` must match exactly (same seed) |
| media objects (any object with `mime` and `url`) | yes until chunk 08 | both replaced by `"<media>"` (`null` stays `null`) |
| ~~relation attributes before chunk 03~~ | **no** since 2026-12-24 (03 built): relations and the relation filter are compared like everything else | — |
| cross-locale links in Strapi's seed | yes | a related item in another locale than its entry's (Strapi links rows; 03 stores by document and reads the entry's locale, `03-relations/notes/storage.md` "Seed") is expected as the entry-locale row of the same document, dropped when the list already has it or the document has none in that locale and version (reported as "cross-locale link (Strapi seed)"; 10 cases: French pricing plans, English categories' French articles) |
| error bodies of Vantage's own refusals (unknown path, malformed query string) | yes | status must match; body ignored when ours is `application/problem+json` and the case is listed below |
| `limit=-1` | yes | `core-testimonials-limit-all`: ours sends every row (query-params.md) |
| strings with source-map markers | n/a | not captured (no `strapi-encode-source-maps` header) |
| anything else | no | the diff is printed as JSON paths |

Listed problem+json cases: `err-unknown-collection` keeps Strapi's shape (our action answers
it); only paths outside `/api/{plural}[/{id}]` (none in the list) answer Vantage's 404.

Output: one line per request `PASS`, `PASS (allowed: media, ts)` or `FAIL <path>: expected …
got …`, and an exit code. The implementer runs it after each round and pastes the summary
into the chunk's review notes. CI runs it once vantage-server serves routes
(deployment-switch-benchmark.md).

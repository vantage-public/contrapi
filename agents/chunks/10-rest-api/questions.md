# 10 Strapi-compatible REST API: questions

No screen to open: the API has no UI. Each question names the request that shows it (run
against the reference, http://localhost:1337, and later against contrapi).

## Open

- Q1 (drafts without a token): Strapi lets anyone read every draft with `?status=draft`
  (`curl 'http://localhost:1337/api/articles?filters[locale][$eq]=en&status=draft'` lists the
  unpublished "(Draft) 5 Reasons…" with no token). LaunchPad's preview depends on it: all four
  frontends send `status=draft` without a token in draft mode. Recommended: keep it on for the
  switch (`app.strapi_public_drafts: true`, "works the same"), then turn it off and give each
  frontend a read-only token for preview (a one-line change in their Strapi client). Or: off
  from the start (preview breaks until the frontends send a token).
- Q2 (media before chunk 08): Next crashes on `null` images (blog cards, brands, testimonials,
  product page). Recommended: a grey placeholder image (a `data:` URL, no file service) for every
  media field until 08. Alternatives: `null` (those pages break), or do 08 before 10.
- Q3 (writes): LaunchPad never writes content. Recommended: build POST/PUT/DELETE last (round
  3), scalar fields only, for full-access tokens; components, zones and relations in writes
  later or never. Or: no writes at all over this API (the web admin is the only writer).
- Q4 (LaunchPad's populate presets): Strapi ignores the client's `populate` on article,
  blog-page, global, page, product-page and product, because LaunchPad's middlewares overwrite
  it. Recommended: keep exactly that (the frontends send no populate and expect the deep
  answer), documented in the API's description. Or: honour a client `populate` when
  given and use the preset only when none is sent (not what Strapi does).
- Q5 (performance fallback): if the deep article lists (124–340 KB, up to ~16 reads) miss
  the budget, let Postgres build the nested JSON in one statement for the preset shapes? Decide
  after measuring; no answer needed now.
- Q6 (rarely used parameters): `_q` (search), `populate[x][count]`, `publicationFilter`,
  `hasPublishedVersion`. LaunchPad uses none. Recommended: answer 400 "Invalid key" until
  someone needs one.
- Q7 (`limit=-1`): Strapi answers one row (a bug; `/api/testimonials?pagination[limit]=-1`).
  Recommended: we answer every row up to 100 and list it as an allowed difference.
- Q8 (rate limits in production): the reference has none. Recommended: none locally and in
  the benchmark; in production 50 requests/s per address with a burst of 200 (a Next server
  renders from one address).
- Q9 (end-user sign-in and sign-up): Astro, Nuxt and TanStack call `/api/auth/local`,
  `/api/auth/local/register` and `/api/users/me` (their Sign in / Sign up pages; Next doesn't).
  `chunks.md` put this "Around the request". Building it needs a Vantage function to check a
  password against a hash outside the admin sign-in (a FEEDBACK.md entry). Recommended: leave
  it out (those pages show "Something went wrong", content works), file the FEEDBACK entry, and
  revisit. Or: build it once Vantage can verify such passwords.
- Q10 (deployment): vantage-server 1.21.1 doesn't serve these routes, so the API runs only in
  the desktop app. Recommended: build and contract-test on the desktop now; deploy and run the
  real benchmark when a newer vantage-server ships (bump the image's pin). Or: wait with the
  whole chunk until the server is out.
- Q11 (the reference Strapi for the benchmark): it runs in `develop` mode today. For the
  comparison it must run built and in production mode on the same Postgres. OK to rebuild and
  run it that way (no data change)?

## Answered

From the user, 2026-12-22:
- Q10 timing: **wait for the server** — chunk 10 stays specced until vantage-server serves
  method/`{name}` routes.
- Q1 drafts: readable with `?status=draft` and no token, as in Strapi (for LaunchPad's preview).
- Q2 media: **build 08 (Media Library) first**, so image fields answer real media.
- Q9 end-user sign-in/sign-up: left out ("probably out of scope, since we implement a different
  auth anyway"); FEEDBACK.md entry filed.

Coordinator, 2026-12-22: Q3 writes last, scalar fields only; Q4 keep LaunchPad's populate
presets; Q6/Q7 as recommended (400 for `_q` and populate `count`; `limit=-1` up to 100); Q8 no
rate limit locally, 50/s burst 200 per address in production; Q11 the reference Strapi may run in
production mode for the benchmark (no data change).

(none yet)

## Postponed

- Strapi preview markers (`strapi-encode-source-maps: true`): chunk 11.
- Relations in answers and filters: wait for 03's storage (being re-specced on Vantage 1.21
  multi-key joins); the translator needs only 03's columns.

## Notes for the coordinator

- During the study the reference Strapi answered 401 to everything: its Postgres container
  (`launchpad-postgres-1`) had exited and its Docker network was gone. It was recreated with
  `docker compose up -d` in `refs/launchpad-docker` on the same volume (no data change).
- Probes (temporary, reverted; copies in `experiments/`): `api/zz_strapi_probe.yaml`,
  `action/zz_strapi_probe.yaml`, `table/zz_strapi_rows.yaml`, a two-line branch in
  `datasource/contrapi.yaml` (restored byte for byte), `api/zz_root_probe.yaml`,
  `action/zz_root_probe.yaml`.

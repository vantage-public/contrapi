# 08 Media Library: questions

The Strapi admin at http://localhost:1337/admin currently asks to register a Super Admin (the
reference moved to Postgres), so no question below can be shown on Strapi's live screen yet.

## Open

- Q2 (Size limit; upload-and-formats.md): Strapi allows 1 GB. With the bytes in buckets the
  limit is Vantage's one PUT of at most 100 MB. Recommended: 100 MB (`app.media_max_bytes`);
  LaunchPad's largest file is 0.6 MB.
- Q16 (Public path and LaunchPad's image blocks; serving-and-rest-shape.md "The four
  frontends"): all four frontends rewrite any image-block address whose path starts with
  `/uploads/` onto the Strapi host. **A (recommended)**: public objects under `media/`
  (`https://<cdn>/media/<hash>.<ext>`); blocks work as they are; LaunchPad's Next needs one
  added `images.remotePatterns` entry for the CDN host with `/media/**`. **B**: keep Strapi's
  `uploads/` path, so Next needs only `IMAGE_HOSTNAME`; image blocks then go to the REST API
  host, which would need a `GET /uploads/{file}` 302 to the CDN in chunk 10 (an `/uploads/`
  route, which you ruled out for the app; is the REST API different?).
- Q17 (Auth per profile; storage.md "The auth obstacle"): `auth:` takes only the literal `keys`
  or `identity` (a `${profile.…}` template fails the load, verified), datasource files have no
  per-profile switch, `identity` works only on GCS and the org forbids GCS keys. So local MinIO
  and production GCS can't share one file. **A (recommended now)**: the repo's two media
  datasource files use `keys` (MinIO, desktop and CI); the production image copies `auth:
  identity` versions from `deploy/gcs/` over them, with a pipeline check that the pairs differ
  only in `url`/`auth`/keys. **B**: `identity` everywhere and no MinIO (local work against the
  nonprod buckets; CI without buckets). **C**: a FEEDBACK.md request for `auth` per profile, filed
  with A or B.
- Q18 (Who may read the public bucket; infrastructure.md): **A (recommended)**: only the CDN
  (public access prevention stays on, the CDN fill account reads), so every file gets the
  security headers; check it in the Terraform plan. **B**: `allUsers` read on the public bucket
  (its own `storage.googleapis.com` address works too, without the headers).
- Q19 (Deleted or replaced files in the CDN): a deleted file's address keeps answering from
  CDN caches until the year-long cache ends (nothing links to it). Accept (recommended, as for
  any immutable asset), or invalidate the CDN on delete (a cloud call the app can't make today;
  manual)?
- Q20 (Download button): a browser ignores `download` on another origin's link, so Download
  opens images in a tab. Accept (recommended), or set `Content-Disposition: attachment` on a
  separate download copy (doubles storage)?
- Q14 (Strapi's live screens): register a Strapi admin again in the browser so the library,
  the drawer and the picker can be compared side by side during the UX review.

## Answered

From the user, 2026-12-22 (after the two-bucket redesign) — these override anything below:
- Q17 auth: **no MinIO**; GCS only, keyless (`auth: identity`) on every profile, so one set of
  datasource files. Locally: temporary buckets in the Non-Prod project (steel-beanbag-461019-t0)
  that the coordinator creates (the user: "create a temporary bucket in non-production gcp
  account"; "set it to a test-bucket which you need to create yourself. GCS only").
- Q16 public addresses: the app reads two profile variables, **`IMAGE_URL`** (the public base
  address files are served from) and **`IMAGE_BUCKET`** (the public bucket); production's cloud
  environment sets them. Key prefix stays `media/` (LaunchPad rewrites `/uploads/`).
- Q18 public bucket: readable by **everyone** (not only through the CDN). The SVG sandbox and
  nosniff headers therefore can't rely on the CDN alone — note it in infrastructure.md.
- Q2 size: **20 MB** default, configurable through the profile variable **`MAX_IMAGE`**.
- Coordinator: Q19 a deleted file may stay in CDN caches up to a year; Q20 Download opens the
  file in a tab. The temporary local upload bucket gets CORS for the local admin address; the
  existing `contrapi-media-nonprod` is left unchanged. Both temporary buckets are deleted once
  the Terraform buckets exist.

From the owner, 2026-12-22:
- Q1 storage: **the two-bucket design** (binding; replaces "wait for Vantage" and the earlier
  Postgres-copies proposal): the existing private bucket for uploads and originals (browser
  uploads with `presign_put`, originals never served); a second object-store datasource for a
  new public bucket behind a CDN (`public_url`, one-year immutable `cache_control`); confirm
  checks the upload, makes the cleaned copy and the sizes and writes them to the public table
  with `put_file` (`save_to_file` then `put_file` across buckets); every upload a new key that
  never repeats; the file row stores the key and the full `url`; pages and REST send that
  address and never load the store; no copies in Postgres, no media route, no `/uploads/` route
  on the app. Local build and test target: MinIO until the cloud exists. Terraform creates the
  cloud side (infrastructure.md).
- Q4 deleting a used file: refuse and list where it is used.
- Q12 SVG: kept as vector, served sandboxed (now by the CDN's response headers).
- Wireframes: all five approved (`mockups/*.approved.png`).

Coordinator, 2026-12-22 (the analyst's recommendations): Q3 Strapi's formats, skipping any
bigger than the original; Q5 authors see and pick every file, change and delete only their own,
reviewers read only, translators upload and edit their own; Q6 import from URL postponed; Q7 an
author deletes a folder only if every file in it is theirs; Q8 crop/focal point postponed; Q9
keep Strapi's duplicate-logo answer, generate the demo bytes at setup; Q10 try personal ADC
signing first, ask before any impersonation grant; Q11 no bucket access in CI; Q13 every file
public, as in Strapi; Q15 files dropped on a field go to Home.

## Postponed

(none yet)

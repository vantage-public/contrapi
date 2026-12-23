# Infrastructure the owner's Terraform creates (nothing here is created by us)

## What Vantage already does

- `type: object-store` with `auth: identity` reads the token from ADC (desktop) or the GKE
  metadata server (Workload Identity). Every profile uses it (Q17 B): no keys, no MinIO.
- `public_url` and `cache_control` per table; the row stores the address
  (storage.md). Vantage creates no bucket, CDN, CORS or lifecycle rule.

## Existing (2026-12-16, read back 2026-12-22)

| bucket | project | location | access | lifecycle | CORS |
|---|---|---|---|---|---|
| gs://contrapi-media-nonprod | steel-beanbag-461019-t0 | europe-west2 | uniform, public access prevention **enforced** | Delete `uploads/` at age 1 | **none** |
| gs://contrapi-media-prod | inlaid-agility-461020-e4 | europe-west2 | same | same | **none** |

Service accounts `contrapi-media@<project>.iam.gserviceaccount.com` with
`roles/storage.objectAdmin` on their own bucket; soft delete 7 days on both.

## To create, per environment

### 1. Public buckets

| | nonprod | prod |
|---|---|---|
| name | `contrapi-public-nonprod` | `contrapi-public-prod` |
| project | steel-beanbag-461019-t0 | inlaid-agility-461020-e4 |
| location | europe-west2 (with the private one; the CDN caches worldwide) | europe-west2 |
| access | uniform bucket-level access | same |
| who reads (Q18 answered: **B, everyone**) | `allUsers` → `roles/storage.objectViewer`, public access prevention off on this bucket only. **Not possible in Non-Prod**: the Non-Prod organisation policy (domain-restricted sharing) allows IAM members from the Workspace domain only, so `allUsers` can't be granted there; a hosted nonprod either reads through a CDN with the fill account, or isn't given public images | `allUsers` read: Prod's policy allows it |
| lifecycle | none (objects are referenced by rows; deleted by the app) | none |
| soft delete | off or 1 day (immutable objects are only deleted on purpose) | 7 days (as the private one) |
| versioning | off | off |
| CORS | none needed (`<img>` loads need no CORS; add `GET` from the admin and site origins only if a page fetches files with `fetch`) | none |

### 2. The CDN

Global external Application Load Balancer with a **backend bucket** on the public bucket and
Cloud CDN enabled (prod; nonprod optional). `IMAGE_URL` is the CDN's base address:

- Host: a name per environment, e.g. `media.<prod domain>` (prod) and
  `media-nonprod.<domain>` (nonprod), Google-managed certificate, HTTP→HTTPS redirect.
- Path: the bucket at the root, so `https://media.<domain>/media/<hash>.<ext>` serves the
  object `media/<hash>.<ext>`.
- Cache mode `USE_ORIGIN_HEADERS` (honour the objects' `Cache-Control: public,
  max-age=31536000, immutable`), negative caching on for 404 with a short TTL (60 s), no
  signed URLs or cookies, compression `AUTOMATIC`.
- Custom response headers on the backend bucket, for every answer:
  - `X-Content-Type-Options: nosniff`
  - `Content-Security-Policy: default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox`
  - (optional) `Cross-Origin-Resource-Policy: cross-origin`, so the LaunchPad site and the admin
    on other hosts may embed the files under a future COEP.
- Logging on (sample rate low), for cache-hit checks.

**The bucket is readable by everyone (Q18 B), so the headers above can't rely on the CDN
alone**: whoever opens the bucket's own `https://storage.googleapis.com/<bucket>/media/…`
address gets the object without them. `put_file` writes only `Content-Type` (the type found from
the bytes) and the table's `Cache-Control`; GCS object metadata can't carry a CSP or `nosniff`
header (custom metadata comes back as `x-goog-meta-*`). **So the protection on the bucket's own
address is the bytes themselves** (security fix 2026-12-23): every published image is our
re-encoded raster or our cleaned SVG (no scripts, handlers, `foreignObject`, outside references;
upload-and-formats.md "Untrusted files"), never the upload. The CDN headers stay as a second
layer. `put_file` can't write `Content-Disposition` (its arguments are `key, path,
content_type`), so a `Content-Disposition: attachment` on SVG objects (GCS serves that metadata;
`<img>` ignores it, so pages still show them; opening the address downloads instead of
rendering) is for the owner to add outside the app: on the CDN's backend bucket as a custom
response header for `*.svg`, or by a metadata update on the objects (`gcloud storage objects
update --content-disposition=attachment`), until Vantage's `put_file` can set it (FEEDBACK.md).
The test bucket has neither header; it only holds our own cleaned test files.

### 3. CORS on the private upload buckets (the browser PUTs to them)

| bucket | origin | method | responseHeader | maxAgeSeconds |
|---|---|---|---|---|
| contrapi-media-prod | the admin web address in prod (the hosted demo's address, `https://<admin host>`) | `PUT`, `OPTIONS` | `Content-Type` | 3600 |
| contrapi-media-nonprod | the nonprod admin address(es) | same | same | 3600 |
| contrapi-test-uploads-1a0ef6 (local work, temporary) | `*` | same | same | 3600 |

GCS matches `origin` exactly, scheme and port included. Found 2026-12-23: `presign_put` with
`auth: identity` answers a **resumable upload session** URL, and GCS takes that session's CORS
answer from the `Origin` of the request that started it. Vantage starts it on the server
without an `Origin`, so the bucket rule above makes the browser's preflight pass, the bytes
land, and the PUT's own answer has no `Access-Control-Allow-Origin` (the browser reports a
network error after the last byte). The web client copes (confirm checks what arrived); the
clean fix is Vantage passing the page's origin when it starts the session (FEEDBACK draft).

### 4. Lifecycle on `uploads/` (private buckets)

Already present on both (Delete at age 1, `matchesPrefix: ["uploads/"]`); keep it in Terraform
so it isn't lost.

### 5. The app's access

| who | role | on |
|---|---|---|
| prod app: `contrapi-media@inlaid-agility-461020-e4` | `roles/storage.objectAdmin` (exists) | gs://contrapi-media-prod |
| same | `roles/storage.objectAdmin` (create and delete objects; `head`) | gs://contrapi-public-prod |
| (no Token Creator) | `presign_put` with `auth: identity` starts a resumable upload session with the app's own token (checked 2026-12-23); it signs nothing, so the service account needs no `roles/iam.serviceAccountTokenCreator` | |
| GKE: the app's Kubernetes service account `<namespace>/<ksa>` | `roles/iam.workloadIdentityUser` (member `serviceAccount:inlaid-agility-461020-e4.svc.id.goog[<namespace>/<ksa>]`) | on `contrapi-media@inlaid-agility-461020-e4`; the KSA annotated `iam.gke.io/gcp-service-account: contrapi-media@inlaid-agility-461020-e4.iam.gserviceaccount.com` |
| nonprod app (if a hosted nonprod runs): `contrapi-media@steel-beanbag-461019-t0` | `roles/storage.objectAdmin` | gs://contrapi-media-nonprod (exists), gs://contrapi-public-nonprod |
| the developer `romans@clubhousetag.com` (own ADC, for working against GCS from the desktop) | `roles/storage.objectAdmin` | the test buckets today; gs://contrapi-media-nonprod and the nonprod images bucket later. A personal ADC works for every step, PUT links included (no impersonation needed, Q10) |
| CI | none (Q11 answer: no bucket access in CI); the job passes placeholder addresses so the server starts | |
| everyone (`allUsers`) | `roles/storage.objectViewer` | the public images bucket, Prod only (Q18 B; Non-Prod's policy refuses it) |

## Profile variables (env files or the process environment; none of them is a secret)

| variable | local (`.env.local`) | ci (the job's environment) | prod (set by the cloud) |
|---|---|---|---|
| `MEDIA_BUCKET_URL` | `https://storage.googleapis.com/contrapi-test-uploads-1a0ef6` | `https://storage.googleapis.com/contrapi-ci-no-bucket` (a placeholder: CI has no bucket) | `https://storage.googleapis.com/contrapi-media-prod` |
| `IMAGE_BUCKET` (the public bucket, as the datasource's `url`) | `https://storage.googleapis.com/contrapi-test-images-838c08` | placeholder, as above | the images bucket the cloud creates |
| `IMAGE_URL` (the public base address; the table's `public_url` is `${IMAGE_URL}/media`) | `https://storage.googleapis.com/contrapi-test-images-838c08` | `https://media.ci.invalid` | the CDN's base, e.g. `https://media.<prod domain>` |
| `MAX_IMAGE` (MB, 20 when unset or not a number, at most 100) | `20` | `20` | as chosen |

An unset variable stops the project from connecting (the datasources and `application.yaml`'s
`media_max_mb` read them), so every profile must set all four. The production environment
variables are `IMAGE_URL` and `IMAGE_BUCKET` (set by the cloud), `MEDIA_BUCKET_URL` and
`MAX_IMAGE`.

LaunchPad's Next: `IMAGE_HOSTNAME=<the CDN host>` plus a `/media/**` pathname in
`images.remotePatterns` (serving-and-rest-shape.md).

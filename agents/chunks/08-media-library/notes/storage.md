# Storage: where the bytes and the rows live

## What Vantage already does

- A bucket as tables: `type: object-store` datasource, one table per prefix, five object
  actions (`presign_put`, `head`, `move`, `put_file`, `save_to_file`); `auth: identity` on GCS
  takes the token from gcloud ADC on a desktop and from the metadata server in the cloud (GKE
  Workload Identity). Nothing to build.
- Files in the app's own database: a `type: binary` column (Postgres `bytea`, 20 MB a cell),
  served by an API's `media:` route at `<route><row id>`, checked against the table's rules on
  every request, typed from the bytes, `nosniff` and `CSP: sandbox` always, `Range` for video,
  `ETag`/304. Nothing to build.
- Binary files never pass through an entity; a script holds at most 1 MB in a value, so bytes move
  as files (`save_to_file` → tool → `put_file`).
- Tables, rules, hooks, actions over Postgres as in chunks 01-14.

## What Vantage can't do (verified 2026-12-22, Vantage 1.21.6)

- **A media route can't serve an object-store table.** Experiment: a temporary
  `api/zz_media_probe.yaml` with `media: { /zzprobe/files/: { table: zz_probe_files, column: key,
  access: public } }` over the probe bucket table failed the API load with
  ``media route `/zzprobe/files/`: `key` is not a `type: binary` column of `zz_probe_files` ``.
- **An object-store table has no signed GET** (`get_url` exists only for binary columns), and
  `public_url` needs a publicly readable bucket, which public access prevention forbids.

So a file in the bucket can't reach a browser through contrapi today. That is the reason for the
split below, and a FEEDBACK.md request (Q1 option C).

## Keyless GCS: the connect experiment (2026-12-22)

A temporary `datasource/zz_media_probe.yaml` (`type: object-store`,
`url: https://storage.googleapis.com/contrapi-media-nonprod`, `auth: identity`, tables
`zz_probe_staged: uploads/`, `zz_probe_files: files/`), removed right after:

| step | result |
|---|---|
| load | `configured object-store datasource datasource=zz_media_probe tables=2`, no warning |
| `table("zz_probe_staged").list()`, `.count()`, `table("zz_probe_files").list()` | `[]`, `0`, `[]`: an authenticated, empty answer |
| the same with the URL changed to a bucket that doesn't exist | `Object store refused the request (op: "list", key: "uploads/", status: 404, code: "NoSuchBucket")`: errors do surface, so the empty answer above is real |
| JSON API, read only (`gcloud auth print-access-token`) | both buckets empty; nonprod: `europe-west2`, uniform access, **public access prevention enforced**, lifecycle Delete `uploads/` after 1 day, soft delete 7 days; **no CORS configuration** on either bucket |

Not tested (each writes to the bucket, which this study may not): `presign_put` with the user's
ADC identity (an `authorized_user`, not a service account: GCS V4 signing normally needs a
service account), a browser PUT, `move`, `put_file`. These are the implementer's first checks
(Q10), on the nonprod bucket, whose `uploads/` expires by itself.

**Needed before any browser upload:** a CORS rule on each bucket allowing `PUT` (and `OPTIONS`)
from the admin's origins with the `Content-Type` header (and the headers `presign_put` returns).
The coordinator sets it (a bucket metadata write); the JSON is in `notes/deployment.md`.

## The design (Q1, recommended option A)

| where | what | why |
|---|---|---|
| GCS `uploads/` (`media_staged`) | the browser's PUT, kept until confirm moves it; expires after 1 day by the lifecycle rule | the bucket takes uploads up to 100 MB with no byte through the API |
| GCS `files/` (`media_original`) | the uploaded original, kept as it arrived, never served | the file of record: a later change of formats re-derives from it; the user asked for GCS |
| Postgres `file` | one row per Media Library file, Strapi's columns | the app's truth (the row is the truth, the bucket holds bytes) |
| Postgres `file_variant` | one row per served copy: `original` (our re-encoded copy) and each format, with the bytes in `content` (`bytea`) | the only bytes a browser can get through contrapi (media route) |
| Postgres `folder` | the folder tree | |

Media fields point at `file.id` (media-fields.md).

### Datasource `media` (new, `datasource/media.yaml`)

```yaml
type: object-store
description: Uploaded originals in Google Cloud Storage (keyless); never served from here.
url: ${profile.media_bucket_url}     # https://storage.googleapis.com/contrapi-media-nonprod (local, ci); …-prod (prod)
auth: identity
tables:
  media_staged: { prefix: uploads/ }
  media_original: { prefix: files/ }
```

`media_bucket_url` is a profile value in `.env.local`, `.env.ci`, `.env.prod`
(`MEDIA_BUCKET_URL=`), not a secret. No keys exist anywhere. On GKE the pod's Kubernetes service
account is bound to `contrapi-media@inlaid-agility-461020-e4` (Workload Identity), which has
objectAdmin on the prod bucket only. CI: Q11.

Keep pages off this datasource (an unreachable bucket would fail its connect, never the content
pages): pages read `file` and `file_variant` only.

### Datasource `media_public` (new): the public read path

`contrapi`'s editorial rule reads `session.roles`, so any table on it is 404 to a visitor on a
`public` media route (vantage-api media.md). The public copies are read through a second
Postgres datasource on the same URL with **no rules**, holding one read-only table key:

```yaml
# datasource/media_public.yaml
type: postgres
description: Read-only view of the served media copies for the public `/uploads/` route.
url: ${secret.postgres_url}
```

```yaml
# table/public_upload.yaml
datasource: media_public
table: file_variant
columns:
  id: { type: string, flags: [id] }            # the URL tail: "<format>_<hash><ext>" or "<hash><ext>"
  state: { type: string }
  mime: { type: string }
  content: { type: binary }
deny:
  actions: [insert, update, delete, delete_all, import]
invariants:
  state:
    script: |
      table.where("state", "ready");
```

### Tables on `contrapi` (Postgres; DDL in `tests/schema.sql`)

`file` (Strapi's `files` columns, our names; the table key is singular like every other table):

| column | type | notes |
|---|---|---|
| id | int, id, auto | Strapi's numeric id (the seed keeps 1-43) |
| document_id | string | 24 lowercase characters, like entries (README decision) |
| name | string, title, searchable | file name shown; `no / or control characters` |
| alternative_text | string | |
| caption | string | |
| focal_point | string | JSON text `{"x":…,"y":…}` or NULL (kept for the REST shape; editing it is Q8) |
| width, height | int | of our `original` copy (after auto-orientation) |
| formats | string | JSON text in Strapi's shape (serving-and-rest-shape.md), written by confirm; NULL for non-images |
| hash | string | `<slug of name>_<10 hex>` (Strapi's `generateFileName`); a replace makes a new one |
| ext | string | `.png`, with the dot |
| mime | string | found from the bytes at confirm |
| size | decimal | kilobytes, 2 decimals (Strapi's unit), of the served original |
| size_bytes | bytes | the same in bytes, for the library screens |
| url | string | `/uploads/<hash><ext>` |
| preview_url | string | always NULL (Strapi sets it only for some providers) |
| provider | string | `contrapi` |
| folder_id | int, references `folder` | NULL = Home (Strapi's root) |
| state | string, enum `pending, ready, failed` | |
| pending | string | the upload token awaited; NULL once confirmed |
| staged_key | string | the `uploads/` key of the awaited upload |
| original_key | string | the `files/` key of the uploaded original |
| error | string | why confirm failed, in words for the person |
| locale | string | always NULL: the datasource rule is keyed on `locale` (access.md) |
| created_at, updated_at, published_at | timestamp | `published_at` = `created_at` (Strapi stamps files as published) |
| created_by_id, updated_by_id | string → `admin_name` | like the content tables |

`file_variant` (no Strapi counterpart; Strapi keeps these as files on disk):

| column | type | notes |
|---|---|---|
| id | string, id | the URL tail: `logo_6a13c79c4b.png`, `thumbnail_logo_6a13c79c4b.png` |
| file_id | int, references `file` | |
| format | string, enum `original, thumbnail, small, medium, large` | |
| mime, width, height | | of this copy |
| size_bytes | bytes | |
| state | string, enum `pending, ready` | `ready` once its bytes are in |
| content | binary | the bytes, at most 20 MB |

`folder` (Strapi's `upload_folders` + `upload_folders_parent_lnk` in one row):

| column | type | notes |
|---|---|---|
| id | int, id, auto | |
| document_id | string | |
| name | string, title, searchable | unique among its siblings |
| parent_id | int, references `folder` | NULL = in Home |
| path_id, path | int, string | Strapi's materialised path (`/1`, `/1/4`), kept so the seed and REST compare; written by the folder hook |
| locale | string | always NULL (rule key) |
| created_at, updated_at, created_by_id, updated_by_id | | |

Query tables: `file_usage` (usage-and-delete.md), `folder_tree_row` (folders.md, counts per
folder).

## Anti-patterns left behind

- Strapi denormalises the folder twice (`files.folder_path` plus the `files_folder_lnk` link
  row, and `upload_folders.path` plus `upload_folders_parent_lnk`); a replace once dropped
  `folder_path` and orphaned files (comment in `upload.ts:replace`). Ours: one `folder_id` on the
  file and one `parent_id` on the folder; `path` is written by one hook only, for Strapi parity.
- One polymorphic link table (`files_related_mph` with `related_type` text) with no foreign key
  to the owner: links to deleted entries stay, and the seed has single-media fields with two
  links (import.md). Ours: one real column or child table per field (media-fields.md).
- `formats` larger than the original (`large_rocket-4.png` is 2.1 MB, the original 0.56 MB):
  Strapi's optimisation guard applies to the original only. Ours: Q3.
- Serving the uploader's bytes as they came (SVG with script, EXIF with GPS position): ours
  serves only copies we made (upload-and-formats.md).

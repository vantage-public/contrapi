# Draft FEEDBACK.md entries (for the coordinator to file)

Updated 2026-12-23 by the chunk 08 implementer (Vantage 1.21.25 desktop).

## `presign_put` on GCS: the browser's PUT can't read its answer (CORS)

**What we need.** A browser uploads straight to a private GCS bucket through the link
`presign_put` signs, and reads the PUT's answer (status, progress end), as file-stores.md
describes.

**What happens.** With `auth: identity`, `presign_put` answers a GCS *resumable upload session*
URL (`/upload/storage/v1/b/<bucket>/o?uploadType=resumable&…&upload_id=…`). GCS takes a
resumable session's CORS answer from the `Origin` of the request that started the session, and
Vantage starts it on the server without one. The bucket's CORS rule (`PUT`, `OPTIONS` from `*`)
makes the preflight pass and the bytes land (`head` finds them, size right), but the PUT's answer
has no `Access-Control-Allow-Origin`, so `fetch` / `XMLHttpRequest` fail with a network error
after the last byte. Control: the same session started with `Origin: http://127.0.0.1:<port>`
answers the browser normally.

**Workaround in use.** The web client treats "every byte sent" as sent and calls
`confirm_upload`, which checks the bucket with `head` (and the size) before anything else
(`web/admin/src/media.ts` putFile). A real network failure mid-upload still shows as failed.

**Ask.** Start the session with the calling client's `Origin` (the API request's own header), or
take an `origin` argument in `presign_put` (it is accepted silently today and ignored).

## `auth` of an object-store datasource per profile (withdrawn)

The owner chose `auth: identity` on every profile and no MinIO (Q17 B), so one set of datasource
files serves every profile. Not needed now.

## Serve a private bucket's objects through the app (lower priority)

A `media:` route accepts only a `type: binary` column, and object-store tables have no signed GET.
The public images bucket covers LaunchPad; only files that must stay private would need it. Ask:
a signed GET (`get_url`) on object-store tables.

## Smaller findings (no workaround needed)

- `put_file` accepts a file a cmd tool wrote **next to** a `save_to_file` copy (same run temp
  folder), so a derive step downloads the original once for all sizes. Worth saying in
  file-stores.md; the earlier "a fresh temp path" request is withdrawn.
- From MCP `run_data_script`, `put_file` of a path `save_to_file` just returned is refused
  ("… is outside the run's temp dir and the app's files dir"): a data script has no run temp
  folder. Only an action run can cross buckets. The error could say so.
- `table("file_format").where("file_id", id).delete_all()` is refused ("table takes no
  delete_all") on a table guarded only through its reference to a ruled table; deleting row by
  row works.
- A public GCS object deleted by the app may still answer 200 from Google's edge cache for a
  while (one-year `Cache-Control`): expected for immutable addresses (Q19), worth a line in
  file-stores.md.

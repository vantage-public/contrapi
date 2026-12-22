# Draft FEEDBACK.md entries (for the coordinator to file; Q1 option C)

## Serve bucket objects through an API's `media:` route

**What we need.** contrapi keeps media in a private GCS bucket (`type: object-store`, `auth:
identity`, public access prevention on) and must show them on web pages and to a public site
through contrapi, with the table's rules deciding who gets which file.

**What happens.** A `media:` route accepts only a `type: binary` column. Pointing it at an
object-store table fails the load: ``media route `/zzprobe/files/`: `key` is not a `type:
binary` column of `zz_probe_files` `` (1.21.6). Object-store tables have no `get_url` either,
and `public_url` needs a public bucket.

**Workaround in use.** Our own copies of every file (re-encoded original and formats, ≤ 20 MB)
in a Postgres `bytea` column served by a `public` media route; the bucket keeps only the
uploaded original. It doubles the storage, caps served files at 20 MB (no long videos) and puts
the bytes in the database backups.

**Ask.** A media route over an app table whose row names an object (`table: file_variant,
object: { datasource: media, table: media_files, key_column: key }`), checked through the app
table's rules and streamed from the bucket (Range, ETag), or a signed GET (`get_url`) on
object-store tables for `signed_in` cases.

## Make a file in the run's temp folder for a tool's output

`put_file` reads only a run's temp files, and the documented way to get such a path is a second
`save_to_file` copy of the input. Making five formats means five copies of a possibly large
original. Ask: a `temp_path(name)` function in script bodies (a fresh path inside the run's
temp folder), or let `put_file` accept files a cmd tool wrote beside a `save_to_file` copy.
(Check first whether the second already works.)

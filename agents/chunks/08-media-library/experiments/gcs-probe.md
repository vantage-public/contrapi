# Experiment 2026-12-22 (Vantage 1.21.6 desktop): keyless GCS and media routes

Both files were created, read and deleted within a few minutes; `git status` shows nothing
left under `datasource/` or `api/`. The log shows `leaf removed kind=Datasource
key=zz_media_probe` and `leaf removed kind=Api key=zz_media_probe`.

## 1. `datasource/zz_media_probe.yaml`

```yaml
type: object-store
url: https://storage.googleapis.com/contrapi-media-nonprod
auth: identity
tables:
  zz_probe_staged: { prefix: uploads/ }
  zz_probe_files: { prefix: files/ }
```

- Log: `configured object-store datasource datasource=zz_media_probe tables=2`.
- `run_data_script`: `#{ staged: table("zz_probe_staged").limit(5).list(), staged_count:
  table("zz_probe_staged").count(), files: table("zz_probe_files").limit(5).list() }` →
  `{"files":[],"staged":[],"staged_count":0}`.
- Control: URL changed to `contrapi-media-zz-does-not-exist-4711` → `Object store refused the
  request (op: "list", key: "uploads/", status: 404, code: "NoSuchBucket", …)`. So the empty
  answer was an authenticated list, with the ADC of the user (gcloud
  `application_default_credentials.json`, `authorized_user`, refreshed 14:47 today).

## 2. `api/zz_media_probe.yaml`

```yaml
media:
  /zzprobe/files/: { table: zz_probe_files, column: key, access: public }
auth: { local: none, ci: none, prod: none }
```

`api_status`: `state: failed`, error ``media route `/zzprobe/files/`: `key` is not a `type:
binary` column of `zz_probe_files` ``. A media route can't serve a bucket object.

## 3. Read-only JSON API checks (`gcloud auth print-access-token`)

Both buckets list empty. Nonprod: `EUROPE-WEST2`, uniform bucket-level access, public access
prevention `enforced`, lifecycle Delete `uploads/` at age 1, soft delete 7 days, **no `cors`**.
Prod: the same soft delete, no `cors` (the user's account can read it too).

## 4. `auth:` from a profile value (2026-12-22, later; reverted)

`datasource/zz_media_probe.yaml` with `auth: ${profile.zz_media_auth}` → the reload failed:
``schema validation failed: … "auth":"${profile.zz_media_auth}" … is not valid under any of the
schemas listed in the 'oneOf' keyword``. The schema validates the raw text before any
substitution, and `ObjectStoreAuth` is an enum of `keys` and `identity`. File removed at once;
`git status datasource api` is clean.

## Not done (writes)

`presign_put`, a browser PUT, `move`, `put_file`, `save_to_file` on the bucket: the implementer's
first checks on nonprod (deployment.md, Q10), after the CORS rule is set.

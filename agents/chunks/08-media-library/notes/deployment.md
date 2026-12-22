# What the deployment needs (for the coordinator and the pipeline)

## What Vantage already does

- `auth: identity` on GCS: ADC on the desktop, the metadata server on GKE (Workload Identity).
  No keys, no secrets for the bucket.
- Profiles: `${profile.media_bucket_url}` per env file.

## Settings

| where | what |
|---|---|
| `.env.local`, `.env.ci` | `MEDIA_BUCKET_URL=https://storage.googleapis.com/contrapi-media-nonprod` |
| `.env.prod` / the deploy | `MEDIA_BUCKET_URL=https://storage.googleapis.com/contrapi-media-prod` |
| `application.yaml` variables | `media_max_bytes` (20971520), `media_formats` (`thumbnail:245x156,large:1000,medium:750,small:500`) |
| `Dockerfile` server stage | `USER root`, `apt-get install -y --no-install-recommends imagemagick file`, `USER vantage`; `COPY scripts/media-tool`; `COPY datasource` already there |
| GKE | the pod's Kubernetes service account annotated for `contrapi-media@inlaid-agility-461020-e4.iam.gserviceaccount.com` (the user's Argo setup) |
| CI | Q11: CI needs no bucket if the scenario and API checks stub the tool and never upload; a smoke upload needs GitHub keyless federation, which needs the user's go-ahead |

## Bucket CORS (both buckets; a metadata write the coordinator makes, not this study)

```json
[{ "origin": ["http://127.0.0.1", "http://localhost", "https://<prod admin host>"],
   "method": ["PUT", "OPTIONS"],
   "responseHeader": ["Content-Type", "x-goog-resumable"],
   "maxAgeSeconds": 3600 }]
```

GCS matches `origin` exactly, port included: the desktop's API port changes on every start, so
for nonprod list the dev ports used or `"*"` (nonprod only; the signed link is the authority,
CORS only lets the browser send it). Applied with the JSON API
(`PATCH storage/v1/b/<bucket>?fields=cors`) because the local gcloud crashes on Python 3.14.

## Signing with a personal account (Q10)

The local desktop runs as the user's ADC (`authorized_user`, romans@clubhousetag.com). A GCS
V4 signed URL needs a service account's key or `signBlob`; if `presign_put` fails locally for
that reason, the options are: ADC through service-account impersonation
(`gcloud auth application-default login --impersonate-service-account
contrapi-media@steel-beanbag-461019-t0.iam.gserviceaccount.com`, needs Token Creator on that
account for the user), or a FEEDBACK.md request. The implementer tries `presign_put` on nonprod
first and reports.

# Access: the Public role, API tokens, drafts

## What Vantage already does

- `auth: none` per profile; under it `request.bearer` is the client's `Authorization: Bearer`
  token, for an action to check itself (`rest.md`). Verified by the probe. Nothing to build.
- A datasource rule can branch on `app.name` before it reads `session` (verified: the
  `strapi` branch let a session-less run read; without it every read is refused). Nothing to
  build beyond the branch.
- Rule `exceptions: [{ type: action, name: … }]` lift the editorial rule for named actions
  (already used for publish_entries etc.). Used by `writes.md`.
- `hash_secret(text)` (SHA-256 hex) to store and compare keys; `rate_limit` on an action;
  `auth_rate_limit` per address for 401s. Nothing to build.
- Desktop binder pages for issuing and revoking tokens; the desktop admin is never restricted.
  Nothing to build beyond the page file.

Why not Vantage's `auth: { secret: … }` or `tokens:`: both refuse a request that brings no
credential, and the Public role must read without one; `anonymous: true` sessions would make
one session per tokenless request, and session making is limited to a burst of 30 then one a
second per address (`share-links-and-mcp.md`): a Next server rendering pages from one address
would be throttled. So the API is `none` and the library checks tokens.

## What the original does

- users-permissions: a request without `Authorization` acts as the **Public** role. LaunchPad's
  Public role (reference Postgres, `up_permissions`): `find` on all 12 types; `findOne` on
  article, category, faq, logo, page, plan, product, redirection, testimonial; plus
  `auth.callback connect emailConfirmation forgotPassword register resetPassword
  sendEmailConfirmation` (end-user-auth.md). Not allowed: 403 `ForbiddenError` "Forbidden"
  (`err-public-create`, `-update`, `-delete`); a route that doesn't exist for that type
  (`findOne` on a single type) is 404.
- Content API tokens (`admin::api-token`): `Authorization: Bearer <key>`; types `read-only`
  (find/findOne everywhere), `full-access`, `custom` (a list of permissions); optional
  expiry; stored as an HMAC-SHA512 of the key with `API_TOKEN_SALT`; `lastUsedAt` written on
  use. A bad key: 401 `UnauthorizedError` "Missing or invalid credentials" (`err-bad-token`).
  The reference has "Read Only" and "Full Access" tokens; their keys can't be recovered.
- **Drafts are public**: `status=draft` needs no token; the Public role's `find` reads drafts
  (`lp-global-en-draft`, `lp-articles-locale-en-draft`, `lp-pages-contact-fr-draft`: 200).
  LaunchPad's preview relies on it: Next, Astro, Nuxt and TanStack send `status=draft` with no
  token in draft mode.
- When the reference's database is down, every request is 401 (users-permissions fails to load
  the role and reports bad credentials), seen during this study.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Anyone can read every draft by adding `?status=draft` | Kept behind a switch for LaunchPad's preview (`app.strapi_public_drafts`, default **on** for compatibility); Q1 recommends off plus a preview token |
| Permissions are rows an admin ticks in a matrix, per type × action, edited in production | The Public role's rights are one list in `lib/strapi.rhai` (`public_permissions()`), reviewed in pull requests; tokens are data |
| A database outage answers 401 (blames the client) | A database outage is Vantage's 503 problem+json |
| `lastUsedAt` written on every request (a write per read) | Written at most once an hour per token |

## Our design

### Who is calling (`strapi::caller(h, bearer)`, binding)

- No bearer → `#{ kind: "public", may: public_permissions() }`.
- A bearer → look up `api_token` by `id == hash_secret(bearer)`: missing, revoked or expired →
  the 401 body; else `#{ kind: <token type>, name, may: … }` (`read-only`: every `find` and
  `find_one`; `full-access`: everything; `custom`: its `permissions` list).
- Each action asks `strapi::allowed(caller, t, action)` with `action` ∈ `find find_one create
  update delete`; refused → 403 `ForbiddenError` "Forbidden". A route that doesn't exist for
  the type → 404 before the permission check (as the reference).
- Drafts: `status=draft` is allowed when `caller.kind != "public"` or `app.strapi_public_drafts`
  is true; else 403 `ForbiddenError` "Forbidden" (ours; Q1).
- `last_used_at`: patched when it's older than an hour (one write, not per request).

`public_permissions()` returns the 21 content permissions above as `["article.find",
"article.find_one", …]` (table key + action).

### `table/api_token.yaml` (on `people`, binding)

| column | type | |
|---|---|---|
| `id` | string, `[id]` | `hash_secret(key)`; the key itself is never stored |
| `name` | string, `[title]` | "Read Only", "Full Access", … |
| `description` | string | |
| `type` | string, enum `read-only`, `full-access`, `custom` | |
| `permissions` | string (JSON list) | `custom` only: `["article.find", …]` |
| `expires_at` | timestamp | NULL = never |
| `last_used_at` | timestamp | |
| `revoked` | bool, default false | |
| `created_at` | timestamp | |

Schema (`tests/schema.sql`): `CREATE TABLE api_token (id text PRIMARY KEY, name text NOT NULL
UNIQUE, description text, type text NOT NULL CHECK (type IN ('read-only','full-access','custom')),
permissions text, expires_at timestamptz, last_used_at timestamptz, revoked boolean NOT NULL
DEFAULT false, created_at timestamptz NOT NULL DEFAULT now())`. On `people` because the
editorial rule must not see it and no API serves it.

- `action/issue_api_token.yaml` (desktop only; not in any API's `actions:`): params `name`,
  `type`, `description`, `expires_in_days` (0 = never), `permissions`; makes
  `random_string(64)`, inserts the hash, returns the key once with "Copy it now; it can't be
  shown again".
- `page/api_token.yaml` (Settings → API tokens): a binder; Revoke is editing `revoked`; no
  "show key".

### `application.yaml`

`variables: strapi_public_drafts: { type: bool, default: true }` (Q1). If the user picks
"off", LaunchPad's preview needs a read-only token in each frontend's env (Next's `createClient`
accepts `auth`; that is a frontend change, which is why "on" is the default).

## How it is checked

No scenario (access, not business logic). Curl checks the implementer runs and pastes into the
chunk's review notes, against `api_status`'s URL:

1. No token: `GET /api/faqs` 200; `POST /api/faqs` 403 Forbidden; `GET /api/blog-page/x` 404.
2. `Authorization: Bearer nonsense` → 401 UnauthorizedError (and the 401s count against
   `auth_rate_limit`).
3. A read-only token: `GET` 200, `PUT` 403; a revoked or expired one 401.
4. `status=draft` without a token: 200 with `strapi_public_drafts` on, 403 off.
5. `api_token` rows never leave: the table isn't an entity of any API (`/openapi.json` of the
   admin API doesn't list it).

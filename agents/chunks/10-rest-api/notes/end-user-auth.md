# End-user sign-up and sign-in (users-permissions): what LaunchPad calls, and the gap

`chunks.md` lists users-permissions' end-user auth under "Around the request". Three of the
four frontends call it, though, so "the site works the same" depends on a decision (Q9).

## What LaunchPad calls

| frontend | calls | from |
|---|---|---|
| Astro | `POST /api/auth/local` `{ identifier, password }`, `POST /api/auth/local/register` `{ username, email, password }`, `GET /api/users/me` with `Bearer <jwt>` | `astro/src/lib/auth.ts`, `pages/api/auth/*.ts` |
| Nuxt | the same three, from its server routes | `nuxt/server/api/auth/*.ts`, `shared/lib/auth.ts` |
| TanStack | the same three (`@strapi/client` `fetch('/users/me')`) | `tanstack/src/lib/services/auth.ts`, `data/strapi-sdk.ts` |
| Next | none (its `sign-up` page is static) | |

They read: `{ jwt, user: { id, username, email } }` on success; on failure
`error.details.errors[0].message` or `error.message`; `/users/me` → `{ id, username, email, … }`
or a non-2xx (treated as signed out). The jwt is opaque to them (stored in an HttpOnly cookie,
sent back as Bearer). The Public role has `auth.register` etc.; registration is open.

## What Vantage already does

- Routes `POST /api/auth/local`, `POST /api/auth/local/register`, `GET /api/users/me` under
  `path: /` (verified: a literal route wins over `/api/{plural}`; Vantage's reserved `/auth` is
  only at the API's root). Nothing to build.
- `hash_password(text)` (argon2id), `hash_secret`, `random_string`. Nothing to build.
- Sessions: one `session:` per project, whose identity is `admin_user`. End users can't be a
  second identity table, and `session.check_password` verifies only against that identity
  table. **There is no function that verifies a password against a hash in another table**:
  that is the gap (FEEDBACK candidate, below).

## Options (Q9)

1. **Leave it out** (chunks.md's recommendation for "Around the request"): the three routes
   answer 404/405; Astro, Nuxt and TanStack sign-in and sign-up pages show their "Something went
   wrong" message; every content page works.
2. **Build it, small**: table `end_user` (people datasource: `id`, `username`, `email`,
   `password_hash`, `confirmed`, `blocked`, `created_at`), table `end_user_token` (`id` =
   `hash_secret(jwt)`, `user_id`, `expires_at`); actions `strapi_auth_local`,
   `strapi_auth_register`, `strapi_users_me`. Needs Vantage to verify an argon2 hash outside the
   session identity (`verify_password(text, hash)`), or a weaker scheme we would not accept.
   Strapi's email confirmation, providers, reset flows stay out.

FEEDBACK.md entry to file if the user picks 2: "An action can't verify a password against a
hash in a table that isn't the session identity" (wanted `verify_password(text, phc)`, tried
`session.check_password` with another table, happened: it reads only `session.identity`).

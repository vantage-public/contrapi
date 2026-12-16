# Access tests for the editorial roles

## What Vantage already does

- `tests/access/identities.yaml` plus one case file per ruled table; `access_test_run` runs them
  on the profile's real Postgres as each identity, reverting every write
  (`vantage-verification/references/access-tests.md`). `capture: true` writes what each case
  observed; each captured case goes to the user as a plain question before it is kept.
- The `action:` operation checks whether a table offers an action; API row actions (`$actions`)
  are checked through the API instead (`vantage-faq`, api-entity-tests).

## Parked files (`scenarios/access/`, the implementer moves them to `tests/access/`)

| file | table | rules it exercises |
|---|---|---|
| identities.yaml | | the six seeded people (Theo = author + translator fr), no roles, an unknown role, a translator without languages, an editor limited to English; `roles` and `locales` as lists |
| article.yaml | article (D&P, localized) | the editorial rule (`locale`), 06's published-row lock |
| faq.yaml | faq (localized, no D&P) | the editorial rule |
| logo.yaml | logo (not localized) | the editorial rule, no language on the row |
| translation.yaml | translation (07) | the editorial rule, no owner column |
| seo.yaml | seo (component, Q3 stamps) | the editorial rule via the stamps |
| entry_queue.yaml | entry_queue (worklist query table) | read narrowing for pure authors |
| admin_user.yaml | admin_user (identity) | built-ins only: every web person refused |
| admin_user_role.yaml | admin_user_role (and admin_user_locale) | nobody on the web reads or writes roles |

Still to write, one per ruled table, copying the cases above onto each table's own seed rows:
blog_page, category, global, page, plan, product, product_page, redirection, testimonial; the
30 other component tables and `block` (one representative row each); waiting_by_type and
translation_todo (list counts only). "One file per ruled table" is the skill's layout; the
implementer generates these from the four patterns (D&P localized, localized, unlocalized,
component).

Each case carries `# intended: …`: the analyst's reading of the spec, for the review with the
user, never kept as an expectation without their yes.

The desktop isn't an identity: its full access is by design and shows as the lifted-rule chip
(`explain_access` without a session).

# Parked access tests (chunk 08): for `tests/access/` once Q5 is answered

Checked with `access_test_run` on the real database (not scenarios: rules with `or()` and the
session's lists). Fixture people from 09 (`tests/access/identities.yaml`). "Own" = `file.created_by_id`
is the person.

| who | table | record | read | write | delete |
|---|---|---|---|---|---|
| Ann (author) | file | another person's file | yes (Q5 A; Strapi: no) | refused: "You may only change your own files" | refused |
| Ann (author) | file | her own file | yes | yes | yes (when unused) |
| Ann (author) | folder | a folder she created holding Ed's file | yes | rename yes | refused (Q7) |
| Rae (reviewer) | file | any | yes | refused: "Reviewers don't change media" | refused |
| Rae (reviewer) | action start_upload | | | refused (`allow:`) | |
| Fran (translator, fr) | file | her own upload | yes | yes | refused: "Translators don't delete media" |
| Fran (translator, fr) | file | Ed's file | yes | refused | refused |
| Ed (editor) | file | any unused | yes | yes | yes |
| Ed (editor) | file | a used file | yes | yes | refused by the hook (Q4), not by the rule |
| desktop | file, folder | any | yes | yes | yes, used files still refused by the hook (data integrity) |
| visitor (no session) | the public CDN address of a ready file | | yes (no app involved; a `curl` check, not an access test) | – | – |
| any web session | the `media`, `media_public` datasources | | no entity serves them (api/admin.yaml lists neither) | – | – |
| Ann (author) | file_usage | uses in Ed's entries | no (counted only) | – | – |

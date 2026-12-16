-- tests/probe_people.sql: the throwaway people tests/admin_probe.mjs signs in as, one per role
-- (chunk 09), all with the same password hash. Run with psql -v hash=<argon2id PHC string>
-- (tests/hash_password.mjs prints it from $CI_ADMIN_PASSWORD; the password is never on a
-- command line). Re-runnable: it removes them first. With -v drop=1 it only removes them.
-- CI runs it on its own database; locally the coordinator runs it, then again with drop=1.
DELETE FROM admin_user WHERE email LIKE 'ci-%@contrapi.invalid';
\if :{?drop}
\else
INSERT INTO admin_user (id, name, email, active, password_hash) VALUES
  ('usr_ci_admin', 'CI Admin', 'ci-admin@contrapi.invalid', true, :'hash'),
  ('usr_ci_author', 'CI Author', 'ci-author@contrapi.invalid', true, :'hash'),
  ('usr_ci_editor', 'CI Editor', 'ci-editor@contrapi.invalid', true, :'hash'),
  ('usr_ci_reviewer', 'CI Reviewer', 'ci-reviewer@contrapi.invalid', true, :'hash'),
  ('usr_ci_translator', 'CI Translator', 'ci-translator@contrapi.invalid', true, :'hash'),
  ('usr_ci_writer', 'CI Writer', 'ci-writer@contrapi.invalid', true, :'hash'),
  ('usr_ci_norole', 'CI No Role', 'ci-norole@contrapi.invalid', true, :'hash');
INSERT INTO admin_user_role (user_id, role) VALUES
  ('usr_ci_admin', 'super_admin'),
  ('usr_ci_author', 'author'),
  ('usr_ci_editor', 'editor'),
  ('usr_ci_reviewer', 'reviewer'),
  ('usr_ci_translator', 'translator'),
  ('usr_ci_writer', 'author'),
  ('usr_ci_writer', 'translator');
INSERT INTO admin_user_locale (user_id, locale_code) VALUES
  ('usr_ci_translator', 'fr'),
  ('usr_ci_writer', 'fr');
\endif

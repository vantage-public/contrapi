#!/usr/bin/env python3
"""Write tests/seed.sql (Postgres) from the chunk seed JSON: content rows from
agents/chunks/01-content-lists/seed/*.json, component rows from agents/chunks/04-components/seed/,
dynamic zones (blocks and their contents) from agents/chunks/05-dynamic-zones/seed/.

Review workflows (chunk 12) from agents/chunks/12-review-workflows/seed/.

Run from anywhere: python3 -I tests/make_seed.py
The seed replaces every row; the admin people come back with the demo password.
`python3 -I tests/make_seed.py review` prints only chunk 12's rows, for a database that has the rest.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEED = ROOT / "agents" / "chunks" / "01-content-lists" / "seed"
SEED_04 = ROOT / "agents" / "chunks" / "04-components" / "seed"
SEED_05 = ROOT / "agents" / "chunks" / "05-dynamic-zones" / "seed"
SEED_07 = ROOT / "agents" / "chunks" / "07-translations" / "seed"
SEED_09 = ROOT / "agents" / "chunks" / "09-editorial-roles" / "seed"
SEED_12 = ROOT / "agents" / "chunks" / "12-review-workflows" / "seed"
OUT = ROOT / "tests" / "seed.sql"

ORDER = [
    "article", "blog_page", "category", "faq", "global", "logo",
    "page", "plan", "product_page", "product", "redirection", "testimonial",
]

# Chunk 04's component tables, parents before children, with the parent columns 04 builds.
# Only rows with one of these set are loaded (the dynamic-zone places are chunk 05's), and only
# the columns 04 declares.
COMPONENTS = {
    "seo": (["article_id", "blog_page_id", "global_id", "page_id", "product_page_id"],
            ["meta_title", "meta_description", "keywords", "meta_robots", "structured_data",
             "meta_viewport", "canonical_url"]),
    "navbar": (["global_id"], []),
    "footer": (["global_id"], ["description", "copyright", "designed_developed_by", "built_with"]),
    "link": (["navbar_left_navbar_items_id", "navbar_right_navbar_items_id", "footer_internal_links_id",
              "footer_policy_links_id", "footer_social_media_links_id"], ["text", "url", "target"]),
    "button": (["plan_id"], ["text", "url", "target", "variant"]),
    "perk": (["plan_perks_id", "plan_additional_perks_id", "product_id"], ["text"]),
    "person": (["testimonial_id"], ["firstname", "lastname", "job"]),
}


# Chunk 05: the dynamic zones, parents before children: (table, seed folder, parent columns,
# fields). `block` and the 12 block tables come from 05's seed (block_id filled); the nested
# tables from 04's, which already has their parent columns.
BLOCKS = ["hero_block", "cta_block", "features_block", "faq_block", "brands_block", "pricing_block",
          "launches_block", "how_it_works_block", "testimonials_block", "related_articles_block",
          "related_products_block", "form_section_block"]
ZONES = [
    ("block", SEED_05, ["page_id", "article_id", "product_id", "blog_page_id", "product_page_id"], ["component"]),
    *[(k, SEED_05, ["block_id"], ["heading", "sub_heading"]) for k in BLOCKS],
    *[(k, SEED_04, ["features_block_id"], ["title", "description", "span"])
      for k in ["globe_card", "ray_card", "social_media_card"]],
    ("graph_card", SEED_04, ["features_block_id"], ["title", "description", "highlighted_text", "span"]),
    ("form", SEED_04, ["form_section_block_id"], []),
    ("section", SEED_04, ["form_section_block_id"], ["heading", "sub_heading"]),
    ("social_icon_link", SEED_04, ["form_section_block_id"], []),
    ("step", SEED_04, ["how_it_works_block_id"], ["title", "description"]),
    ("launch", SEED_04, ["launches_block_id"], ["mission_number", "title", "description"]),
    ("form_input", SEED_04, ["form_id"], ["type", "name", "placeholder"]),
    ("graph_top_item", SEED_04, ["graph_card_id"], ["number", "text"]),
    ("ray_items", SEED_04, ["ray_card_before_ray_items_id", "ray_card_after_ray_items_id"], ["item_1", "item_2", "item_3"]),
    # 05's places on 04's tables: only the rows that live inside blocks.
    ("button", SEED_04, ["hero_block_id", "cta_block_id"], ["text", "url", "target", "variant"]),
    ("person", SEED_04, ["section_id"], ["firstname", "lastname", "job"]),
    ("link", SEED_04, ["social_icon_link_id"], ["text", "url", "target"]),
]
ZONE_TABLES = list(dict.fromkeys(t for t, *_ in ZONES if t not in COMPONENTS))

# Every seeded admin person signs in with the demo password `contrapi-demo-2026`
# (docs/demo-accounts.md). An argon2id hash from tests/hash_password.mjs, the format
# session.check_password verifies.
DEMO_PASSWORD_HASH = "$argon2id$v=19$m=19456,t=2,p=1$9dn1Ylwgie4PatpOM2PI2A$6hDLfGt3ONKarEj0yfm4VS1lcF4eg+KrwjSSaW1t50s"


def lit(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def review_seed_sql():
    """Chunk 12's rows: workflow (required stage set after its stages), stages, stage roles,
    types, the demo entry_review row, and the identity sequences after them."""
    out = []
    wfs = json.loads((SEED_12 / "review_workflow.json").read_text())
    for r in wfs:
        out.append(f"INSERT INTO review_workflow (id, name, created_at, updated_at) VALUES "
                   f"({r['id']}, {lit(r['name'])}, {lit(r['created_at'])}, {lit(r['updated_at'])});")
    for r in json.loads((SEED_12 / "review_stage.json").read_text()):
        out.append(f"INSERT INTO review_stage (id, workflow_id, name, color, position) VALUES "
                   f"({r['id']}, {r['workflow_id']}, {lit(r['name'])}, {lit(r['color'])}, {r['position']});")
    for r in wfs:
        if r.get("required_stage_id") is not None:
            out.append(f"UPDATE review_workflow SET required_stage_id = {r['required_stage_id']} WHERE id = {r['id']};")
    for r in json.loads((SEED_12 / "review_stage_role.json").read_text()):
        out.append(f"INSERT INTO review_stage_role (stage_id, direction, role) VALUES "
                   f"({r['stage_id']}, {lit(r['direction'])}, {lit(r['role'])});")
    for r in json.loads((SEED_12 / "review_workflow_type.json").read_text()):
        out.append(f"INSERT INTO review_workflow_type (type, workflow_id) VALUES ({lit(r['type'])}, {r['workflow_id']});")
    cols = ["id", "type", "document_id", "locale", "stage_id", "assignee_id", "created_by_id",
            "stage_changed_at", "stage_changed_by_id"]
    for r in json.loads((SEED_12 / "entry_review.json").read_text())["rows"]:
        out.append(f"INSERT INTO entry_review ({', '.join(cols)}) VALUES ({', '.join(lit(r.get(c)) for c in cols)});")
    out.append("SELECT setval(pg_get_serial_sequence('review_workflow', 'id'), (SELECT max(id) FROM review_workflow));")
    out.append("SELECT setval(pg_get_serial_sequence('review_stage', 'id'), (SELECT max(id) FROM review_stage));")
    return out


# `make_seed.py review`: only chunk 12's rows (to stdout), for a database that already has the
# rest (loading the whole seed would reset the admin passwords to the demo one).
if len(sys.argv) > 1 and sys.argv[1] == "review":
    print("BEGIN;")
    print("\n".join(["DELETE FROM entry_review;", "DELETE FROM review_workflow_type;", "DELETE FROM review_stage_role;",
                     "UPDATE review_workflow SET required_stage_id = NULL;", "DELETE FROM review_stage;",
                     "DELETE FROM review_workflow;"] + review_seed_sql()))
    print("COMMIT;")
    sys.exit(0)


lines = [
    "-- Generated by tests/make_seed.py from the chunk 01 seed JSON. Do not edit by hand.",
    "-- Replaces every row. Never load it over real data.",
    "BEGIN;",
    "DELETE FROM admin_session;",
    "-- Review workflows (chunk 12): the entries' stages, then the configuration.",
    "DELETE FROM entry_review;",
    "DELETE FROM review_workflow_type;",
    "DELETE FROM review_stage_role;",
    "UPDATE review_workflow SET required_stage_id = NULL;",
    "DELETE FROM review_stage;",
    "DELETE FROM review_workflow;",
    "DELETE FROM review_log;",
    *[f"DELETE FROM {t};" for t in reversed(list(COMPONENTS))],
    *[f"DELETE FROM {t};" for t in reversed(ZONE_TABLES)],
    *[f"DELETE FROM {t};" for t in ORDER],
    "DELETE FROM translation;",
    "DELETE FROM locale_settings;",
    "DELETE FROM locale;",
    "DELETE FROM admin_user_locale;",
    "DELETE FROM admin_user_role;",
    "DELETE FROM admin_user;",
    "-- Locales (chunk 07): before the content rows, whose hooks read them.",
    *[f"INSERT INTO locale (code, name, created_at, updated_at) VALUES "
      f"({lit(r['code'])}, {lit(r['name'])}, {lit(r['created_at'])}, {lit(r['updated_at'])});"
      for r in json.loads((SEED_07 / "locale.json").read_text())],
    *[f"INSERT INTO locale_settings (id, default_locale) VALUES ({r['id']}, {lit(r['default_locale'])});"
      for r in json.loads((SEED_07 / "locale_settings.json").read_text())],
    "-- Admin people (chunk 09: fixed ids, roles and languages in their own tables).",
    "-- Demo password for all of them: docs/demo-accounts.md. Never load this seed in production.",
    *[f"INSERT INTO admin_user (id, name, email, active, password_hash) VALUES "
      f"({lit(r['id'])}, {lit(r['name'])}, {lit(r['email'])}, {lit(r['active'])}, {lit(DEMO_PASSWORD_HASH)});"
      for r in json.loads((SEED_09 / "admin_user.json").read_text())],
    *[f"INSERT INTO admin_user_role (user_id, role) VALUES ({lit(r['user_id'])}, {lit(r['role'])});"
      for r in json.loads((SEED_09 / "admin_user_role.json").read_text())],
    *[f"INSERT INTO admin_user_locale (user_id, locale_code) VALUES "
      f"({lit(r['user_id'])}, {lit(r['locale_code'])});"
      for r in json.loads((SEED_09 / "admin_user_locale.json").read_text())],
]
for table in ORDER:
    rows = json.loads((SEED / f"{table}.json").read_text())
    cols = list(rows[0].keys())
    lines.append(f"-- {table}: {len(rows)} rows")
    for r in rows:
        vals = ", ".join(lit(r.get(c)) for c in cols)
        lines.append(f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({vals});")
for table, (parents, fields) in COMPONENTS.items():
    rows = [r for r in json.loads((SEED_04 / f"{table}.json").read_text())
            if any(r.get(c) is not None for c in parents)]
    cols = ["id", *parents, "position", *fields]
    lines.append(f"-- {table}: {len(rows)} rows (chunk 04 places)")
    for r in rows:
        vals = ", ".join(lit(r.get(c)) for c in cols)
        lines.append(f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({vals});")
for table, folder, parents, fields in ZONES:
    rows = [r for r in json.loads((folder / f"{table}.json").read_text())
            if any(r.get(c) is not None for c in parents)]
    cols = ["id", *parents, "position", *fields]
    lines.append(f"-- {table}: {len(rows)} rows (chunk 05, dynamic zones)")
    for r in rows:
        vals = ", ".join(lit(r.get(c)) for c in cols)
        lines.append(f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({vals});")
lines.append("-- Identity columns continue after the seeded ids.")
lines.append("DO $$ BEGIN")
for table in ORDER:
    lines.append(f"  PERFORM setval(pg_get_serial_sequence('{table}', 'id'), (SELECT max(id) FROM {table}));")
lines.append("END $$;")
# Chunk 06: each component and block row's entry (entry_type, entry_id), filled from its parents
# by the same statements tests/schema.sql runs on an existing database.
schema = (ROOT / "tests" / "schema.sql").read_text()
start = schema.index("-- BACKFILL BEGIN")
end = schema.index("-- BACKFILL END")
lines.append(schema[start:end].rstrip())
# Chunk 09: who created which seed entries (the import has nobody), then each component and block
# row takes its entry row's owner and locale, by the statements tests/schema.sql runs.
lines.append("-- owners: who created which seed entries (chunk 09, seed/content_owner.json)")
for o in json.loads((SEED_09 / "content_owner.json").read_text())["owners"]:
    loc = "locale IS NULL" if o["locale"] is None else f"locale = {lit(o['locale'])}"
    lines.append(f"UPDATE {o['type']} SET created_by_id = {lit(o['created_by_id'])}, updated_by_id = {lit(o['updated_by_id'])} "
                 f"WHERE document_id = {lit(o['document_id'])} AND {loc};")
start = schema.index("-- STAMPS BEGIN")
end = schema.index("-- STAMPS END")
lines.append(schema[start:end].rstrip())
# Chunk 07: a translation record for every seeded non-default draft (or only) row, translated
# from en. Its stamp is the en tree's when the target was edited after it, else the target's own
# updated_at, so English changes made after the last edit of the translation read outdated
# (agents/chunks/07-translations/notes/worklist-and-outdated.md, "Seed").
NON_DP = "('blog_page', 'category', 'faq', 'product_page')"
TREE = "(SELECT {agg} FROM entry_tree_row r WHERE r.entry_type = e.type AND r.entry_id = e.id)"
lines += [
    "-- translation: one row per seeded non-default locale version (chunk 07)",
    "INSERT INTO translation (id, type, document_id, locale, source_locale, source_updated_at, source_rows, translated_at, translated_by_id)",
    "SELECT t.type || ':' || t.document_id || ':' || t.locale, t.type, t.document_id, t.locale, 'en',",
    "       CASE WHEN t.updated_at >= s.stamp THEN s.stamp ELSE t.updated_at END, s.rows, t.updated_at, NULL",
    "FROM localized_entry t",
    "JOIN (SELECT e.type, e.document_id,",
    f"             GREATEST(e.updated_at, {TREE.format(agg='max(r.updated_at)')}) AS stamp,",
    f"             {TREE.format(agg='count(*)')}::int AS rows",
    f"      FROM localized_entry e WHERE e.locale = 'en' AND (e.published_at IS NULL OR e.type IN {NON_DP})) s",
    "  ON s.type = t.type AND s.document_id = t.document_id",
    f"WHERE t.locale <> 'en' AND (t.published_at IS NULL OR t.type IN {NON_DP});",
]
# Chunk 12: the Default workflow (Q2's order, Strapi's colours), Q4's stage roles, Article and Page
# in it with Reviewed required (Q3), one demo entry in Ready to review assigned to Rita.
lines.append("-- review workflows (chunk 12, agents/chunks/12-review-workflows/seed/)")
lines += review_seed_sql()
lines.append("COMMIT;")
OUT.write_text("\n".join(lines) + "\n")
print(f"wrote {OUT}")

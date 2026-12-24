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
SEED_03 = ROOT / "agents" / "chunks" / "03-relations" / "seed"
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


SEED_08 = ROOT / "agents" / "chunks" / "08-media-library" / "seed"
# Who uploaded the seed files (Strapi's import has nobody): the seed's super admin.
MEDIA_OWNER = "usr_tester"


def media_seed_sql():
    """Chunk 08's rows: folders, files (ids 1-43 kept), their Strapi formats as file_format rows,
    and the 113 field values. `url` and `formats` stay NULL: the address depends on the profile's
    public bucket, so action/media_fill_addresses.yaml fills them after import_media_seed has
    copied the bytes (agents/chunks/08-media-library/notes/import.md)."""
    out = []
    for r in json.loads((SEED_08 / "folder.json").read_text()):
        out.append("INSERT INTO folder (id, document_id, name, path_id, path, parent_id, created_at, updated_at, created_by_id, updated_by_id) "
                   f"VALUES ({r['id']}, {lit(r['document_id'])}, {lit(r['name'])}, {r['path_id']}, {lit(r['path'])}, "
                   f"{lit(r['parent_id'])}, {lit(r['created_at'])}, {lit(r['updated_at'])}, {lit(MEDIA_OWNER)}, {lit(MEDIA_OWNER)});")
    originals = {a["file_id"]: a["bytes"] for a in json.loads((SEED_08 / "assets.json").read_text())
                 if a["format"] == "original"}
    files = json.loads((SEED_08 / "file.json").read_text())
    for r in files:
        key = r["hash"] + r["ext"]
        out.append("INSERT INTO file (id, document_id, name, alternative_text, caption, focal_point, width, height, "
                   "hash, ext, mime, size, size_bytes, key, original_key, state, provider, folder_id, created_at, "
                   "updated_at, published_at, created_by_id, updated_by_id) VALUES ("
                   f"{r['id']}, {lit(r['document_id'])}, {lit(r['name'])}, {lit(r['alternative_text'])}, {lit(r['caption'])}, "
                   f"{lit(r['focal_point'])}, {lit(r['width'])}, {lit(r['height'])}, {lit(r['hash'])}, {lit(r['ext'])}, "
                   f"{lit(r['mime'])}, {lit(r['size'])}, {lit(originals.get(r['id']))}, {lit(key)}, "
                   f"{lit(str(r['id']) + '/seed' + r['ext'])}, 'ready', 'contrapi', {lit(r['folder_id'])}, "
                   f"{lit(r['created_at'])}, {lit(r['updated_at'])}, {lit(r['published_at'])}, {lit(MEDIA_OWNER)}, {lit(MEDIA_OWNER)});")
        for fmt, f in (r["formats"] or {}).items():
            out.append("INSERT INTO file_format (id, file_id, format, key, width, height, size_bytes, mime) VALUES ("
                       f"{lit(str(r['id']) + ':' + fmt)}, {r['id']}, {lit(fmt)}, {lit(f['hash'] + f['ext'])}, "
                       f"{lit(f['width'])}, {lit(f['height'])}, {lit(f['sizeInBytes'])}, {lit(f['mime'])});")
    links = json.loads((SEED_08 / "media_links.json").read_text())["links"]
    for l in links:
        if l.get("link_table") == "product_image":
            out.append("INSERT INTO product_image (id, product_id, file_id, position, updated_at, entry_type, entry_id, created_by_id, locale) "
                       f"SELECT 'product_image:' || lpad(to_hex({l['strapi_link_id']}), 16, '0'), p.id, {l['file_id']}, {l['position']}, "
                       f"p.updated_at, 'product', p.id, p.created_by_id, p.locale FROM product p WHERE p.id = {l['row_id']};")
        else:
            out.append(f"UPDATE {l['table']} SET {l['column']} = {l['file_id']} WHERE id = {lit(l['row_id'])};")
    out.append("SELECT setval(pg_get_serial_sequence('folder', 'id'), (SELECT max(id) FROM folder));")
    out.append("SELECT setval(pg_get_serial_sequence('file', 'id'), (SELECT max(id) FROM file));")
    return out


COMPONENT_LINKS = ["social_media_card_logo", "brands_logo", "faq_block_faq", "pricing_plan",
                   "related_articles_article", "related_products_product", "testimonials_testimonial"]


def component_links_sql():
    """Chunk 03's component links (247 rows, agents/chunks/03-relations/seed/component_links.json)
    and the navbar / footer logos (component_logo.json). `is_list_row` is a placeholder until the
    COMPONENT LINK STAMPS statements set it from the entry row."""
    out = []
    links = json.loads((SEED_03 / "component_links.json").read_text())
    total = sum(len(v) for v in links.values())
    out.append(f"-- component links: {total} rows (chunk 03, agents/chunks/03-relations/seed/component_links.json)")
    for t in COMPONENT_LINKS:
        for r in links[t]:
            cols = [c for c in r if c != "id"]
            parent = next(c for c in cols if c.endswith("_id") and not c.endswith("_document_id"))
            target = next(c for c in cols if c.endswith("_document_id"))
            out.append(f"INSERT INTO {t} (id, {parent}, {target}, position, is_list_row) VALUES "
                       f"({lit(r['id'])}, {lit(r[parent])}, {lit(r[target])}, {lit(r['position'])}, true);")
    # The links Strapi left out of published copies (targets never published), which contrapi's
    # publish keeps: a seeded published entry has its draft's links (published_copy_links.json).
    extra = json.loads((SEED_03 / "published_copy_links.json").read_text())
    out.append("-- links Strapi left out of published copies (agents/chunks/03-relations/seed/published_copy_links.json)")
    for t, rows in extra["add"].items():
        for r in rows:
            cols = [c for c in r if c != "id"]
            parent = next(c for c in cols if c.endswith("_id") and not c.endswith("_document_id"))
            target = next(c for c in cols if c.endswith("_document_id"))
            out.append(f"INSERT INTO {t} (id, {parent}, {target}, position, is_list_row) VALUES "
                       f"({lit(r['id'])}, {lit(r[parent])}, {lit(r[target])}, {lit(r['position'])}, true);")
    for t, rows in extra["position"].items():
        for r in rows:
            out.append(f"UPDATE {t} SET position = {lit(r['position'])} WHERE id = {lit(r['id'])};")
    logos = json.loads((SEED_03 / "component_logo.json").read_text())
    out.append("-- navbar and footer logos (chunk 03, agents/chunks/03-relations/seed/component_logo.json)")
    for t in ["navbar", "footer"]:
        for r in logos[t]:
            out.append(f"UPDATE {t} SET logo_document_id = {lit(r['logo_document_id'])} WHERE id = {lit(r['id'])};")
    return out


# `make_seed.py component_links`: only chunk 03's component links and logos (to stdout), for a
# database that has the rest.
if len(sys.argv) > 1 and sys.argv[1] == "component_links":
    schema_text = (ROOT / "tests" / "schema.sql").read_text()
    print("BEGIN;")
    print("\n".join([f"DELETE FROM {t};" for t in COMPONENT_LINKS]
                    + ["UPDATE navbar SET logo_document_id = NULL;", "UPDATE footer SET logo_document_id = NULL;"]
                    + component_links_sql()))
    print(schema_text[schema_text.index("-- COMPONENT LINK STAMPS BEGIN"):schema_text.index("-- COMPONENT LINK STAMPS END")].rstrip())
    print("COMMIT;")
    sys.exit(0)


MEDIA_DELETE = ["DELETE FROM product_image;",
                "UPDATE article SET image_id = NULL;", "UPDATE logo SET image_id = NULL;",
                "UPDATE seo SET meta_image_id = NULL;", "UPDATE person SET image_id = NULL;",
                "UPDATE social_icon_link SET image_id = NULL;",
                "DELETE FROM file_format;", "DELETE FROM file;", "DELETE FROM folder;"]

# `make_seed.py media`: only chunk 08's rows (to stdout), for a database that has the rest.
if len(sys.argv) > 1 and sys.argv[1] == "media":
    print("BEGIN;")
    print("\n".join(MEDIA_DELETE + media_seed_sql()))
    print("COMMIT;")
    sys.exit(0)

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
    "-- Media library (chunk 08): the field values and files go before the rows they point at.",
    *MEDIA_DELETE,
    "DELETE FROM article_category;",
    *[f"DELETE FROM {t};" for t in COMPONENT_LINKS],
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
# Chunk 03: article <-> category links (link components under the article rows), after the owners:
# each takes its article row's version key on insert, then its entry, creator, locale and
# updated_at by the statements tests/schema.sql runs (LINK STAMPS).
links = json.loads((SEED_03 / "article_category.json").read_text())
lines.append(f"-- article_category: {len(links)} rows (chunk 03, agents/chunks/03-relations/seed/article_category.json)")
for r in links:
    lines.append("INSERT INTO article_category (id, article_id, category_document_id, position, article_position, is_list_row) "
                 f"SELECT {lit(r['id'])}, a.id, {lit(r['category_document_id'])}, {lit(r['position'])}, "
                 f"{lit(r['article_position'])}, a.is_list_row FROM article a WHERE a.id = {r['article_id']};")
start = schema.index("-- LINK STAMPS BEGIN")
end = schema.index("-- LINK STAMPS END")
lines.append(schema[start:end].rstrip())
# Chunk 03: the relations inside components (component-relations.md "Seed"): the seven link
# tables' rows under their component rows, then their stamps from the component row and its
# entry (COMPONENT LINK STAMPS in tests/schema.sql), and the navbars' and footers' logos.
lines += component_links_sql()
start = schema.index("-- COMPONENT LINK STAMPS BEGIN")
end = schema.index("-- COMPONENT LINK STAMPS END")
lines.append(schema[start:end].rstrip())
# Chunk 08: folders, files, formats and the field values (after the owners: product_image rows
# take their product's creator and locale).
lines.append("-- media library (chunk 08, agents/chunks/08-media-library/seed/)")
lines += media_seed_sql()
# Chunk 03 (trial, plan -> product only): each plan row's product document and its place in the
# product's list. is_list_row is computed by Postgres.
lines.append("-- plan -> product (chunk 03 trial, agents/chunks/03-relations/seed/plan.product.json)")
for t in ["plan", "category"]:
    for r in json.loads((SEED_03 / f"{t}.product.json").read_text()):
        lines.append(f"UPDATE {t} SET product_document_id = {lit(r['product_document_id'])}, "
                     f"product_position = {lit(r['product_position'])} WHERE id = {r['id']};")
# Chunk 07: a translation record for every seeded non-default draft (or only) row, translated
# from en. Its stamp is the en tree's when the target was edited after it, else the target's own
# updated_at, so English changes made after the last edit of the translation read outdated
# (agents/chunks/07-translations/notes/worklist-and-outdated.md, "Seed").
NON_DP = "('blog_page', 'category', 'faq', 'product_page')"
# Link rows (chunk 03) aren't translated: left out as table/translation_todo.yaml leaves them out.
TREE = "(SELECT {agg} FROM entry_tree_row r WHERE r.entry_type = e.type AND r.entry_id = e.id AND split_part(r.id, ':', 1) NOT IN ('article_category', 'social_media_card_logo', 'brands_logo', 'faq_block_faq', 'pricing_plan', 'related_articles_article', 'related_products_product', 'testimonials_testimonial'))"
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

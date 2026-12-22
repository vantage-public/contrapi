"""Exports chunk 03's relation seed from the reference LaunchPad Postgres (container
launchpad-postgres-1) into this folder, in our column names. Read only.

    python3 agents/chunks/03-relations/seed/export_links.py

Writes component_links.json (the 7 component link tables) and component_logo.json (the
navbar / footer `logo_document_id`). Our component ids are `<table>:<Strapi id, 16 digits>`
(chunks 04/05 seeds); only sources present in those seeds are kept. Positions are renumbered
1..n per source in Strapi's `*_ord` order; a document listed twice by one source is dropped
(reported). Checked 2026-12-22: 247 links, every target document has a row in its source's
locale. `locale`, `is_list_row`, `entry_type`, `entry_id`, `created_by_id` are not exported:
make_seed.py fills them from the source row, as it does for component rows.
"""
import json
import pathlib
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SEED_04 = ROOT / "agents/chunks/04-components/seed"
SEED_05 = ROOT / "agents/chunks/05-dynamic-zones/seed"


def q(sql):
    out = subprocess.run(
        ["docker", "exec", "launchpad-postgres-1", "sh", "-c",
         'psql -U "$POSTGRES_USER" -d "${POSTGRES_DB:-strapi}" -At -F "\t" -c "$0"', sql],
        check=True, capture_output=True, text=True).stdout
    return [line.split("\t") for line in out.splitlines() if line]


def pad(table, i):
    return f"{table}:{int(i):016d}"


def ids(folder, table):
    return {r["id"]: r for r in json.loads((folder / f"{table}.json").read_text())}


# (our link table, our source table, its seed folder, Strapi link table, Strapi source column,
#  Strapi target table, target column, our target type, ord column)
LINKS = [
    ("social_media_card_logo", "social_media_card", SEED_04, "components_cards_social_media_cards_logos_lnk", "social_media_card_id", "logos", "logo_id", "logo", "logo_ord"),
    ("brands_logo", "brands_block", SEED_05, "components_dynamic_zone_brands_logos_lnk", "brands_id", "logos", "logo_id", "logo", "logo_ord"),
    ("faq_block_faq", "faq_block", SEED_05, "components_dynamic_zone_faqs_faqs_lnk", "faq_id", "faqs", "inv_faq_id", "faq", "faq_ord"),
    ("pricing_plan", "pricing_block", SEED_05, "components_dynamic_zone_pricings_plans_lnk", "pricing_id", "plans", "plan_id", "plan", "plan_ord"),
    ("related_articles_article", "related_articles_block", SEED_05, "components_dynamic_zone_related_articles_articles_lnk", "related_articles_id", "articles", "article_id", "article", "article_ord"),
    ("related_products_product", "related_products_block", SEED_05, "components_dynamic_zone_related_products_products_lnk", "related_products_id", "products", "product_id", "product", "product_ord"),
    ("testimonials_testimonial", "testimonials_block", SEED_05, "components_dynamic_zone_testimonials_testimonials_lnk", "testimonials_id", "testimonials", "testimonial_id", "testimonial", "testimonial_ord"),
]


def main():
    out = {}
    report = []
    for link, src, folder, lnk, scol, ttable, tcol, ttype, ord_col in LINKS:
        known = ids(folder, src)
        rows = q(f"SELECT l.id, l.{scol}, t.document_id, coalesce(t.locale, ''), l.{ord_col} "
                 f"FROM {lnk} l JOIN {ttable} t ON t.id = l.{tcol} ORDER BY l.{scol}, l.{ord_col}, l.id")
        by_src = {}
        for lid, sid, doc, tloc, _ord in rows:
            key = pad(src, sid)
            if key not in known:
                continue
            by_src.setdefault(key, []).append((lid, doc, tloc))
        lst = []
        for key, items in by_src.items():
            seen = set()
            pos = 0
            for lid, doc, tloc in items:
                if doc in seen:
                    report.append(f"{link}: {key} lists {doc} twice (cross-locale copy), dropped")
                    continue
                seen.add(doc)
                pos += 1
                # The target row's locale isn't kept: a link stores the document and reads it in
                # the source entry's locale (16 French pricing links point at English plan rows
                # in Strapi; the plans exist in French, so they read the French plans).
                lst.append({"id": pad(link, lid), f"{src}_id": key,
                            f"{ttype}_document_id": doc, "position": pos})
        out[link] = lst
    logos = {}
    for src, lnk, scol in [("navbar", "components_global_navbars_logo_lnk", "navbar_id"),
                           ("footer", "components_global_footers_logo_lnk", "footer_id")]:
        known = ids(SEED_04, src)
        logos[src] = [{"id": pad(src, sid), "logo_document_id": doc}
                      for sid, doc in q(f"SELECT l.{scol}, t.document_id FROM {lnk} l JOIN logos t ON t.id = l.logo_id ORDER BY 1")
                      if pad(src, sid) in known]
    (HERE / "component_links.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    (HERE / "component_logo.json").write_text(json.dumps(logos, indent=1) + "\n")
    for k, v in out.items():
        print(f"{k}: {len(v)} links from {len({r[next(c for c in r if c.endswith('_id') and c != 'id')] for r in v})} sources")
    print("navbar/footer logos:", {k: len(v) for k, v in logos.items()})
    print("\n".join(report) or "no duplicates")


if __name__ == "__main__":
    main()

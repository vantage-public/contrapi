#!/usr/bin/env python3
"""Export the LaunchPad Media Library metadata from the reference Strapi Postgres (read only).

Writes, next to this script:
  folder.json       the 3 folders (Strapi upload_folders + upload_folders_parent_lnk)
  file.json         the 43 files (Strapi files + files_folder_lnk), formats parsed
  media_links.json  every media field value, mapped to contrapi's tables and row ids
  assets.json       the 115 binary files on disk (refs/launchpad/strapi/public/uploads),
                    one entry per original and per format, with their byte size

Run: python3 -I agents/chunks/08-media-library/seed/export_media.py
The binaries stay in refs/; import_media (notes/import.md) reads them from there.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
UPLOADS = os.path.join(ROOT, "refs", "launchpad", "strapi", "public", "uploads")


def q(sql):
    out = subprocess.run(
        ["docker", "exec", "launchpad-postgres-1", "sh", "-c",
         'psql -U "$POSTGRES_USER" -d "${POSTGRES_DB:-strapi}" -At -c "$0"', sql],
        check=True, capture_output=True, text=True,
    ).stdout
    return [json.loads(line) for line in out.splitlines() if line.strip()]


def iso(ts):
    return None if ts is None else ts.replace(" ", "T") + "Z" if "T" not in ts else ts


# Strapi's morph type and field -> our table, column (single) or link table (multiple).
# Component rows keep their Strapi id in contrapi as "<table>:<16 digits>" (chunk 04 seed).
PLACES = {
    ("api::article.article", "image"): {"table": "article", "column": "image_id", "int_id": True},
    ("api::logo.logo", "image"): {"table": "logo", "column": "image_id", "int_id": True},
    ("api::product.product", "images"): {"table": "product", "link_table": "product_image", "int_id": True},
    ("shared.seo", "metaImage"): {"table": "seo", "column": "meta_image_id", "int_id": False},
    ("shared.user", "image"): {"table": "person", "column": "image_id", "int_id": False},
    ("shared.social-media-icon-links", "image"): {"table": "social_icon_link", "column": "image_id", "int_id": False},
}


def main():
    folders = q("""
      SELECT row_to_json(t) FROM (
        SELECT f.id, f.document_id, f.name, f.path_id, f.path,
               (SELECT l.inv_folder_id FROM upload_folders_parent_lnk l WHERE l.folder_id = f.id) AS parent_id,
               to_char(f.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
               to_char(f.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at
        FROM upload_folders f ORDER BY f.id) t""")

    files = q("""
      SELECT row_to_json(t) FROM (
        SELECT f.id, f.document_id, f.name, f.alternative_text, f.caption, f.focal_point,
               f.width, f.height, f.formats, f.hash, f.ext, f.mime, f.size::float8 AS size, f.url,
               f.preview_url, f.provider, f.folder_path,
               (SELECT l.folder_id FROM files_folder_lnk l WHERE l.file_id = f.id) AS folder_id,
               to_char(f.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
               to_char(f.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at,
               to_char(f.published_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS published_at
        FROM files f ORDER BY f.id) t""")

    raw_links = q("""
      SELECT row_to_json(t) FROM (
        SELECT m.id AS link_id, m.file_id, m.related_id, m.related_type, m.field, m."order" AS position
        FROM files_related_mph m ORDER BY m.related_type, m.related_id, m.field, m."order", m.id) t""")

    links = []
    dropped = []
    seen_single = {}
    for l in raw_links:
        place = PLACES.get((l["related_type"], l["field"]))
        if place is None:
            dropped.append(dict(l, reason="no contrapi place for this type and field"))
            continue
        rid = l["related_id"] if place["int_id"] else "%s:%016d" % (place["table"], l["related_id"])
        entry = {"table": place["table"], "row_id": rid, "file_id": l["file_id"],
                 "strapi_link_id": l["link_id"]}
        if "link_table" in place:
            entry.update({"link_table": place["link_table"], "position": int(l["position"] or 1)})
            links.append(entry)
            continue
        entry["column"] = place["column"]
        key = (place["table"], rid, place["column"])
        # A single media field with several link rows (logo rows 1,3,5,7,9,11,13 in the seed):
        # keep the one Strapi's REST answers today, the lowest file id (notes/import.md, Q9).
        if key in seen_single:
            prev = seen_single[key]
            keep, drop = (prev, entry) if prev["file_id"] <= entry["file_id"] else (entry, prev)
            if keep is entry:
                links[links.index(prev)] = entry
            seen_single[key] = keep
            dropped.append(dict(drop, reason="second link on a single media field; Strapi answers file %d" % keep["file_id"]))
            continue
        seen_single[key] = entry
        links.append(entry)

    assets = []
    for f in files:
        names = [("original", f["hash"] + f["ext"])]
        for k, v in sorted((f["formats"] or {}).items()):
            names.append((k, v["hash"] + v["ext"]))
        for fmt, n in names:
            p = os.path.join(UPLOADS, n)
            assets.append({"file_id": f["id"], "format": fmt, "file": n,
                           "bytes": os.path.getsize(p) if os.path.exists(p) else None})

    missing = [a for a in assets if a["bytes"] is None]
    for name, data in [("folder.json", folders), ("file.json", files),
                       ("media_links.json", {"links": links, "dropped": dropped}),
                       ("assets.json", assets)]:
        with open(os.path.join(HERE, name), "w") as fh:
            json.dump(data, fh, indent=1, ensure_ascii=False)
            fh.write("\n")
    print("folders %d, files %d, links %d (dropped %d), assets %d (missing %d)"
          % (len(folders), len(files), len(links), len(dropped), len(assets), len(missing)))
    if missing:
        print("missing:", [a["file"] for a in missing], file=sys.stderr)


if __name__ == "__main__":
    main()

// The Media Library's rules (chunk 08): file and folder hooks, the confirm plan, Strapi's file
// object, the delete refusal. Helpers return a refusal message (or ()) and the caller throws or
// fails it, as lib/content.rhai does. No table() here: callers pass handles.
// Spec: agents/chunks/08-media-library/notes/ (storage.md, upload-and-formats.md, folders.md,
// usage-and-delete.md, media-fields.md)

// ---------------------------------------------------------------- kinds and names

// Strapi's four kinds (utils/typeFromMime): image, video, audio, file.
fn kind_of(mime) {
    if mime == () { return "file"; }
    let m = mime.to_string();
    if m.starts_with("image/") { "image" } else if m.starts_with("video/") { "video" }
    else if m.starts_with("audio/") { "audio" } else { "file" }
}

// What the tool may find and we accept, by kind (upload-and-formats.md step 5).
fn accepted_mimes() {
    #{
        image: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/tiff", "image/svg+xml"],
        video: ["video/mp4", "video/webm", "video/quicktime"],
        audio: ["audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav", "audio/aac", "audio/mp4"],
        file: ["application/pdf", "text/plain", "text/csv", "application/zip", "application/json",
               "application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint",
               "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
               "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
               "application/vnd.openxmlformats-officedocument.presentationml.presentation"]
    }
}

fn is_accepted(kind, mime) {
    let m = accepted_mimes()[kind];
    m != () && m.contains(mime)
}

// The extension for a found type (the public copy is named by what the bytes are).
fn ext_for(mime, fallback) {
    let m = #{ "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
               "image/avif": ".avif", "image/tiff": ".tiff", "image/svg+xml": ".svg",
               "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
               "audio/mpeg": ".mp3", "audio/ogg": ".ogg", "audio/wav": ".wav", "audio/x-wav": ".wav",
               "audio/aac": ".aac", "audio/mp4": ".m4a", "application/pdf": ".pdf", "text/plain": ".txt",
               "text/csv": ".csv", "application/zip": ".zip", "application/json": ".json" };
    let e = m[mime];
    if e == () { fallback } else { e }
}

// The extension of a file name, lower case with its dot (".png"), or "".
fn ext_of(name) {
    let n = name.to_string();
    let i = n.len() - 1;
    while i >= 0 {
        let c = n.sub_string(i, 1);
        if c == "." { let e = n.sub_string(i, n.len() - i); return e.to_lower(); }
        if c == "/" { return ""; }
        i -= 1;
    }
    ""
}

// The name without its extension.
fn base_of(name) {
    let n = name.to_string();
    let e = ext_of(n);
    if e == "" { n } else { n.sub_string(0, n.len() - e.len()) }
}

// Strapi's file name slug: letters and digits kept, everything else one `_`, at most 60 chars.
fn slug_base(name) {
    let out = "";
    let last_us = false;
    for c in base_of(name).chars() {
        let ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
        if ok { out += c; last_us = false; }
        else if !last_us && out != "" { out += "_"; last_us = true; }
    }
    while out.ends_with("_") { out = out.sub_string(0, out.len() - 1); }
    if out == "" { out = "file"; }
    if out.len() > 60 { out = out.sub_string(0, 60); }
    out
}

// A new hash: the slug and 16 random hex digits; never repeats in practice, and confirm checks.
fn new_hash(name) { slug_base(name) + "_" + random_string(16, "0123456789abcdef") }

// A name refused for an upload or a rename, as the message, or ().
fn name_problem(name) {
    if name == () { return "Name is required"; }
    let n = name.to_string();
    let t = n;
    t.trim();
    if t == "" { return "Name is required"; }
    if n.contains("/") || n.contains("\\") { return "File name contains invalid characters"; }
    for c in n.chars() {
        if c < ' ' || c == '\x7f' { return "File name contains invalid characters"; }
    }
    if n.len() > 255 { return "File name can have at most 255 characters"; }
    ()
}

// "20 MB" from bytes (the size limit's words).
fn mb_text(bytes) { `${bytes / 1048576} MB` }

// KB with two decimals (Strapi's `size`).
fn kb(bytes) {
    if bytes == () { return (); }
    // Strapi's own sum: bytes / 1000, rounded to 2 decimals in floating point (2128095 bytes is
    // 2128.09, not 2128.1: 2128.095 is a hair under in binary). Chunk 10 compares with it.
    (bytes.to_float() / 1000.0 * 100.0).round() / 100.0
}

// The size limit in bytes: MAX_IMAGE (MB) from the profile through app.media_max_mb, 20 by default.
fn max_bytes(setting) {
    let mb = 20;
    if setting != () {
        let s = setting.to_string();
        s.trim();
        if s != "" { try { let v = parse_int(s); if v > 0 { mb = v; } } catch (e) { } }
    }
    if mb > 100 { mb = 100; }   // one PUT to the bucket carries at most 100 MB
    mb * 1048576
}

// ---------------------------------------------------------------- the file row's hooks

fn file_normalise(record, stored, op, session, now) {
    let user_id = if session != () { session.user_id } else { () };
    record.locale = ();
    if record.name != () { let n = record.name.to_string(); n.trim(); record.name = n; }
    if op == "insert" {
        if record.document_id == () || record.document_id == "" {
            record.document_id = random_string(1, "abcdefghijklmnopqrstuvwxyz") + random_string(23, "abcdefghijklmnopqrstuvwxyz0123456789");
        }
        if record.created_at == () { record.created_at = now; }
        if record.updated_at == () { record.updated_at = now; }
        if record.published_at == () { record.published_at = now; }
        if record.provider == () { record.provider = "contrapi"; }
        if user_id != () && record.created_by_id == () { record.created_by_id = user_id; }
        if user_id != () { record.updated_by_id = user_id; }
        return record;
    }
    let changed = false;
    for c in ["name", "alternative_text", "caption", "folder_id", "url", "state"] {
        if record[c] != stored[c] { changed = true; }
    }
    if changed {
        if record.updated_at == stored.updated_at { record.updated_at = now; }
        if user_id != () { record.updated_by_id = user_id; }
    }
    record
}

// `h`: #{ folder }.
fn file_problem(h, record, stored, op) {
    let p = name_problem(record.name);
    if p != () { return p; }
    if record.alternative_text != () && record.alternative_text.to_string().len() > 1000 {
        return "Alternative text can have at most 1000 characters";
    }
    if record.folder_id != () && (stored == () || record.folder_id != stored.folder_id) {
        if h.folder.get(record.folder_id) == () { return "This folder no longer exists"; }
    }
    ()
}

// ---------------------------------------------------------------- where a file is used

// The tables and columns that hold a file id (media-fields.md).
fn field_tables() { ["article", "logo", "seo", "person", "social_icon_link", "product_image"] }
fn field_columns() {
    [#{ table: "article", column: "image_id" }, #{ table: "logo", column: "image_id" },
     #{ table: "seo", column: "meta_image_id" }, #{ table: "person", column: "image_id" },
     #{ table: "social_icon_link", column: "image_id" }, #{ table: "product_image", column: "file_id" }]
}

// How many places use the file. The row's `use_count` (SQL over the view file_usage_flat, which
// sees every entry whoever asks and also image blocks); where that isn't computed (the
// scenarios' in-memory tables) the field columns are counted. `h`: field_tables() handles.
fn use_count(h, row) {
    if row.use_count != () { return row.use_count; }
    let n = 0;
    for fc in field_columns() { n += h[fc.table].where(fc.column, row.id).count(); }
    n
}

fn entries_word(n) { if n == 1 { "1 entry" } else { `${n} entries` } }

// The titles of up to three uses the person can see: ` (Article "Orbit", …)`, or "".
fn usage_names(h, id) {
    if !("file_usage" in h) { return ""; }
    let list = h.file_usage.where("file_id", id).limit(4).list();
    if list.len() == 0 { return ""; }
    let names = [];
    for u in list {
        if names.len() == 3 { names.push("…"); break; }
        let t = if u.entry_title == () || u.entry_title == "" { "Untitled" } else { u.entry_title };
        names.push(`${type_label(u.entry_type)} "${t}"`);
    }
    " (" + names.reduce(|s, x| if s == "" { x } else { s + ", " + x }, "") + ")"
}

fn type_label(t) {
    let m = #{ article: "Article", blog_page: "Blog page", category: "Category", faq: "FAQ",
               global: "Global", logo: "Logo", page: "Page", plan: "Plan", product_page: "Product page",
               product: "Product", redirection: "Redirection", testimonial: "Testimonial" };
    let l = m[t];
    if l == () { t } else { l }
}

// The refusal for deleting `rows` (file rows) while any is used (Q4: refuse, list where), or ().
// `h`: field_tables() handles, and `file_usage` for the names.
fn delete_refusal(h, rows) {
    let used = [];
    for r in rows {
        let n = use_count(h, r);
        if n > 0 { used.push(#{ row: r, n: n }); }
    }
    if used.len() == 0 { return (); }
    if used.len() == 1 {
        let u = used[0];
        return `This file is used in ${entries_word(u.n)}: "${u.row.name}"${usage_names(h, u.row.id)}. Remove it from there first; nothing was deleted.`;
    }
    let parts = used.map(|u| `"${u.row.name}" (${entries_word(u.n)})`);
    let text = parts.reduce(|s, x| if s == "" { x } else { s + ", " + x }, "");
    `${used.len()} files are still used: ${text}. Remove them from there first; nothing was deleted.`
}

// ---------------------------------------------------------------- folders

fn folder_normalise(record, stored, op, session, now) {
    let user_id = if session != () { session.user_id } else { () };
    record.locale = ();
    if op == "insert" {
        if record.document_id == () || record.document_id == "" {
            record.document_id = random_string(1, "abcdefghijklmnopqrstuvwxyz") + random_string(23, "abcdefghijklmnopqrstuvwxyz0123456789");
        }
        if record.created_at == () { record.created_at = now; }
        if record.updated_at == () { record.updated_at = now; }
        if user_id != () && record.created_by_id == () { record.created_by_id = user_id; }
        if user_id != () { record.updated_by_id = user_id; }
        return record;
    }
    if record.name != stored.name || record.parent_id != stored.parent_id {
        record.updated_at = now;
        if user_id != () { record.updated_by_id = user_id; }
    }
    record
}

// before_insert: the next path id and the parent's path (Strapi's path_id = max + 1).
fn folder_place(t, record) {
    let last = t.sort("path_id", "desc").first();
    let pid = if last == () || last.path_id == () { 1 } else { last.path_id + 1 };
    record.path_id = pid;
    let parent = if record.parent_id == () { () } else { t.get(record.parent_id) };
    record.path = if parent == () || parent.path == () { `/${pid}` } else { `${parent.path}/${pid}` };
    record
}

// Folder rules (folders.md), as the message, or (). `t`: the folder table.
fn folder_problem(t, record, stored, op) {
    let name = record.name;
    if name == () || name.to_string() == "" { return "Name is required"; }
    let n = name.to_string();
    let trimmed = n;
    trimmed.trim();
    if trimmed == "" { return "Name is required"; }
    if trimmed != n { return "Folder names can't start or end with a space"; }
    if n.contains("/") { return "Folder names can't contain /"; }
    if n.len() > 255 { return "Folder names can have at most 255 characters"; }
    if record.parent_id != () {
        let parent = t.get(record.parent_id);
        if parent == () { return "This folder no longer exists"; }
        if stored != () {
            // the parent may not be the folder itself or below it
            let p = parent;
            let hops = 0;
            while p != () && hops < 100 {
                if p.id == stored.id { return "A folder can't be moved inside itself"; }
                p = if p.parent_id == () { () } else { t.get(p.parent_id) };
                hops += 1;
            }
        }
    }
    let siblings = if record.parent_id == () { t.where("parent_id", "is", null()) } else { t.where("parent_id", record.parent_id) };
    siblings = siblings.where("name", n);
    if stored != () { siblings = siblings.where("id", "ne", stored.id); }
    if siblings.count() > 0 { return `A folder named "${n}" already exists here`; }
    ()
}

// ---------------------------------------------------------------- confirm: the plan

// The sizes as #{ thumbnail: [245, 156], large: [1000, 1000], … } from app.media_formats
// ("thumbnail:245x156,large:1000,medium:750,small:500"); Strapi's defaults when unset.
fn breakpoints(setting) {
    let text = if setting == () || setting.to_string() == "" { "thumbnail:245x156,large:1000,medium:750,small:500" } else { setting.to_string() };
    let out = [];
    for part in text.split(",") {
        let kv = part.split(":");
        if kv.len() != 2 { continue; }
        let name = kv[0];
        name.trim();
        let dims = kv[1].split("x");
        let w = parse_int(dims[0]);
        let h = if dims.len() > 1 { parse_int(dims[1]) } else { w };
        out.push(#{ format: name, width: w, height: h });
    }
    out
}

// Raster images that get sizes (SVG stays the vector it is; Q12).
fn resizable(mime) {
    ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/tiff"].contains(mime)
}

// What the tool makes of the original: a raster image is re-encoded ("original"), an SVG is
// cleaned ("svg": scripts, handlers and outside references removed), anything else is copied.
// An image is never published as it was uploaded.
fn original_spec(mime) {
    if resizable(mime) { "original" } else if mime == "image/svg+xml" { "svg" } else { "copy" }
}

// The outputs confirm writes to the public table: the cleaned original, then each size the image
// is larger than (fit inside, never enlarged; Strapi's rule `bp < width || bp < height`).
// Each: #{ format, key, spec, width, height } (`spec` tells the tool what to make).
fn format_plan(found, hash, ext, setting) {
    let out = [#{ format: "original", key: hash + ext, spec: original_spec(found.mime),
                  fit_w: (), fit_h: () }];
    if found.kind != "image" || !resizable(found.mime) || found.width == () || found.height == () { return out; }
    for bp in breakpoints(setting) {
        if bp.width < found.width || bp.height < found.height {
            out.push(#{ format: bp.format, key: bp.format + "_" + hash + ext, spec: bp.format,
                        fit_w: bp.width, fit_h: bp.height });
        }
    }
    out
}

// Strapi's `formats` object (JSON text) from the derive step's outputs (full addresses), or ()
// when there are no sizes. A size bigger than the cleaned original is left out (Q3).
fn formats_of(outputs, hash, ext, name, mime) {
    let orig = outputs.filter(|o| o.format == "original");
    let limit = if orig.len() > 0 { orig[0].bytes } else { () };
    let m = #{};
    for o in outputs {
        if o.format == "original" { continue; }
        if limit != () && o.bytes != () && o.bytes > limit { continue; }
        m[o.format] = #{ ext: ext, url: o.url, hash: base_of(o.key), mime: mime,
                         name: o.format + "_" + name, path: (), size: kb(o.bytes),
                         width: o.width, height: o.height, sizeInBytes: o.bytes };
    }
    if m.keys().len() == 0 { () } else { m }
}

// Strapi's file object for a `file` row (serving-and-rest-shape.md): what an image block of the
// Blocks editor embeds, and what chunk 10's REST answers. Full addresses; no other read.
fn strapi_file(f) {
    let formats = ();
    if f.formats != () && f.formats != "" { try { formats = parse_json(f.formats); } catch (e) { } }
    #{ id: f.id, documentId: f.document_id, name: f.name, alternativeText: f.alternative_text,
       caption: f.caption, focalPoint: (), width: f.width, height: f.height, formats: formats,
       hash: f.hash, ext: f.ext, mime: f.mime, size: if f.size == () { () } else { parse_float(f.size.to_string()) },
       url: f.url, previewUrl: f.preview_url, provider: "local", provider_metadata: (),
       createdAt: f.created_at, updatedAt: f.updated_at, publishedAt: f.published_at }
}

// The last segment of an address or key ("/uploads/a_1.png" → "a_1.png").
fn last_segment(u) {
    if u == () { return ""; }
    let parts = u.to_string().split("/");
    parts[parts.len() - 1]
}

// Strapi's `formats` object from file_format rows (the seed import and the address rewrite).
fn formats_from_rows(rows, file) {
    let m = #{};
    for r in rows {
        if r.url == () { continue; }
        let e = ext_of(r.key);
        m[r.format] = #{ ext: e, url: r.url, hash: base_of(r.key), mime: r.mime,
                         name: r.format + "_" + file.name, path: (), size: kb(r.size_bytes),
                         width: r.width, height: r.height, sizeInBytes: r.size_bytes };
    }
    if m.keys().len() == 0 { () } else { m.to_json() }
}

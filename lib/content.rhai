// Content types the Content Manager edits, what each one supports, who may change entries, and
// the field rules every write of an entry obeys (the content tables' hooks call `normalise` and
// `validate` below). One list, so an action that takes a type from a client can't reach any
// other table.
// Spec: agents/chunks/01-content-lists/, agents/chunks/02-edit-view/notes/ (save-and-create,
// validation, uid-slug).

fn types() {
    ["article", "blog_page", "category", "faq", "global", "logo",
     "page", "plan", "product_page", "product", "redirection", "testimonial"]
}

// Types whose entries exist once per locale. logo and redirection keep locale NULL.
fn localized() {
    ["article", "blog_page", "category", "faq", "global",
     "page", "plan", "product_page", "product", "testimonial"]
}

// Types with draft & publish: a draft row (published_at NULL) and, once published, a published
// row per document and locale. The others have one row, always published.
fn draft_and_publish() {
    ["article", "global", "page", "plan", "product", "redirection", "testimonial"]
}

// Single types: one document per type (one row per locale).
fn singles() { ["blog_page", "global", "product_page"] }

fn is_type(t) { types().contains(t) }
fn is_localized(t) { localized().contains(t) }
fn has_draft_and_publish(t) { draft_and_publish().contains(t) }
fn is_single(t) { singles().contains(t) }

// Locales until the `locale` table of chunk 07.
fn locales() { ["en", "fr"] }
fn default_locale() { "en" }
fn locale_name(code) {
    if code == "en" { "English" } else if code == "fr" { "French" } else { `${code}` }
}

// How a type is named in messages: "article", "/blog".
fn type_name(t) {
    if t == "blog_page" { "/blog" } else if t == "product_page" { "/products" }
    else if t == "faq" { "FAQ" } else { t }
}

// Who may change (delete, edit) which entries, as Strapi's default roles do:
// Super Admin and Editor any entry, Author only the entries they created.
// `role` and `user_id` come from the caller's session; `rows` are the rows about to change.
// Returns true when every row may be changed. Callers fail() the whole run otherwise,
// before writing anything.
fn may_change(role, user_id, rows) {
    if role == "super_admin" || role == "editor" { return true; }
    if role != "author" || user_id == () { return false; }
    for r in rows {
        if r.created_by_id != user_id { return false; }
    }
    true
}

// ---------------------------------------------------------------- fields

// One editable field. Kinds: string (one line, max 255), text (multi-line), uid (a slug),
// int, bool, blocks (rich text as Strapi's JSON).
fn field(name, kind, label) {
    #{
        name: name, kind: kind, label: label, required: false,
        max_length: if kind == "string" { 255 } else { () },
        min_length: (), target: (), "default": (), hint: ()
    }
}

// The editable scalar fields of a type, as a map by name. Relations, media, components and
// dynamic zones arrive with chunks 03, 08, 04 and 05.
fn fields(t) {
    let list = [];
    if t == "article" {
        list.push(field("title", "string", "Title"));
        let d = field("description", "text", "Description");
        d.required = true;
        d.hint = "Appears on the /blog page";
        list.push(d);
        let s = field("slug", "uid", "Slug");
        s.target = "title";
        list.push(s);
        list.push(field("content", "blocks", "Content"));
    } else if t == "blog_page" {
        list.push(field("heading", "string", "Heading"));
        list.push(field("sub_heading", "string", "Sub heading"));
    } else if t == "category" {
        list.push(field("name", "string", "Name"));
    } else if t == "faq" {
        list.push(field("question", "string", "Question"));
        list.push(field("answer", "text", "Answer"));
    } else if t == "global" {
        list.push(field("admin_title", "string", "Admin title"));
        list.push(field("add_to_cart", "string", "Add to cart"));
        list.push(field("your_cart", "string", "Your cart"));
        list.push(field("buy_now", "string", "Buy now"));
    } else if t == "logo" {
        list.push(field("company", "string", "Company"));
    } else if t == "page" {
        let s = field("slug", "uid", "Slug");
        s.required = true;
        s["default"] = "slug";
        list.push(s);
    } else if t == "plan" {
        list.push(field("name", "string", "Name"));
        list.push(field("price", "int", "Price"));
        list.push(field("sub_text", "string", "Sub text"));
        let f = field("featured", "bool", "Featured");
        f["default"] = false;
        list.push(f);
    } else if t == "product_page" {
        list.push(field("heading", "string", "Heading"));
        list.push(field("sub_heading", "string", "Sub heading"));
        list.push(field("featured_heading", "string", "Featured heading"));
        list.push(field("featured_sub_heading", "string", "Featured sub heading"));
        list.push(field("popular_heading", "string", "Popular heading"));
        list.push(field("popular_sub_heading", "string", "Popular sub heading"));
    } else if t == "product" {
        list.push(field("name", "string", "Name"));
        let s = field("slug", "uid", "Slug");
        s.target = "name";
        list.push(s);
        list.push(field("description", "string", "Description"));
        list.push(field("price", "int", "Price"));
        let f = field("featured", "bool", "Featured");
        f["default"] = false;
        list.push(f);
    } else if t == "redirection" {
        list.push(field("source", "string", "Source"));
        list.push(field("destination", "string", "Destination"));
    } else if t == "testimonial" {
        list.push(field("text", "string", "Text"));
    }
    list
}

fn field_map(t) {
    let m = #{};
    for f in fields(t) { m[f.name] = f; }
    m
}

fn field_names(t) { fields(t).map(|f| f.name) }

// Keys of `values` that aren't editable fields of the type, as an error message, or ().
fn unknown_field(t, values) {
    if values == () { return (); }
    let names = field_names(t);
    for k in values.keys() {
        if !names.contains(k) { return "Unknown field `" + k + "`"; }
    }
    ()
}

// ---------------------------------------------------------------- ids and slugs

// A Strapi-style document id: 24 lowercase characters, the first a letter.
fn new_document_id() {
    random_string(1, "abcdefghijklmnopqrstuvwxyz")
        + random_string(23, "abcdefghijklmnopqrstuvwxyz0123456789")
}

fn plain_letter(c) {
    let m = #{
        "à": "a", "â": "a", "ä": "a", "á": "a", "ã": "a", "å": "a",
        "ç": "c", "é": "e", "è": "e", "ê": "e", "ë": "e",
        "î": "i", "ï": "i", "í": "i", "ì": "i",
        "ô": "o", "ö": "o", "ó": "o", "ò": "o", "õ": "o",
        "û": "u", "ü": "u", "ú": "u", "ù": "u",
        "ÿ": "y", "ý": "y", "ñ": "n", "œ": "oe", "æ": "ae", "ß": "ss"
    };
    m[c]
}

fn is_slug_char(l) {
    (l >= "a" && l <= "z") || (l >= "0" && l <= "9")
}

// Lower case words joined with `-`: camelCase split, accents to plain letters, `&` → and.
fn slugify(text) {
    if text == () { return ""; }
    let out = "";
    let after_lower = false;
    for c in text.to_string().chars() {
        let s = c.to_string();
        let l = s.to_lower();
        let upper = l != s;
        if l.len() == 1 && is_slug_char(l) {
            if upper && after_lower { out += "-"; }
            out += l;
            after_lower = !upper;
        } else if plain_letter(l) != () {
            if upper && after_lower { out += "-"; }
            out += plain_letter(l);
            after_lower = !upper;
        } else if s == "&" {
            out += "-and-";
            after_lower = false;
        } else {
            out += "-";
            after_lower = false;
        }
    }
    while out.contains("--") { out.replace("--", "-"); }
    while out.starts_with("-") { out = out.sub_string(1); }
    while out.ends_with("-") { out = out.sub_string(0, out.len() - 1); }
    out
}

// Strapi's UID characters: A-Z a-z 0-9 - _ . ~
fn uid_well_formed(v) {
    for c in v.to_string().chars() {
        let s = c.to_string();
        let l = s.to_lower();
        if !(is_slug_char(l) || s == "-" || s == "_" || s == "." || s == "~") { return false; }
    }
    true
}

// The drafts (or only rows) of other documents in the locale that hold `value` in `field`.
// `t` is the type's table handle, passed in by the caller.
fn uid_taken(t, type_key, field_name, locale, value, document_id) {
    let q = t.where(field_name, value);
    if has_draft_and_publish(type_key) { q = q.where("published_at", "is", null()); }
    if is_localized(type_key) { q = q.where("locale", locale); } else { q = q.where("locale", "is", null()); }
    if document_id != () && document_id != "" { q = q.where("document_id", "ne", document_id); }
    q.count() > 0
}

// `base` when it is free in the locale; otherwise the next number after the one it ends with:
// `orbit` → `orbit-1`, `orbit-1` → `orbit-2` (a trailing `-<n>` counts on, it isn't stacked).
fn first_free_uid(t, type_key, field_name, locale, base, document_id) {
    if !uid_taken(t, type_key, field_name, locale, base, document_id) { return base; }
    let stem = base;
    let n = 0;
    let dash = base.index_of("-");
    let last = -1;
    while dash >= 0 { last = dash; dash = base.index_of("-", dash + 1); }
    if last > 0 && last < base.len() - 1 {
        let tail = base.sub_string(last + 1);
        let digits = true;
        for c in tail.chars() { if c < '0' || c > '9' { digits = false; } }
        if digits && tail.len() < 10 {
            stem = base.sub_string(0, last);
            n = parse_int(tail);
        }
    }
    let candidate = base;
    while uid_taken(t, type_key, field_name, locale, candidate, document_id) {
        n += 1;
        candidate = `${stem}-${n}`;
    }
    candidate
}

// ---------------------------------------------------------------- rich text (Blocks)

fn inline_problem(node) {
    if type_of(node) != "map" { return "has a child that isn't a node"; }
    let ty = node["type"];
    if ty == "text" {
        if type_of(node["text"]) != "string" { return "has a text node without text"; }
        return ();
    }
    if ty == "link" {
        if type_of(node["url"]) != "string" { return "has a link without an address"; }
        if type_of(node["children"]) != "array" { return "has a link without text"; }
        for c in node["children"] {
            let p = inline_problem(c);
            if p != () { return p; }
        }
        return ();
    }
    if ty == () { return "has a child without a type"; }
    "has a child of unknown type " + ty
}

fn block_problem(b) {
    if type_of(b) != "map" { return "isn't a block"; }
    let ty = b["type"];
    if ty == () { return "has no type"; }
    if !["paragraph", "heading", "list", "quote", "code", "image"].contains(ty) {
        return "has the unknown type " + ty;
    }
    if type_of(b["children"]) != "array" { return "has no children"; }
    if ty == "heading" {
        let lv = b["level"];
        if type_of(lv) != "i64" || lv < 1 || lv > 6 { return "is a heading without a level from 1 to 6"; }
    }
    if ty == "list" {
        if !["ordered", "unordered"].contains(b["format"]) { return "is a list that is neither ordered nor unordered"; }
        for item in b["children"] {
            if type_of(item) != "map" { return "has a list item that isn't a node"; }
            if item["type"] == "list" {
                let p = block_problem(item);
                if p != () { return p; }
            } else if item["type"] == "list-item" {
                if type_of(item["children"]) != "array" { return "has a list item without children"; }
                for c in item["children"] {
                    let p = inline_problem(c);
                    if p != () { return p; }
                }
            } else {
                return "has a list child that isn't a list item";
            }
        }
        return ();
    }
    if ty == "image" {
        if type_of(b["image"]) != "map" { return "is an image without its file"; }
        return ();
    }
    for c in b["children"] {
        let p = inline_problem(c);
        if p != () { return p; }
    }
    ()
}

// The first problem of a Blocks JSON text as a message tail, or () when it is valid.
fn blocks_problem(text) {
    if text == () || text == "" { return (); }
    let parsed = ();
    try {
        parsed = parse_json("{\"b\":" + text + "}").b;
    } catch {
        return "it isn't JSON";
    }
    if type_of(parsed) != "array" { return "it isn't a list of blocks"; }
    let i = 0;
    for b in parsed {
        i += 1;
        let p = block_problem(b);
        if p != () { return `block ${i} ${p}`; }
    }
    ()
}

// ---------------------------------------------------------------- the rules of a row

// The first broken field rule of `record` (the row as it will be stored) as a message, or ().
// (Helpers return messages and the hook throws them: a throw inside a module function reaches
// the caller as "hook failed", not in its own words.)
// Draft rows (D&P types) skip `required` and `min_length`; published rows and every row of a
// type without draft & publish check them too.
fn check(type_key, record) {
    let draft = has_draft_and_publish(type_key) && record.published_at == ();
    for f in fields(type_key) {
        let v = record[f.name];
        let empty = v == () || (type_of(v) == "string" && { let s = v; s.trim(); s == "" });
        if f.required && !draft && empty { return `${f.label} is required`; }
        if empty { continue; }
        if f.kind == "string" || f.kind == "text" || f.kind == "uid" {
            let s = v.to_string();
            if f.max_length != () && s.len() > f.max_length {
                return `${f.label} can have at most ${f.max_length} characters (this has ${s.len()})`;
            }
            if f.min_length != () && !draft && s.len() < f.min_length {
                return `${f.label} needs at least ${f.min_length} characters (this has ${s.len()})`;
            }
            if f.kind == "uid" && !uid_well_formed(s) {
                return `${f.label} can only contain letters, digits and - _ . ~`;
            }
        } else if f.kind == "int" {
            if type_of(v) != "i64" || v > 2147483647 || v < -2147483648 {
                return `${f.label} must be a whole number`;
            }
        } else if f.kind == "bool" {
            if type_of(v) != "bool" { return `${f.label} must be true or false`; }
        } else if f.kind == "blocks" {
            let p = blocks_problem(v.to_string());
            if p != () { return `${f.label} isn't valid rich text (${p})`; }
        }
    }
    ()
}

// True when a content field differs between the stored row and the record.
fn content_changed(type_key, record, stored) {
    if stored == () { return true; }
    for n in field_names(type_key) {
        if record[n] != stored[n] { return true; }
    }
    false
}

// The `normalise` hook of every content table. `now` and `session` come from the hook.
fn normalise(type_key, record, stored, op, session, now) {
    let user_id = if session != () { session.user_id } else { () };
    if !is_localized(type_key) { record.locale = (); }
    if op == "insert" {
        if record.document_id == () || record.document_id == "" { record.document_id = new_document_id(); }
        if record.created_at == () { record.created_at = now; }
        if user_id != () && record.created_by_id == () { record.created_by_id = user_id; }
        if record.updated_at == () { record.updated_at = now; }
        if user_id != () { record.updated_by_id = user_id; }
        if !has_draft_and_publish(type_key) && record.published_at == () { record.published_at = now; }
        return record;
    }
    if content_changed(type_key, record, stored) {
        // A write that moves updated_at itself (publishing copies the draft's) keeps its value.
        if record.updated_at == stored.updated_at { record.updated_at = now; }
        if user_id != () { record.updated_by_id = user_id; }
        if !has_draft_and_publish(type_key) { record.published_at = now; }
    }
    record
}

// The `validate` hook of every content table: the refusal message, or (). `t` is the table
// handle.
fn validate(type_key, t, record, stored, op, session) {
    if op != "insert" {
        if record.document_id != stored.document_id || record.locale != stored.locale {
            return "An entry's document and locale can't change";
        }
        if has_draft_and_publish(type_key) && stored.published_at != ()
            && record.published_at == stored.published_at {
            return "The published version can't be edited; edit the draft and publish it";
        }
        // Authors change only the entries they created (as delete_entries); the desktop's
        // session is a super_admin, Vantage's own writes have no session.
        if session != () && !may_change(session.role, session.user_id, [stored]) {
            return "You may only change your own entries";
        }
    }
    let p = check(type_key, record);
    if p != () { return p; }
    // Slugs are unique among the drafts of a locale (the published rows' rule is chunk 06's).
    let draft = !has_draft_and_publish(type_key) || record.published_at == ();
    if draft {
        for f in fields(type_key) {
            if f.kind != "uid" { continue; }
            let v = record[f.name];
            if v == () || v == "" { continue; }
            if uid_taken(t, type_key, f.name, record.locale, v, record.document_id) {
                let where_ = if is_localized(type_key) { " in " + locale_name(record.locale) } else { "" };
                return `${f.label} "${v}" is already used by another ${type_name(type_key)}${where_}`;
            }
        }
    }
    ()
}

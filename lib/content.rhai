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

// ---------------------------------------------------------------- locales (chunk 07)
// The configured locales are the `locale` table, the default is `locale_settings` row 1.
// Helpers can't call table(): `h` is a map of table handles holding at least `locale` (and
// `locale_settings` for the default); walk_tables() includes both.
// Spec: agents/chunks/07-translations/notes/locales.md

// The configured codes, the default first, then by when they were added.
fn locales(h) {
    let def = default_locale(h);
    let out = if def == () { [] } else { [def] };
    for r in h.locale.sort("created_at", "asc").list() {
        if r.code != def { out.push(r.code); }
    }
    out
}

fn default_locale(h) {
    let s = h.locale_settings.get(1);
    if s == () { () } else { s.default_locale }
}

fn is_locale(h, code) {
    if code == () || code == "" { return false; }
    h.locale.get(code) != ()
}

// The locale's display name ("French (fr)"), or the code when it isn't configured.
fn locale_name(h, code) {
    if code == () { return ""; }
    let r = h.locale.get(code);
    if r == () || r.name == () { code.to_string() } else { r.name }
}

fn unknown_locale(code) {
    let c = if code == () { "" } else { code.to_string() };
    "Unknown locale `" + c + "`"
}

// The rules of a new locale (its code and display name), or (). add_locale checks both; the
// table's hook checks the name (an insert's hooks don't see the code, the id column).
fn locale_problem(record) {
    let code = if record.code == () { "" } else { record.code.to_string() };
    if !locale_code_valid(code) {
        return "Locale code `" + code + "` isn't valid; use a code such as fr or pt-BR";
    }
    locale_name_problem(record.name)
}

fn locale_name_problem(value) {
    let name = if value == () { "" } else { value.to_string() };
    name.trim();
    if name == "" { return "Display name is required"; }
    if name.len() > 50 { return `Display name can have at most 50 characters (this has ${name.len()})`; }
    ()
}

// ^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?$, by hand (no regex in Rhai).
fn locale_code_valid(code) {
    let parts = code.split("-");
    if parts.len() < 1 || parts.len() > 3 { return false; }
    let lang = parts[0];
    if lang.len() < 2 || lang.len() > 3 || !all_chars(lang, "a", "z") { return false; }
    let i = 1;
    if i < parts.len() && parts[i].len() == 4 {
        let s = parts[i];
        if !all_chars(s.sub_string(0, 1), "A", "Z") || !all_chars(s.sub_string(1), "a", "z") { return false; }
        i += 1;
    }
    if i < parts.len() {
        let r = parts[i];
        let ok = (r.len() == 2 && all_chars(r, "A", "Z")) || (r.len() == 3 && all_chars(r, "0", "9"));
        if !ok { return false; }
        i += 1;
    }
    i == parts.len()
}

fn all_chars(s, lo, hi) {
    for c in s.chars() {
        let x = c.to_string();
        if x < lo || x > hi { return false; }
    }
    true
}

// The `before_delete` rule of a locale row: never the default; never while entries use it
// (delete_locale removes them first). `h`: locale and every localized() table.
fn locale_delete_refusal(h, code, settings) {
    if settings != () && settings.default_locale == code { return "The default locale can't be deleted"; }
    for t in localized() {
        if h[t].where("locale", code).count() > 0 {
            return `${locale_name(h, code)} still has entries; delete it with Delete locale`;
        }
    }
    ()
}

// ---------------------------------------------------------------- rights (chunk 09)
// What a person's roles allow: the UNION of their roles (a person may do something when any of
// their roles allows it), each role with its own limit. `session` holds the `roles` and
// `locales` lists (a hook's session map, or an action's session handle). The boundary is the
// editorial rule on datasource/contrapi.yaml (it can't import this file and repeats the same
// tests); these give the actions their early, named refusals. Keep both in step.
// Spec: agents/chunks/09-editorial-roles/notes/roles-and-rights.md ("The roles"),
// locale-rights.md.
fn roles_of(session) { let r = session.roles; if r == () { [] } else { r } }
fn locales_of(session) { let l = session.locales; if l == () { [] } else { l } }
fn has(session, role) { roles_of(session).contains(role) }
// Editors and reviewers are limited to their languages when they have any.
fn lang_ok(session, locale) {
    locale == () || locales_of(session).len() == 0 || locales_of(session).contains(locale)
}
// A translator writes and publishes only their languages, and nothing without any.
fn translator_lang(session, locale) {
    locale != () && has(session, "translator") && locales_of(session).contains(locale)
}
// May start a new entry (not a translation): Super Admin, Editor, Author.
fn may_create(session) { has(session, "super_admin") || has(session, "editor") || has(session, "author") }
// May write in this language at all (07's name). Authors in every language (their limit is
// ownership, which the rule checks); translators in theirs; editors within theirs.
fn may_write_locale(session, locale) {
    has(session, "super_admin") || has(session, "author")
      || (has(session, "editor") && lang_ok(session, locale)) || translator_lang(session, locale)
}
// May publish and unpublish in this language (07's name).
fn may_publish_locale(session, locale) {
    has(session, "super_admin")
      || ((has(session, "editor") || has(session, "reviewer")) && lang_ok(session, locale))
      || translator_lang(session, locale)
}
// May publish in some language: shows the To publish queue.
fn may_publish(session) {
    has(session, "super_admin") || has(session, "editor") || has(session, "reviewer")
      || (has(session, "translator") && locales_of(session).len() > 0)
}
fn may_delete(session) { has(session, "super_admin") || has(session, "editor") || has(session, "author") }
// May delete rows in this language without owning them (editors within their languages).
fn may_delete_any(session, locale) {
    has(session, "super_admin") || (has(session, "editor") && lang_ok(session, locale))
}
// May write any row of this language, whoever created it (all but the author's own-rows right).
fn may_write_any(session, locale) {
    has(session, "super_admin") || (has(session, "editor") && lang_ok(session, locale))
      || translator_lang(session, locale)
}
fn may_read_locale(session, locale) { true }  // Q5: everyone reads every language

// What deleting `rows` (the rows of one document a delete takes) needs from this person:
// #{ error, others }. Super Admin and an Editor (within their languages) delete any row. An
// author deletes their own rows; with `every_locale` (Delete in all languages, Q9) also the
// other people's versions, but only when they are the entry's author: they created its
// original version (document_owner). Those versions are `others`, which the caller confirms.
// Having made some other version (a translation) is not enough. Anyone else is refused.
// `rows` must be every row of the document when `every_locale`. `h` holds `locale` and
// `locale_settings`.
// Spec: agents/chunks/09-editorial-roles/notes/own-entries.md ("Delete in all languages")
fn delete_scope(h, session, rows, every_locale) {
    let me = session.user_id;
    let others = [];
    for r in rows {
        if may_delete_any(session, r.locale) { continue; }
        if has(session, "author") && me != () && r.created_by_id == me { continue; }
        others.push(r);
    }
    if others.len() == 0 { return #{ error: (), others: [] }; }
    if !has(session, "author") {
        let l = others[0].locale;
        return #{ error: if l == () { "You may not delete entries" } else { "You may not delete entries in " + locale_name(h, l) }, others: [] };
    }
    // No version of theirs at all (or one language only): their own rows only, as before.
    if !every_locale || !created_by(rows, me) { return #{ error: "You may only delete your own entries", others: [] }; }
    // A version of theirs (a translation), but not the original: not the entry's author.
    if document_owner(h, rows) != me { return #{ error: "Only the entry's author may delete it in all languages", others: [] }; }
    #{ error: (), others: others }
}

// Who created a document's original version (the entry's author, Q9): its row in the default
// locale when there is one, else its earliest-created row; a draft before its published copy.
// () when nobody did (the import). `rows`: every row of the document; `h` holds `locale_settings`.
fn document_owner(h, rows) {
    let def = default_locale(h);
    let pool = rows.filter(|r| r.locale == def);
    if pool.len() == 0 { pool = rows; }
    let best = ();
    for r in pool {
        if best == () || earlier(r, best) { best = r; }
    }
    if best == () { () } else { best.created_by_id }
}

// Is row `a` the original rather than `b`: created earlier, a draft before its published copy
// at the same time. A row without created_at sorts last.
fn earlier(a, b) {
    let ta = if a.created_at == () { "~" } else { a.created_at.to_string() };
    let tb = if b.created_at == () { "~" } else { b.created_at.to_string() };
    if ta != tb { return ta < tb; }
    a.published_at == () && b.published_at != ()
}

// The other people's versions among `rows`, once per language and creator:
// [#{ locale, locale_name, created_by_name }]. `names`: admin id → name; a row nobody created
// (the import) reads "Imported".
fn version_owners(h, rows, names) {
    let out = [];
    let seen = #{};
    for r in rows {
        let who = if r.created_by_id == () { "Imported" } else { let n = names[r.created_by_id]; if n == () { "someone else" } else { n } };
        let key = (if r.locale == () { "" } else { r.locale }) + "|" + who;
        if key in seen { continue; }
        seen[key] = true;
        out.push(#{ locale: r.locale, locale_name: if r.locale == () { "" } else { locale_name(h, r.locale) }, created_by_name: who });
    }
    out
}

// "French (fr) by Fran Translator, Spanish (es) by Ed Editor" (the confirmation's words).
fn owners_text(list) {
    let parts = list.map(|o| (if o.locale_name == "" { "the entry" } else { o.locale_name }) + " by " + o.created_by_name);
    parts.reduce(|s, x| if s == "" { x } else { s + ", " + x }, "")
}

// The per-record actions this person may use on an entry row of type `t` (what `$actions` says
// too since Vantage 1.21, FEEDBACK.md; the web still asks record_actions): the same tests as
// the action files' `when:` and the editorial rule. `save_entry` means "may edit".
// Spec: agents/chunks/09-editorial-roles/notes/hiding-actions-and-403.md
fn record_actions(session, t, row) {
    let out = [];
    let own = has(session, "author") && session.user_id != () && row.created_by_id == session.user_id;
    if may_write_any(session, row.locale) || own { out.push("save_entry"); }
    if has_draft_and_publish(t) {
        if may_publish_locale(session, row.locale) { out.push("publish_entries"); out.push("unpublish_entries"); }
        if may_write_any(session, row.locale) || own { out.push("discard_draft"); }
    }
    if is_localized(t) && (has(session, "super_admin") || has(session, "editor") || own
        || (has(session, "translator") && locales_of(session).len() > 0)) {
        out.push("create_translation");
    }
    if may_create(session) { out.push("clone_entry"); }
    if may_delete_any(session, row.locale) || own { out.push("delete_entries"); }
    out
}

// A row of a document `user_id` created (an author's own; the import's rows are nobody's).
fn created_by(rows, user_id) {
    if user_id == () { return false; }
    for r in rows { if r.created_by_id == user_id { return true; } }
    false
}

// How a type is named in messages: "article", "/blog".
fn type_name(t) {
    if t == "blog_page" { "/blog" } else if t == "product_page" { "/products" }
    else if t == "faq" { "FAQ" } else { t }
}

// The desktop admin's own session (application.yaml session.desktop sets `desktop: true`; a
// signed-in or assumed session never has it). It passes every access and state lock: the
// published-row lock, the `publishing` flag, the owner rule and the role checks (06 Q4). The
// data-integrity rules (one parent, field rules, slugs, JSON) still apply to it. Hooks see
// `session` as a map or (); action bodies ask `session.is_desktop()` instead.
fn is_desktop(session) { session != () && session.desktop == true }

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

// Chunk 08: a media field, one file id in a column (`<name>_id`), or (multiple) the rows of a
// component place (product.images → product_image). `accepts`: the kinds it takes ("image",
// "video", "audio", "file"; Strapi's allowedTypes). Publish, discard, restore, translation and
// clone copy the id like any field: the file is never copied.
// Spec: agents/chunks/08-media-library/notes/media-fields.md
fn media_field(name, label, kinds, multiple) {
    let f = field(name, "media", label);
    f.max_length = ();
    f.accepts = kinds;
    f.multiple = multiple;
    f
}

// Chunk 03 (trial): a to-one relation stored on this row, the target's document id in `name`
// (`plan.product_document_id`). Publish, discard, clone, restore and the translation fill copy
// it like any field; the target row a read picks (same locale, same version) is the relation's
// keys in the table YAML. The REST translator populates it by the same keys (lib/strapi.rhai
// relations_with).
// Spec: agents/chunks/03-relations/notes/generated-key-trial.md
fn relation_field(name, label, target) {
    let f = field(name, "relation", label);
    f.max_length = ();
    f.target = target;
    f.single = true;
    f
}

// Strapi's four kinds of a file by its type (utils/typeFromMime).
fn media_kind(mime) {
    if mime == () { return "file"; }
    let m = mime.to_string();
    if m.starts_with("image/") { "image" } else if m.starts_with("video/") { "video" }
    else if m.starts_with("audio/") { "audio" } else { "file" }
}

// "images only", "images, videos and files": the field's kinds in words.
fn accepts_text(kinds) {
    let words = kinds.map(|k| if k == "image" { "images" } else if k == "video" { "videos" } else if k == "audio" { "audio" } else { "files" });
    if words.len() == 1 { return words[0] + " only"; }
    let head = words.extract(0, words.len() - 1).reduce(|s, x| if s == "" { x } else { s + ", " + x }, "");
    head + " and " + words[words.len() - 1]
}

// A file chosen for a media field, refused as the message, or (). `files`: the file table.
fn media_value_problem(files, f, id) {
    if id == () { return (); }
    let file = files.get(id);
    if file == () { return "The chosen file no longer exists"; }
    if file.state != "ready" { return "The chosen file is still uploading"; }
    if !f.accepts.contains(media_kind(file.mime)) { return `${f.label} accepts ${accepts_text(f.accepts)}`; }
    ()
}

// The media fields of `list` whose value changed (every set one on an insert), checked against
// the file table: the first refusal, or ().
fn media_problem(files, list, record, stored) {
    for f in list {
        if f.kind != "media" { continue; }
        let v = record[f.name];
        if v == () { continue; }
        if stored != () && stored[f.name] == v { continue; }
        let p = media_value_problem(files, f, v);
        if p != () { return p; }
    }
    ()
}

// The editable scalar fields of a type, as a map by name. Relations, components and dynamic
// zones arrive with chunks 03, 04 and 05; media fields (chunk 08) are `media_field`s.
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
        list.push(media_field("image_id", "Image", ["image", "file", "video", "audio"], false));
    } else if t == "blog_page" {
        list.push(field("heading", "string", "Heading"));
        list.push(field("sub_heading", "string", "Sub heading"));
    } else if t == "category" {
        list.push(field("name", "string", "Name"));
        list.push(relation_field("product_document_id", "Product", "product"));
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
        let i = media_field("image_id", "Image", ["image"], false);
        i.required = true;
        list.push(i);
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
        list.push(relation_field("product_document_id", "Product", "product"));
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
        // A file id: a whole number (file_usage_flat and the Media Library read it as one).
        let id = b["image"]["id"];
        if type_of(id) != "i64" || id < 1 || id > 2147483647 { return "is an image whose file id isn't a number of the Media Library"; }
        return ();
    }
    for c in b["children"] {
        let p = inline_problem(c);
        if p != () { return p; }
    }
    ()
}

// The file ids of the image blocks of a Blocks JSON text (top level, as the editor writes them
// and file_usage_flat reads them); [] when it isn't a list.
fn block_image_ids(text) {
    if text == () || text == "" { return []; }
    let json = json_parse(text.to_string());
    if !json.ok || type_of(json.value) != "array" { return []; }
    let ids = [];
    for b in json.value {
        if type_of(b) == "map" && b["type"] == "image" && type_of(b["image"]) == "map" { ids.push(b["image"]["id"]); }
    }
    ids
}

// The blocks fields of `list` whose value changed (every set one on an insert): each image block
// names an existing, ready file. `files`: the file table. The first refusal, or ().
fn blocks_media_problem(files, list, record, stored) {
    for f in list {
        if f.kind != "blocks" { continue; }
        let v = record[f.name];
        if v == () { continue; }
        if stored != () && stored[f.name] == v { continue; }
        let i = 0;
        for id in block_image_ids(v) {
            i += 1;
            let file = files.get(id);
            if file == () { return `${f.label}: image ${i} names a file that doesn't exist`; }
            if file.state != "ready" { return `${f.label}: image ${i} is still uploading`; }
        }
    }
    ()
}

// The first problem of a Blocks JSON text as a message tail, or () when it is valid.
fn blocks_problem(text) {
    if text == () || text == "" { return (); }
    let json = json_parse(text);
    if !json.ok { return "it isn't JSON"; }
    let parsed = json.value;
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
    fields_problem(fields(type_key), record, draft)
}

// The first broken rule of `record` against a list of `field(...)` maps, or (). Shared by the
// content types (`check`) and the components (`component_check`).
fn fields_problem(list, record, draft) {
    for f in list {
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
        } else if f.kind == "enum" {
            if !f.values.contains(v.to_string()) {
                return `${f.label} must be one of ${f.values.reduce(|s, x| if s == "" { x } else { s + ", " + x }, "")}`;
            }
        } else if f.kind == "json" {
            if !json_parse(v.to_string()).ok { return `${f.label} isn't valid JSON`; }
        } else if f.kind == "media" {
            if type_of(v) != "i64" { return `${f.label} must be a file of the Media Library`; }
        }
    }
    ()
}

// `text` parsed as one JSON value, as `#{ ok, value }`: `parse_json`'s errors are caught.
fn json_parse(text) {
    let out = #{ ok: true, value: () };
    try { out.value = parse_json(text); } catch (e) { out.ok = false; }
    out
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

// The `validate` hook of every content table: the refusal message, or (). `h`: the type's
// table handle under its key, and `locale` (chunk 07: a localized row's locale must be
// configured, for every writer, the desktop too: it is data integrity).
fn validate(type_key, h, record, stored, op, session) {
    let t = h[type_key];
    let desktop = is_desktop(session);
    if is_localized(type_key) {
        if record.locale == () || record.locale == "" { return "Name the entry's locale"; }
        if !is_locale(h, record.locale) { return unknown_locale(record.locale); }
    }
    if op != "insert" {
        if record.document_id != stored.document_id || record.locale != stored.locale {
            return "An entry's document and locale can't change";
        }
        if has_draft_and_publish(type_key) {
            // A draft never becomes the published row, nor the reverse (integrity: every
            // document keeps its draft; publish writes the other row). Desktop included.
            if (stored.published_at == ()) != (record.published_at == ()) {
                return "Only publishing changes what is published";
            }
            // The published row is written only while publish_entries holds it open (the
            // `publishing` flag, which only that action may set: the tables' own rule).
            // The desktop admin may hotfix it (06 Q4).
            // Chunk 03: the delete actions' cleanup (unlink_target) opens the row with the same
            // flag; whether a target is gone is never decided here (a read the caller's rights
            // narrow would decide it; security review 2026-12-24).
            if stored.published_at != () && !desktop
                && record.publishing != true && stored.publishing != true {
                return "The published version can't be edited; edit the draft and publish it";
            }
        }
        // Who may change which entries is the editorial rule's (datasource/contrapi.yaml,
        // chunk 09); the hooks keep the data and state rules.
    }
    let p = check(type_key, record);
    if p != () { return p; }
    // Chunk 08: a chosen file exists, is ready and is of a kind the field accepts.
    if "file" in h {
        let m = media_problem(h.file, fields(type_key), record, if op == "insert" { () } else { stored });
        if m != () { return m; }
        let b = blocks_media_problem(h.file, fields(type_key), record, if op == "insert" { () } else { stored });
        if b != () { return b; }
    }
    let r = relation_problem(h, fields(type_key), record, if op == "insert" { () } else { stored });
    if r != () { return r; }
    uid_problem(h, type_key, record)
}

// Chunk 03 (trial): a to-one relation set or changed names a document of its target type that
// has a row in this row's locale (a localized target): the refusal, or (). `h` holds the target
// table under its key; a type whose hook doesn't pass it isn't checked.
fn relation_problem(h, list, record, stored) {
    for f in list {
        if f.kind != "relation" || !(f.target in h) { continue; }
        let v = record[f.name];
        if v == () || (stored != () && stored[f.name] == v) { continue; }
        let rows = h[f.target].where("document_id", v.to_string());
        if rows.count() == 0 { return `The chosen entry isn't ${type_article(f.target)}`; }
        if is_localized(f.target) && record.locale != () && rows.where("locale", record.locale).count() == 0 {
            return `The chosen ${target_word(f.target)} has no ${locale_name(h, record.locale)} version`;
        }
    }
    ()
}

// Chunk 03: is the change from `stored` to `record` only the clearing of to-one relation fields
// (of `list`)? Reads nothing: whether this is unlink_target's cleanup is said by the row being
// open (keep_cleanup_stamps), never by a read of the target (security review 2026-12-24).
fn clears_relations_only(list, record, stored) {
    if stored == () { return false; }
    let cleared = 0;
    for f in list {
        if record[f.name] == stored[f.name] { continue; }
        if f.kind != "relation" || f.single != true || record[f.name] != () { return false; }
        cleared += 1;
    }
    cleared > 0
}

// Does document `doc` of type `t` have a row in `locale` (any row when `t` has no locales)?
fn target_row_exists(h, t, doc, locale) {
    if doc == () { return false; }
    let rows = h[t].where("document_id", doc.to_string());
    if is_localized(t) && locale != () { rows = rows.where("locale", locale); }
    rows.count() > 0
}

// `before_patch` of the tables with to-one relations whose entry has draft & publish (plan,
// navbar, footer): unlink_target's cleanup keeps the row's stamps (updated_at, updated_by_id), so
// it doesn't read as an edit: both versions lose the same pointer and the status stays as it was
// (Strapi's cascade doesn't touch the source either). It is that cleanup only when the entry row
// is open (`open`: its `publishing` flag, which only the publishing and delete actions may set)
// and the patch only clears relations. Any other write keeps the usual stamps.
fn keep_cleanup_stamps(list, patch, stored, open) {
    if stored == () || open != true { return patch; }
    let rec = stored;
    for k in patch.keys() { rec[k] = patch[k]; }
    if clears_relations_only(list, rec, stored) {
        for k in ["updated_at", "updated_by_id"] {
            if k in patch { patch.remove(k); }
        }
    }
    patch
}

// Chunk 03: the columns that hold a row's place in the list on the other side of its to-one
// relations (plan and category in their product's list). Not fields: reordering a product's
// plans isn't a change of the plans. Publish and discard copy them with the fields.
fn position_columns(t) {
    if t == "plan" || t == "category" { ["product_position"] } else { [] }
}

// Chunk 03, `before_insert` / `before_patch` of plan and category: `changes` is the inserted
// record or the patch, `row` the whole row it lands on (the record, or the stored row). No
// product, no place; a product set without a place of its own goes last in that product's list
// (same locale, same version). A write that names the place keeps it (publish, discard, the
// web's reorder). `h` holds the type's table under its key.
fn product_position(h, t, changes, row) {
    if !("product_document_id" in changes) { return changes; }
    if changes.product_document_id == () { changes.product_position = (); return changes; }
    if "product_position" in changes && changes.product_position != () { return changes; }
    let q = h[t].where("product_document_id", changes.product_document_id);
    if row.locale != () { q = q.where("locale", row.locale); }
    if has_draft_and_publish(t) {
        q = if row.published_at == () { q.where("published_at", "is", null()) } else { q.where("published_at", "is_not", null()) };
    }
    let last = 0;
    for r in q.list() { if r.product_position != () && r.product_position > last { last = r.product_position; } }
    changes.product_position = last + 1;
    changes
}

// Chunk 03, fill in from another locale: the to-one relation fields of `rec` that still hold the
// source's value but whose target has no row in `locale`. The caller empties them and reports how
// many were left out (Strapi drops them too). A value that differs from the source's was chosen
// by hand and is left for relation_problem to refuse. Spec: consistency.md ("Translations").
fn missing_relation_fields(h, t, rec, source, locale) {
    let out = [];
    for f in fields(t) {
        if f.kind != "relation" || !(f.target in h) { continue; }
        let v = rec[f.name];
        if v == () || v != source[f.name] { continue; }
        let rows = h[f.target].where("document_id", v.to_string());
        if is_localized(f.target) { rows = rows.where("locale", locale); }
        if rows.count() == 0 { out.push(f.name); }
    }
    out
}

fn type_article(t) {
    if t == "faq" { return "an FAQ"; }
    let n = type_name(t).to_lower();
    if ["a", "e", "i", "o", "u"].contains(n.sub_string(0, 1)) { "an " + n } else { "a " + n }
}

// Slugs are unique among the drafts of a locale, and among its published rows (other
// documents). Rows of types without draft & publish count as drafts (their only row).
fn uid_problem(h, type_key, record) {
    let t = h[type_key];
    let draft = !has_draft_and_publish(type_key) || record.published_at == ();
    let where_ = if is_localized(type_key) { " in " + locale_name(h, record.locale) } else { "" };
    for f in fields(type_key) {
        if f.kind != "uid" { continue; }
        let v = record[f.name];
        if v == () || v == "" { continue; }
        if draft {
            if uid_taken(t, type_key, f.name, record.locale, v, record.document_id) {
                return `${f.label} "${v}" is already used by another ${type_name(type_key)}${where_}`;
            }
        } else if published_uid_taken(t, type_key, f.name, record.locale, v, record.document_id) {
            return `${f.label} "${v}" is already used by another published ${type_name(type_key)}${where_}`;
        }
    }
    ()
}

// The published rows of other documents in the locale that hold `value` in `field`.
fn published_uid_taken(t, type_key, field_name, locale, value, document_id) {
    let q = t.where(field_name, value).where("published_at", "is_not", null());
    if is_localized(type_key) { q = q.where("locale", locale); } else { q = q.where("locale", "is", null()); }
    if document_id != () && document_id != "" { q = q.where("document_id", "ne", document_id); }
    q.count() > 0
}

// ---------------------------------------------------------------- draft & publish (chunk 06)
// Spec: agents/chunks/06-draft-publish/notes/ (publish.md, unpublish-discard.md, bulk.md).

// The field that names an entry in lists and messages (Strapi's mainField).
fn title_field(t) {
    let m = #{ article: "title", blog_page: "heading", category: "name", faq: "question",
               global: "admin_title", logo: "company", page: "slug", plan: "name",
               product_page: "heading", product: "name", redirection: "source",
               testimonial: "text" };
    m[t]
}

fn entry_label(t, row) {
    let v = row[title_field(t)];
    if v == () || v.to_string() == "" { "Untitled" } else { v.to_string() }
}

// The first rule `draft` breaks as a published row (its fields, the published slug rule, every
// component and block of its trees), or (). `h`: table handles by key (walk_tables()). The
// hooks run the same functions on the write; this says it before anything is written.
fn publish_problem(h, t, draft) { publish_problem_with(h, t, draft, false) }

// publish_problem without re-parsing JSON and rich-text fields (`quick`): every writer's hook
// already checked them when the draft was saved, and the publish write checks them again; a
// release's readiness over many long articles stays within the script operation limit (chunk
// 14). Every other rule
// (required, lengths, slugs, components) is checked as publish_problem does.
fn ready_problem(h, t, draft) { publish_problem_with(h, t, draft, true) }

fn publish_problem_with(h, t, draft, quick) {
    let rec = draft;
    rec.published_at = "publishing";
    let list = if quick { fields(t).filter(|f| f.kind != "blocks" && f.kind != "json") } else { fields(t) };
    let p = fields_problem(list, rec, false);
    if p != () { return p; }
    for f in fields(t) {
        if f.kind != "uid" { continue; }
        let v = draft[f.name];
        if v == () || v == "" { continue; }
        if published_uid_taken(h[t], t, f.name, draft.locale, v, draft.document_id) {
            let where_ = if is_localized(t) { " in " + locale_name(h, draft.locale) } else { "" };
            return `${f.label} "${v}" is already used by another published ${type_name(t)}${where_}`;
        }
    }
    for c in component_tree(h, t, draft.id) {
        let p = if quick {
            fields_problem(component_fields(c.table).filter(|f| f.kind != "blocks" && f.kind != "json"), c.row, false)
        } else { component_check(c.table, c.row, false) };
        if p != () { return p; }
    }
    ()
}

// The draft row (published_at NULL) or the published row of a document in a locale, or ().
fn draft_row(table_handle, t, document_id, locale) {
    version_query(table_handle, t, document_id, locale).where("published_at", "is", null()).first()
}
fn published_row(table_handle, t, document_id, locale) {
    version_query(table_handle, t, document_id, locale).where("published_at", "is_not", null()).first()
}
fn version_query(table_handle, t, document_id, locale) {
    let q = table_handle.where("document_id", document_id);
    if is_localized(t) { q.where("locale", locale) } else { q.where("locale", "is", null()) }
}

// Deletes the rows of a collected component_tree, children first, each only if it is still
// there (Postgres cascades may have removed it). Returns how many it deleted.
fn delete_tree(h, tree) {
    let n = 0;
    let i = tree.len() - 1;
    while i >= 0 {
        let c = tree[i];
        if h[c.table].get(c.id) != () { h[c.table].delete(c.id); n += 1; }
        i -= 1;
    }
    n
}

// The writes of deleting entry rows of type `t` (`doomed`, read by the caller, who has checked
// who may delete them): each row's component tree (collected first, deleted after the rows,
// children first), the `translation` records of the deleted document × locale pairs (records
// translated from a deleted locale fall back to the default as their source), their review stage
// (entry_review), an expiry date on their newest history version, and their planned release
// actions. Shared by delete_entries and the content API's DELETE (chunk 10).
// `h`: t, component_types(), translation, entry_review, history_version, release_action, release.
// Returns how many component rows went.
fn delete_rows(h, t, doomed, now, days) {
    let gone = #{};
    for r in doomed {
        if r.locale != () { gone[t + ":" + r.document_id + ":" + r.locale] = r; }
    }
    // Collect each row's components while the entry rows still exist (breadth first).
    let tree = [];
    for r in doomed { tree += component_tree(h, t, r.id); }
    for r in doomed { h[t].delete(r.id); }
    // Children before parents; the component hooks allow it once the entry is gone.
    let i = tree.len() - 1;
    while i >= 0 {
        let c = tree[i];
        if h[c.table].get(c.id) != () { h[c.table].delete(c.id); }
        i -= 1;
    }
    for key in gone.keys() {
        if h.translation.get(key) != () { h.translation.delete(key); }
    }
    for r in gone.values() {
        for tr in h.translation.where("type", t).where("document_id", r.document_id).where("source_locale", r.locale).list() {
            h.translation.patch(tr.id, #{ source_locale: (), source_updated_at: () });
        }
    }
    // Chunk 12: the review stage and assignee of each deleted document × locale go with it.
    let reviews = #{};
    for r in doomed { reviews[review_key(t, r.document_id, r.locale)] = true; }
    for key in reviews.keys() {
        if h.entry_review.get(key) != () { h.entry_review.delete(key); }
    }
    // Chunk 13: the history stays until it expires: the newest version gets an expiry date now.
    expire_versions_of(h, t, doomed, now, days);
    // Chunk 14: each deleted document × locale leaves the planned releases it is in; releases
    // that already ran keep their record (entry_title names it).
    let planned = #{};
    for key in reviews.keys() {
        let p = key.split(":");
        let q = h.release_action.where("entry_type", t).where("document_id", p[1]);
        q = if p[2] == "" { q.where("locale", "is", null()) } else { q.where("locale", p[2]) };
        for a in q.list() {
            let rk = a.release_id.to_string();
            if !(rk in planned) {
                let rel = h.release.get(a.release_id);
                planned[rk] = rel != () && rel.state == "planned";
            }
            if planned[rk] { h.release_action.delete(a.id); }
        }
    }
    tree.len()
}

// The draft (same row, same id) set back to the published version: its fields and updated_at,
// and copies of the published trees with their stamps, so the status reads Published again.
// `user_id` is who discards (the draft's updated_by), or () on the desktop.
// Returns how many component rows it copied.
fn restore_draft(h, t, draft, published, user_id) {
    let rec = #{};
    for f in fields(t) { rec[f.name] = published[f.name]; }
    for c in position_columns(t) { rec[c] = published[c]; }
    rec.updated_at = published.updated_at;
    if user_id != () { rec.updated_by_id = user_id; }
    h[t].patch(draft.id, rec);
    delete_tree(h, component_tree(h, t, draft.id));
    copy_tree(h, t, published.id, draft.id, true)
}

// The writes of one publish (chunk 06; shared by publish_entries and release_publish, chunk 14):
// the draft and its component and block trees copied over the published row, which keeps its id
// (inserted on the first publish). The published row is held open with its `publishing` flag
// (set first, cleared last; the tables' `publishing` rule lets only the publishing actions set
// it). `user_id`: who publishes (the published row's updated_by), () on the desktop. `history`:
// write_snapshot's opts (chunk 13: a version, event published, of the draft); its `now` is the
// published_at, so every row of one run carries the same instant (lib helpers have no now()).
// The caller has checked the draft (publish_problem, the stage); `h` holds walk_tables() and,
// with `history`, `history_version`. Returns the number of component rows copied.
// Spec: agents/chunks/14-releases/notes/release-run.md ("Constraint found")
fn publish_draft(h, t, draft, user_id, history) {
    let rec = #{};
    for f in fields(t) { rec[f.name] = draft[f.name]; }
    for c in position_columns(t) { rec[c] = draft[c]; }
    rec.updated_at = draft.updated_at;
    rec.published_at = history.now;
    rec.publishing = true;
    if user_id != () { rec.updated_by_id = user_id; }
    let pub = published_row(h[t], t, draft.document_id, draft.locale);
    let pub_id = ();
    if pub == () {
        rec.document_id = draft.document_id;
        rec.locale = draft.locale;
        rec.created_at = draft.created_at;
        rec.created_by_id = draft.created_by_id;
        pub_id = h[t].insert(rec);
    } else {
        pub_id = pub.id;
        h[t].patch(pub_id, rec);
        // The old published trees go (the row is open, so the component hooks let it through).
        delete_tree(h, component_tree(h, t, pub_id));
    }
    let n = copy_tree(h, t, draft.id, pub_id, true);
    h[t].patch(pub_id, #{ publishing: false });
    write_snapshot(h, t, draft, "published", history);
    n
}

// The writes of one unpublish: the published row of a document × locale and its trees (rows
// first, then the trees children first; the component hooks allow it once the row is gone),
// then a version (event unpublished) of the draft as it is now (`history`: as publish_draft's,
// or () when the caller writes the versions itself). Returns the
// number of component rows deleted, or () when the entry isn't published.
fn unpublish_version(h, t, document_id, locale, history) {
    let pub = published_row(h[t], t, document_id, locale);
    if pub == () { return (); }
    let tree = component_tree(h, t, pub.id);
    h[t].delete(pub.id);
    delete_tree(h, tree);
    if history != () {
        let draft = draft_row(h[t], t, document_id, locale);
        if draft != () { write_snapshot(h, t, draft, "unpublished", history); }
    }
    tree.len()
}

// ---------------------------------------------------------------- components (chunk 04)
// One table per component type; a row holds one parent column per place it can live in.
// Spec: agents/chunks/04-components/notes/storage.md (catalogue, hooks), entries.md (trees).
// Helpers can't call table(): hooks and actions pass a map of table handles `h`
// (`walk_tables()` → table(k)).

// The component tables: chunk 04's seven, then chunk 05's `block` and the 24 tables that live
// only inside dynamic zones (the 12 block components and the 12 nested under them).
fn component_types() {
    ["seo", "navbar", "footer", "link", "button", "perk", "person", "block"]
        + block_components() + zone_nested_components() + ["product_image"] + link_types()
}
fn is_component(k) { component_types().contains(k) }

// Chunk 03: link components. A link table is a component type with one field, the target's
// document id; it hangs under its storing row by a parent column and a `position` like `perk`,
// so every tree helper (component_tree, copy_tree, delete_tree, snapshots, the status) carries
// it. On insert it is also stamped with its entry row's `is_list_row` (the version key the
// other side reads it by). The seven component links hang under component rows (a block's
// content row, a social media card). Spec: agents/chunks/03-relations/notes/storage.md,
// component-relations.md
fn link_types() {
    ["article_category", "social_media_card_logo", "brands_logo", "faq_block_faq", "pricing_plan",
     "related_articles_article", "related_products_product", "testimonials_testimonial"]
}
fn is_link(k) { link_types().contains(k) }

// The type a link points at and the column holding the target's document id.
fn link_target(k) {
    let m = #{ article_category: "category", social_media_card_logo: "logo", brands_logo: "logo",
               faq_block_faq: "faq", pricing_plan: "plan", related_articles_article: "article",
               related_products_product: "product", testimonials_testimonial: "testimonial" };
    let t = m[k];
    if t == () { () } else { #{ type: t, column: t + "_document_id" } }
}

// A link's own field: the target's document id, one entry of a to-many list.
fn link_field(k, label) {
    let lt = link_target(k);
    let f = relation_field(lt.column, label, lt.type);
    f.to_many = true;
    f.single = false;
    f
}

// A target type as a message names it ("category", "FAQ").
fn target_word(t) { if t == "faq" { "FAQ" } else { type_name(t).to_lower() } }

// A content row's version key as Postgres computes it (tests/schema.sql): true on a draft and on
// the only row of a type without draft & publish, false on a published row. Read from the row
// when it has been computed; a row inserted earlier in the same transaction of a scenario test
// (where nothing computes it until commit) gets the same rule.
fn list_row_of(t, row) {
    if row.is_list_row != () { return row.is_list_row; }
    !has_draft_and_publish(t) || row.published_at == ()
}

// The `before_insert` part of a link: its version key from its entry row, and (article_category)
// its place in the category's list, last of the same category, locale and version unless given.
fn link_before_insert(k, h, record) {
    let e = entry_of(h, k, record);
    record.is_list_row = if e == () { () } else { list_row_of(e.type, e.row) };
    if k == "article_category" && record.article_position == () && record.category_document_id != () {
        let q = h.article_category.where("category_document_id", record.category_document_id);
        q = if record.locale == () { q.where("locale", "is", null()) } else { q.where("locale", record.locale) };
        if record.is_list_row != () { q = q.where("is_list_row", record.is_list_row); }
        let last = 0;
        for r in q.list() { if r.article_position != () && r.article_position > last { last = r.article_position; } }
        record.article_position = last + 1;
    }
    record
}

// A patch that points a link at another target, as the refusal, or ().
fn link_moved(k, changes, stored) {
    let lt = link_target(k);
    if stored != () && lt.column in changes && changes[lt.column] != stored[lt.column] {
        return "A connection's entries can't change; remove it and add another";
    }
    // Its version key is its entry row's, stamped on insert like its locale.
    if stored != () && "is_list_row" in changes && changes.is_list_row != stored.is_list_row {
        return "A component can't move; remove it and add a new one";
    }
    ()
}

// The link rules after component_validate (storage.md, "Hooks"): the target is set, is an entry
// of the target type with a row in the link's locale, and isn't already under the same parent.
// `h` holds walk_tables(). The refusal, or ().
fn link_validate(k, h, record, stored, op) {
    let lt = link_target(k);
    if op != "insert" {
        let m = link_moved(k, record, stored);
        if m != () { return m; }
    }
    let v = record[lt.column];
    if v == () || v.to_string() == "" { return "Pick the related entry"; }
    let rows = h[lt.type].where("document_id", v.to_string());
    if rows.count() == 0 { return `The chosen entry isn't ${type_article(lt.type)}`; }
    if is_localized(lt.type) && record.locale != () && rows.where("locale", record.locale).count() == 0 {
        return `The chosen ${target_word(lt.type)} has no ${locale_name(h, record.locale)} version`;
    }
    if op == "insert" {
        let set = set_places(k, record);
        if set.len() == 1 {
            let p = set[0];
            let same = h[k].where(p.column, as_parent_id(p.parent, record[p.column])).where(lt.column, v.to_string());
            if record.id != () { same = same.where("id", "ne", record.id); }
            if same.count() > 0 { return `This ${target_word(lt.type)} is already connected`; }
        }
    }
    ()
}

// Does the link's target still have a row in the link's locale (any row when the target type
// isn't localized)? Used to leave such links out of copies and restores (copy_tree_with,
// restore_snapshot), where the link hook judges every row written anyway.
fn link_target_exists(h, k, row) {
    let lt = link_target(k);
    let v = row[lt.column];
    if v == () { return false; }
    let rows = h[lt.type].where("document_id", v.to_string());
    if is_localized(lt.type) && row.locale != () { rows = rows.where("locale", row.locale); }
    rows.count() > 0
}

// The `before_delete` refusal of a link: the component rules. A link on a published entry goes
// only while its entry is open (publishing, or unlink_target after a delete); whether its target
// is gone isn't asked: that read is narrowed by the caller's rights (security review 2026-12-24).
fn link_delete_refusal(k, h, id, row, session) {
    component_delete_refusal(k, h, id, row, session)
}

// Every place that stores a pointer at a document of type `t`: #{ table, column, link } for the
// link tables whose target is `t` (link: true) and the to-one relation columns of content types
// and components (plan.product_document_id, navbar.logo_document_id; link: false).
fn pointers_to(t) {
    let out = [];
    for k in link_types() {
        let lt = link_target(k);
        if lt.type == t { out.push(#{ table: k, column: lt.column, link: true }); }
    }
    for s in types() {
        for f in fields(s) {
            if f.kind == "relation" && f.single == true && f.target == t { out.push(#{ table: s, column: f.name, link: false }); }
        }
    }
    for k in component_types() {
        if is_link(k) { continue; }
        for f in component_fields(k) {
            if f.kind == "relation" && f.single == true && f.target == t { out.push(#{ table: k, column: f.name, link: false }); }
        }
    }
    out
}

// Consistency.md Addition 2: after the rows of document `document_id` of type `t` in `locale` are
// deleted (in the same atomic run), the pointers at it go: link rows with that target are deleted
// and to-one columns pointing at it are cleared (with their position column), on every version.
// Only that locale's (a link and a to-one have their source's locale, the same as the target's);
// any locale when `t` has no locales, or `locale` is () (all locales deleted). Nothing happens
// while the document still has a row there.
// The entry rows of draft & publish types that hold these pointers (a plan; the article, page,
// global or product whose tree holds the link or logo) are opened first with their `publishing`
// flag and closed last, as publish_draft opens the published row: the published-row lock lets the
// writes through, and a cleared to-one keeps its stamps (keep_cleanup_stamps). Only the publishing
// and delete actions may set the flag (the tables' `publishing` invariant), so no other write gets
// past the lock; nothing here depends on what the caller can read (security review 2026-12-24).
// `h` holds walk_tables(). Returns how many rows it changed.
fn unlink_target(h, t, document_id, locale) {
    if document_id == () { return 0; }
    let doc = document_id.to_string();
    let where_locale = is_localized(t) && locale != ();
    let left = h[t].where("document_id", doc);
    if where_locale { left = left.where("locale", locale); }
    if left.count() > 0 { return 0; }
    // What changes, and the entries holding it.
    let work = [];
    let entries = #{};
    for p in pointers_to(t) {
        let q = h[p.table].where(p.column, doc);
        if where_locale { q = q.where("locale", locale); }
        for r in q.list() {
            work.push(#{ p: p, id: r.id });
            let e = if is_type(p.table) { #{ type: p.table, row: r } } else { entry_of(h, p.table, r) };
            if e != () && has_draft_and_publish(e.type) && e.row.publishing != true {
                entries[e.type + "|" + e.row.id] = #{ type: e.type, id: as_parent_id(e.type, e.row.id) };
            }
        }
    }
    for e in entries.values() { h[e.type].patch(e.id, #{ publishing: true }); }
    let n = 0;
    for w in work {
        let p = w.p;
        if p.link {
            if h[p.table].get(w.id) != () { h[p.table].delete(w.id); n += 1; }
        } else {
            let patch = #{};
            patch[p.column] = ();
            if is_type(p.table) { for c in position_columns(p.table) { patch[c] = (); } }
            h[p.table].patch(w.id, patch);
            n += 1;
        }
    }
    for e in entries.values() { h[e.type].patch(e.id, #{ publishing: false }); }
    n
}

// unlink_target for each document × locale of `rows` (entry rows of type `t` just deleted, as
// read before): the total.
fn unlink_rows(h, t, rows) {
    let done = #{};
    let n = 0;
    for r in rows {
        let key = r.document_id + "|" + (if r.locale == () { "" } else { r.locale });
        if key in done { continue; }
        done[key] = true;
        n += unlink_target(h, t, r.document_id, r.locale);
    }
    n
}

// Consistency.md Addition 1, the publish warning: how many of the relation targets of `draft` (an
// entry row of type `t`) are of draft & publish types and have no published row in the target's
// locale (plan.product; the links of its tree to plans, articles, products, testimonials; a
// component's to-one). Each target document counts once per entry. `h` holds walk_tables().
fn draft_relation_count(h, t, draft) {
    let targets = [];
    for f in fields(t) {
        if f.kind == "relation" && f.single == true && has_draft_and_publish(f.target) && draft[f.name] != () {
            targets.push(#{ type: f.target, doc: draft[f.name].to_string() });
        }
    }
    for c in component_tree(h, t, draft.id) {
        if is_link(c.table) {
            let lt = link_target(c.table);
            if has_draft_and_publish(lt.type) && c.row[lt.column] != () {
                targets.push(#{ type: lt.type, doc: c.row[lt.column].to_string() });
            }
        } else {
            for f in component_fields(c.table) {
                if f.kind == "relation" && f.single == true && has_draft_and_publish(f.target) && c.row[f.name] != () {
                    targets.push(#{ type: f.target, doc: c.row[f.name].to_string() });
                }
            }
        }
    }
    let seen = #{};
    let n = 0;
    for x in targets {
        let key = x.type + "|" + x.doc;
        if key in seen { continue; }
        seen[key] = true;
        let loc = if is_localized(x.type) { draft.locale } else { () };
        if published_row(h[x.type], x.type, x.doc, loc) == () { n += 1; }
    }
    n
}

// Every table a walk from a component row to its entry may read.
// Chunk 07: also `locale` and `locale_settings`, which the locale helpers read.
// Chunk 08: also `file`, which the media fields' checks read.
fn walk_tables() { types() + component_types() + ["locale", "locale_settings", "file"] }

// ---------------------------------------------------------------- dynamic zones (chunk 05)
// Spec: agents/chunks/05-dynamic-zones/notes/storage.md. A zone is the `block` rows of its
// owner (one owner column per zone type), ordered by `position` across component types; each
// block's content is one row of its component's table, whose `block_id` is the block.

// The 12 block components (LaunchPad's dynamic-zone category).
fn block_components() {
    ["hero_block", "cta_block", "features_block", "faq_block", "brands_block", "pricing_block",
     "launches_block", "how_it_works_block", "testimonials_block", "related_articles_block",
     "related_products_block", "form_section_block"]
}
fn is_block_component(k) { block_components().contains(k) }

// The components nested under blocks only.
fn zone_nested_components() {
    ["globe_card", "ray_card", "graph_card", "social_media_card", "step", "launch", "form",
     "section", "social_icon_link", "form_input", "graph_top_item", "ray_items"]
}

// The allowed components of a type's zone, in Strapi's order (the picker keeps it); [] when the
// type has no zone.
fn zone_components(t) {
    if t == "page" {
        ["hero_block", "features_block", "testimonials_block", "how_it_works_block", "brands_block",
         "pricing_block", "launches_block", "cta_block", "form_section_block", "faq_block"]
    } else if t == "blog_page" || t == "product_page" {
        ["testimonials_block", "related_products_block", "related_articles_block", "pricing_block",
         "launches_block", "how_it_works_block", "hero_block", "form_section_block", "features_block",
         "faq_block", "cta_block", "brands_block"]
    } else if t == "article" {
        ["related_articles_block", "cta_block"]
    } else if t == "product" {
        ["related_products_block", "cta_block"]
    } else { [] }
}
fn has_zone(t) { zone_components(t).len() > 0 }

// Lucide icon of a block component (the picker's cards and the block headers).
fn component_icon(k) {
    let m = #{ hero_block: "LayoutTemplate", cta_block: "MousePointerClick", features_block: "List",
               faq_block: "CircleHelp", brands_block: "List", pricing_block: "ShoppingCart",
               launches_block: "Rocket", how_it_works_block: "CircleHelp", testimonials_block: "Smile",
               related_articles_block: "List", related_products_block: "Layers",
               form_section_block: "BookOpen" };
    m[k]
}

fn component_label(k) {
    let m = #{ seo: "SEO", navbar: "Navbar", footer: "Footer", link: "Link", button: "Button",
               perk: "Perk", person: "Person", block: "Block",
               hero_block: "Hero", cta_block: "CTA", features_block: "Features", faq_block: "FAQ",
               brands_block: "Brands", pricing_block: "Pricing", launches_block: "Launches",
               how_it_works_block: "How it works", testimonials_block: "Testimonials",
               related_articles_block: "Related articles", related_products_block: "Related products",
               form_section_block: "Form next to section",
               globe_card: "Globe card", ray_card: "Ray card", graph_card: "Graph card",
               social_media_card: "Social media card", step: "Step", launch: "Launch", form: "Form",
               section: "Section", social_icon_link: "Social icon link", form_input: "Input",
               graph_top_item: "Top item", ray_items: "Ray items", product_image: "Image",
               article_category: "Category", social_media_card_logo: "Logo", brands_logo: "Logo",
               faq_block_faq: "FAQ", pricing_plan: "Plan", related_articles_article: "Article",
               related_products_product: "Product", testimonials_testimonial: "Testimonial" };
    let l = m[k];
    if l == () { k } else { l }
}

// The API entity a component table is served as (api/admin.yaml).
fn component_entity(k) {
    let m = #{ seo: "seos", navbar: "navbars", footer: "footers", link: "links", button: "buttons",
               perk: "perks", person: "people", block: "blocks",
               globe_card: "globe_cards", ray_card: "ray_cards", graph_card: "graph_cards",
               social_media_card: "social_media_cards", step: "steps", launch: "launches",
               form: "forms", section: "sections", social_icon_link: "social_icon_links",
               form_input: "form_inputs", graph_top_item: "graph_top_items", ray_items: "ray_items",
               product_image: "product_images", article_category: "article_categories",
               social_media_card_logo: "social_media_card_logos", brands_logo: "brands_logos",
               faq_block_faq: "faq_block_faqs", pricing_plan: "pricing_plans",
               related_articles_article: "related_articles_articles",
               related_products_product: "related_products_products",
               testimonials_testimonial: "testimonials_testimonials" };
    let e = m[k];
    if e == () && is_block_component(k) { k + "s" } else { e }
}

fn enum_field(name, label, values) {
    let f = field(name, "enum", label);
    f.max_length = ();
    f.values = values;
    f
}

fn link_targets() { ["_blank", "_self", "_parent", "_top"] }

// A component's own fields, in its edit layout's order.
fn component_fields(k) {
    let list = [];
    if k == "seo" {
        let t = field("meta_title", "string", "Meta title");
        t.required = true;
        t.max_length = 60;
        list.push(t);
        let d = field("meta_description", "string", "Meta description");
        d.required = true;
        d.min_length = 50;
        list.push(d);
        list.push(field("keywords", "text", "Keywords"));
        list.push(field("meta_robots", "string", "Meta robots"));
        list.push(field("structured_data", "json", "Structured data"));
        list.push(field("meta_viewport", "string", "Meta viewport"));
        list.push(field("canonical_url", "string", "Canonical URL"));
        list.push(media_field("meta_image_id", "Meta image", ["image", "file", "video"], false));
    } else if k == "navbar" {
        // Chunk 03: navbar.logo, a to-one to a logo document (component-relations.md).
        list.push(relation_field("logo_document_id", "Logo", "logo"));
    } else if k == "footer" {
        list.push(relation_field("logo_document_id", "Logo", "logo"));
        list.push(field("description", "string", "Description"));
        list.push(field("copyright", "string", "Copyright"));
        list.push(field("designed_developed_by", "string", "Designed and developed by"));
        list.push(field("built_with", "string", "Built with"));
    } else if k == "link" {
        list.push(field("text", "string", "Text"));
        list.push(field("url", "string", "URL"));
        list.push(enum_field("target", "Target", link_targets()));
    } else if k == "button" {
        list.push(field("text", "string", "Text"));
        list.push(field("url", "string", "URL"));
        list.push(enum_field("target", "Target", link_targets()));
        let v = enum_field("variant", "Variant", ["simple", "outline", "primary", "muted"]);
        v["default"] = "primary";
        list.push(v);
    } else if k == "perk" {
        list.push(field("text", "string", "Text"));
    } else if k == "person" {
        list.push(field("firstname", "string", "First name"));
        list.push(field("lastname", "string", "Last name"));
        list.push(field("job", "string", "Job"));
        list.push(media_field("image_id", "Image", ["image"], false));
    } else if is_block_component(k) || k == "section" {
        list.push(field("heading", "string", "Heading"));
        list.push(field("sub_heading", "string", "Sub heading"));
    } else if ["globe_card", "ray_card", "graph_card", "social_media_card"].contains(k) {
        list.push(field("title", "string", "Title"));
        list.push(field("description", "string", "Description"));
        if k == "graph_card" { list.push(field("highlighted_text", "string", "Highlighted text")); }
        list.push(enum_field("span", "Span", ["one", "two", "three"]));
    } else if k == "step" {
        list.push(field("title", "string", "Title"));
        list.push(field("description", "string", "Description"));
    } else if k == "launch" {
        list.push(field("mission_number", "string", "Mission number"));
        list.push(field("title", "string", "Title"));
        list.push(field("description", "string", "Description"));
    } else if k == "form_input" {
        let t = enum_field("type", "Type", ["text", "email", "password", "submit", "textarea", "button",
            "checkbox", "color", "date", "datetime-local", "file", "hidden", "image", "month", "number",
            "radio", "range", "reset", "search", "tel", "time", "url", "week"]);
        t["default"] = "text";
        list.push(t);
        list.push(field("name", "string", "Name"));
        list.push(field("placeholder", "string", "Placeholder"));
    } else if k == "social_icon_link" {
        list.push(media_field("image_id", "Image", ["image", "file", "video", "audio"], false));
    } else if k == "product_image" {
        // One file of product.images (a multiple media field: images, files, videos).
        let f = media_field("file_id", "Image", ["image", "file", "video"], false);
        f.required = true;
        list.push(f);
    } else if k == "graph_top_item" {
        list.push(field("number", "string", "Number"));
        list.push(field("text", "string", "Text"));
    } else if k == "ray_items" {
        list.push(field("item_1", "string", "Item 1"));
        list.push(field("item_2", "string", "Item 2"));
        list.push(field("item_3", "string", "Item 3"));
    } else if k == "article_category" {
        // Chunk 03: a link to a category (its document id), and its place in the category's list
        // of articles (not a change of the article: component_normalise leaves updated_at).
        list.push(relation_field("category_document_id", "Category", "category"));
        list.push(field("article_position", "int", "Order in category"));
    } else if is_link(k) {
        // Chunk 03: a component link, one target document per row (component-relations.md).
        list.push(link_field(k, component_label(k)));
    }
    list
}

// The field a collapsed item shows as its header (Strapi's mainField), or ().
fn main_field(k) {
    if is_block_component(k) { return "heading"; }
    let m = #{ seo: "meta_title", footer: "description", link: "text", button: "text",
               perk: "text", person: "firstname", globe_card: "title", ray_card: "title",
               graph_card: "title", social_media_card: "title", step: "title",
               launch: "mission_number", form_input: "name", graph_top_item: "number",
               ray_items: "item_1", section: "heading",
               article_category: "category_document_id" };
    if is_link(k) { return link_target(k).column; }
    m[k]
}

// The columns copy_components copies: the fields, and a block's component.
fn copy_columns(k) {
    let cols = component_fields(k).map(|f| f.name);
    if k == "block" { cols.push("component"); }
    cols
}

// Blocks whose edit layout shows their nested components before their own fields.
fn children_first(k) { ["hero_block", "form_section_block"].contains(k) }

fn place(table, column, parent, field_name, label, single) {
    #{ table: table, column: column, parent: parent, field: field_name, label: label, single: single }
}

// Every place a component can live in, grouped by parent in its edit layout's order.
// A zone is a place of `block` rows (one place per type with a zone).
fn zone_place(t) { place("block", t + "_id", t, "dynamic_zone", "Dynamic zone", false) }

fn all_places() {
    let list = [
        zone_place("article"),
        place("seo", "article_id", "article", "seo", "SEO", true),
        // Chunk 03: article.categories, a link component per category (storage.md).
        place("article_category", "article_id", "article", "categories", "Categories", false),
        zone_place("blog_page"),
        place("seo", "blog_page_id", "blog_page", "seo", "SEO", true),
        place("navbar", "global_id", "global", "navbar", "Navbar", true),
        place("footer", "global_id", "global", "footer", "Footer", true),
        place("seo", "global_id", "global", "seo", "SEO", true),
        zone_place("page"),
        place("seo", "page_id", "page", "seo", "SEO", true),
        place("button", "plan_id", "plan", "cta", "CTA", true),
        place("perk", "plan_perks_id", "plan", "perks", "Perks", false),
        place("perk", "plan_additional_perks_id", "plan", "additional_perks", "Additional perks", false),
        zone_place("product_page"),
        place("seo", "product_page_id", "product_page", "seo", "SEO", true),
        place("perk", "product_id", "product", "perks", "Perks", false),
        // Chunk 08: product.images, one row per file in order (media-fields.md).
        place("product_image", "product_id", "product", "images", "Images", false),
        zone_place("product"),
        place("person", "testimonial_id", "testimonial", "user", "User", true),
        place("link", "navbar_left_navbar_items_id", "navbar", "left_navbar_items", "Left navbar items", false),
        place("link", "navbar_right_navbar_items_id", "navbar", "right_navbar_items", "Right navbar items", false),
        place("link", "footer_internal_links_id", "footer", "internal_links", "Internal links", false),
        place("link", "footer_policy_links_id", "footer", "policy_links", "Policy links", false),
        place("link", "footer_social_media_links_id", "footer", "social_media_links", "Social media links", false)
    ];
    // Each block's content: one row of its component's table.
    for k in block_components() {
        list.push(place(k, "block_id", "block", k, component_label(k), true));
    }
    // Inside blocks (chunk 05), in each parent's edit-layout order.
    list += [
        place("button", "hero_block_id", "hero_block", "ctas", "CTAs", false),
        place("button", "cta_block_id", "cta_block", "ctas", "CTAs", false),
        place("globe_card", "features_block_id", "features_block", "globe_card", "Globe card", true),
        place("ray_card", "features_block_id", "features_block", "ray_card", "Ray card", true),
        place("graph_card", "features_block_id", "features_block", "graph_card", "Graph card", true),
        place("social_media_card", "features_block_id", "features_block", "social_media_card", "Social media card", true),
        place("step", "how_it_works_block_id", "how_it_works_block", "steps", "Steps", false),
        place("launch", "launches_block_id", "launches_block", "launches", "Launches", false),
        place("form", "form_section_block_id", "form_section_block", "form", "Form", true),
        place("section", "form_section_block_id", "form_section_block", "section", "Section", true),
        place("social_icon_link", "form_section_block_id", "form_section_block", "social_media_icon_links", "Social media icon links", false),
        place("form_input", "form_id", "form", "inputs", "Inputs", false),
        place("person", "section_id", "section", "users", "Users", false),
        place("link", "social_icon_link_id", "social_icon_link", "link", "Link", false),
        place("graph_top_item", "graph_card_id", "graph_card", "top_items", "Top items", false),
        place("ray_items", "ray_card_before_ray_items_id", "ray_card", "before_ray_items", "Before ray items", true),
        place("ray_items", "ray_card_after_ray_items_id", "ray_card", "after_ray_items", "After ray items", true),
        // Chunk 03: the relation fields inside components, link components under the component
        // row (component-relations.md). The form places them after heading / sub heading
        // (social media card: before span, form_fields).
        place("social_media_card_logo", "social_media_card_id", "social_media_card", "logos", "Logos", false),
        place("brands_logo", "brands_block_id", "brands_block", "logos", "Logos", false),
        place("faq_block_faq", "faq_block_id", "faq_block", "faqs", "FAQs", false),
        place("pricing_plan", "pricing_block_id", "pricing_block", "plans", "Plans", false),
        place("related_articles_article", "related_articles_block_id", "related_articles_block", "articles", "Articles", false),
        place("related_products_product", "related_products_block_id", "related_products_block", "products", "Products", false),
        place("testimonials_testimonial", "testimonials_block_id", "testimonials_block", "testimonials", "Testimonials", false)
    ];
    list
}

// The places of a component table.
fn places(k) { all_places().filter(|p| p.table == k) }

// The component fields of a content type or a component, in layout order.
fn child_places(parent) { all_places().filter(|p| p.parent == parent) }

// The child places a row can have rows in: all of child_places(k), except for a block, which
// has rows only in its own component's table (one read instead of twelve).
fn child_places_of(k, row) {
    if k == "block" {
        let c = if row == () { () } else { row.component };
        return child_places("block").filter(|p| p.table == c);
    }
    child_places(k)
}

// The places a row fills (exactly one when it is valid).
fn set_places(k, record) { places(k).filter(|p| record[p.column] != ()) }

// The API entity a content type is served as (api/admin.yaml).
fn type_entity(t) {
    let m = #{ article: "articles", blog_page: "blog_page", category: "categories", faq: "faqs",
               global: "global", logo: "logos", page: "pages", plan: "plans",
               product_page: "product_page", product: "products", redirection: "redirections",
               testimonial: "testimonials" };
    m[t]
}

// Chunk 03: a relation field as the web form gets it (relation-field.md, "What describe_fields
// sends"). `name` is the layout cell's name (`product`); `column` is what a write of the entry
// sets for a to-one (`product_document_id`); an inverse field writes `target_column` and
// `position_column` on the other entries' rows (`entity`), never on this entry.
fn relation_rule(name, label, t, target, column, to_many, inverse, position_column) {
    let r = field(name, "relation", label);
    r.max_length = ();
    r.target = target;
    r.target_entity = type_entity(target);
    r.target_title = title_field(target);
    r.target_dp = has_draft_and_publish(target);
    // Chunk 03: a target without locales (logo) is picked and read without the entry's locale.
    r.target_localized = is_localized(target);
    r.to_many = to_many;
    r.single = !to_many;
    r.inverse = inverse;
    r.entity = if inverse { type_entity(target) } else { type_entity(t) };
    r.column = if inverse { () } else { column };
    r.target_column = column;
    r.position_column = position_column;
    r
}

// The fields of `list` with each to-one relation renamed after its layout cell (the column less
// `_document_id`), then the inverse relations of `t` (a product's plans and categories). Only the
// form sees these; `fields(t)` stays as the hooks and actions copy it.
fn form_relations(t, list) {
    let out = [];
    for f in list {
        if f.kind != "relation" { out.push(f); continue; }
        let name = if f.name.ends_with("_document_id") { f.name.sub_string(0, f.name.len() - 12) } else { f.name };
        let r = relation_rule(name, f.label, t, f.target, f.name, false, false, ());
        r.required = f.required;
        out.push(r);
    }
    if t == "product" {
        out.push(relation_rule("plans", "Plans", t, "plan", "product_document_id", true, true, "product_position"));
        out.push(relation_rule("categories", "Categories", t, "category", "product_document_id", true, true, "product_position"));
    }
    // A category's articles: the article drafts' link rows (article_category) that name it, in
    // the category's order (`article_position`). Written as link rows under each article's
    // draft (`link_column` = the article draft's id), judged on the article (Q1).
    if t == "category" {
        let r = relation_rule("articles", "Articles", t, "article", "category_document_id", true, true, "article_position");
        r.entity = component_entity("article_category");
        r.component = "article_category";
        r.link = true;
        r.link_column = "article_id";
        r.title_column = "article.title";
        r.document_column = "article.document_id";
        out.push(r);
    }
    out
}

// The editable fields a form shows: the scalar fields, then one entry per component field
// (for describe_fields; `fields(t)` itself stays the scalar fields the hooks and actions copy).
// Chunk 05: a zone gives one field of kind `dynamic_zone` with its allowed components; a block
// component whose layout starts with its nested components (children_first) lists them first.
fn form_fields(t) {
    let list = if is_component(t) { component_relations(t, component_fields(t)) } else { form_relations(t, fields(t)) };
    let nested = [];
    for p in child_places(t) {
        if p.table == "block" {
            let z = field(p.field, "dynamic_zone", p.label);
            z.max_length = ();
            z.entity = component_entity("block");
            z.column = p.column;
            let comps = [];
            for k in zone_components(t) {
                comps.push(#{ key: k, label: component_label(k), icon: component_icon(k),
                              category: "Dynamic zone", entity: component_entity(k),
                              main_field: main_field(k) });
            }
            z.components = comps;
            nested.push(z);
            continue;
        }
        // Chunk 03: a link place is a to-many relation stored here: its rows are the entry's
        // link components (the form's ComponentDraft list `listKey(root, field)`), each naming
        // a target document; `position` is the order in this entry's list.
        if is_link(p.table) {
            let lt = link_target(p.table);
            let r = relation_rule(p.field, p.label, t, lt.type, lt.column, true, false, "position");
            r.entity = component_entity(p.table);
            r.column = p.column;
            r.component = p.table;
            r.link = true;
            r.title_column = lt.type + "." + title_field(lt.type);
            r.document_column = lt.column;
            nested.push(r);
            continue;
        }
        // Chunk 08: a multiple media field is a place of file rows; the form shows it as one
        // media field (the files in order), not as a repeatable component.
        if p.table == "product_image" {
            let m = media_field(p.field, p.label, ["image", "file", "video"], true);
            m.component = p.table;
            m.entity = component_entity(p.table);
            m.column = p.column;
            nested.push(m);
            continue;
        }
        let f = field(p.field, "component", p.label);
        f.max_length = ();
        f.component = p.table;
        f.single = p.single;
        f.entity = component_entity(p.table);
        f.column = p.column;
        f.main_field = main_field(p.table);
        nested.push(f);
    }
    // Chunk 03: a social media card's logos sit between its description and its span (LaunchPad's
    // attribute order, component-relations.md "Placement").
    if t == "social_media_card" {
        let links = nested.filter(|r| r.link == true);
        let out = [];
        for f in list {
            if f.name == "span" { out += links; }
            out.push(f);
        }
        return out + nested.filter(|r| r.link != true);
    }
    if children_first(t) { nested + list } else { list + nested }
}

// Chunk 03: a component's to-one relation fields (navbar.logo, footer.logo) as the web form gets
// them: the relation rule, keeping the column as its name (the component draft writes it).
fn component_relations(k, list) {
    if is_link(k) { return list; }
    let out = [];
    for f in list {
        if f.kind != "relation" || f.single != true { out.push(f); continue; }
        let r = relation_rule(f.name, f.label, k, f.target, f.name, false, false, ());
        r.entity = component_entity(k);
        r.required = f.required;
        out.push(r);
    }
    out
}

// The first broken field rule of a component row, or (). `draft`: the entry is the draft of a
// draft & publish type, so required and min length wait for publishing.
fn component_check(k, record, draft) { fields_problem(component_fields(k), record, draft) }

// The `normalise` hook of every component table: enum defaults on insert, `updated_at` on
// insert and when a field or the position changes.
fn component_normalise(k, record, stored, op, now) {
    if op == "insert" {
        for f in component_fields(k) {
            if f["default"] != () && record[f.name] == () { record[f.name] = f["default"]; }
        }
        if record.updated_at == () { record.updated_at = now; }
        return record;
    }
    let changed = record.position != stored.position;
    for f in component_fields(k) {
        // Chunk 03: a link's place in its target's list (reordering a category's articles)
        // isn't a change of the entry that stores the link.
        if f.name == "article_position" { continue; }
        if record[f.name] != stored[f.name] { changed = true; }
    }
    if changed && record.updated_at == stored.updated_at { record.updated_at = now; }
    record
}

// The `before_insert` hook: a row without a position goes last in its list. `t` is the
// component's table handle.
fn with_position(k, t, record) {
    if record.position != () { return record; }
    let set = set_places(k, record);
    if set.len() != 1 { return record; }
    let col = set[0].column;
    let last = t.where(col, record[col]).sort("position", "desc").first();
    record.position = if last == () || last.position == () { 1 } else { last.position + 1 };
    record
}

// A write that changes a parent column, as the refusal message, or ().
fn component_moved(k, changes, stored) {
    if stored == () { return (); }
    for p in places(k) {
        if p.column in changes && changes[p.column] != stored[p.column] {
            return "A component can't move; remove it and add a new one";
        }
    }
    // The entry a row belongs to is fixed at insert, like its parent (chunk 06 status.md).
    for col in ["entry_type", "entry_id"] {
        if col in changes && stored[col] != () && changes[col] != stored[col] {
            return "A component can't move; remove it and add a new one";
        }
    }
    // So are its entry's creator and locale (chunk 09: the editorial rule guards it by them).
    for col in ["created_by_id", "locale"] {
        if col in changes && changes[col] != stored[col] {
            return "A component can't move; remove it and add a new one";
        }
    }
    if k == "block" && "component" in changes && changes.component != stored.component {
        return "A block's component can't change; remove it and add another";
    }
    ()
}

// The parent ids are typed as their columns: content ids are integers (a text id read from a
// row would compare integer = text in Postgres).
fn as_parent_id(parent, id) {
    if is_type(parent) && type_of(id) == "string" { parse_int(id) } else { id }
}

// The `before_insert` hook of every component table: the position, and the entry the row
// belongs to (`entry_type`, `entry_id`: the status reads whole trees through them), with that
// entry row's creator and locale (chunk 09: the editorial rule guards the row by them; whatever
// the writer sent is replaced).
fn component_before_insert(k, h, record) {
    record = with_position(k, h[k], record);
    let root = entry_root(h, k, record);
    record.entry_type = root.entry_type;
    record.entry_id = root.entry_id;
    record.created_by_id = root.created_by_id;
    record.locale = root.locale;
    if is_link(k) { record = link_before_insert(k, h, record); }
    record
}

// #{ entry_type, entry_id, created_by_id, locale } of the entry a component row belongs to (all
// () when a parent is missing; validate refuses that row).
fn entry_root(h, k, record) {
    let e = entry_of(h, k, record);
    if e == () { #{ entry_type: (), entry_id: (), created_by_id: (), locale: () } }
    else { #{ entry_type: e.type, entry_id: as_parent_id(e.type, e.row.id),
              created_by_id: e.row.created_by_id, locale: e.row.locale } }
}

// From a component row up to the entry it belongs to: #{ type, row }, or () when a parent is
// missing (or the row fills no single place).
fn entry_of(h, k, record) {
    let kind = k;
    let row = record;
    loop {
        let set = set_places(kind, row);
        if set.len() != 1 { return (); }
        let p = set[0];
        let parent = h[p.parent].get(as_parent_id(p.parent, row[p.column]));
        if parent == () { return (); }
        if is_type(p.parent) { return #{ type: p.parent, row: parent }; }
        kind = p.parent;
        row = parent;
    }
}

// Is the entry a component row belongs to held open by its `publishing` flag (publishing, or
// unlink_target after a delete)? Only those actions may set it. False when the entry isn't found.
fn entry_open(h, k, row) {
    if row == () { return false; }
    let e = entry_of(h, k, row);
    e != () && e.row.publishing == true
}

// Rule 4 of storage.md: the published row is read-only, except while publish_entries holds its
// `publishing` flag; the desktop admin passes the lock (06 Q4). Who may change the entry's
// components is the editorial rule's, by the stamps (chunk 09).
fn entry_refusal(entry, session) {
    let desktop = is_desktop(session);
    if has_draft_and_publish(entry.type) && entry.row.published_at != ()
        && entry.row.publishing != true && !desktop {
        return "The published version can't be edited; edit the draft and publish it";
    }
    ()
}

// The `validate` hook of every component table: the refusal message, or ().
fn component_validate(k, h, record, stored, op, session) {
    if op == "update" {
        let moved = component_moved(k, record, stored);
        if moved != () { return moved; }
    }
    let set = set_places(k, record);
    if set.len() != 1 {
        return `A ${component_label(k)} must belong to exactly one entry or component`;
    }
    let p = set[0];
    // A block names its component, one of its zone's (chunk 05).
    if k == "block" {
        let c = record.component;
        if c == () || c == "" { return "Pick one component"; }
        if !zone_components(p.parent).contains(c) {
            return `${component_label(c)} isn't one of this dynamic zone's components`;
        }
    }
    // A block's content row is of the block's own component.
    if p.parent == "block" {
        let b = h.block.get(record[p.column]);
        if b != () && b.component != k {
            return `This block holds a ${component_label(b.component)}, not a ${component_label(k)}`;
        }
    }
    if op == "insert" && p.single {
        let taken = h[k].where(p.column, as_parent_id(p.parent, record[p.column]));
        if record.id != () { taken = taken.where("id", "ne", record.id); }
        if taken.count() > 0 { return `${p.label} is already there; edit it instead`; }
    }
    let entry = entry_of(h, k, record);
    if entry == () { return "The entry this belongs to no longer exists"; }
    // Chunk 03: unlink_target's cleanup (navbar.logo cleared after the logo was deleted) passes
    // because it opens the entry with its `publishing` flag, like publishing.
    let refusal = entry_refusal(entry, session);
    if refusal != () { return refusal; }
    let draft = has_draft_and_publish(entry.type) && entry.row.published_at == ();
    let c = component_check(k, record, draft);
    if c != () { return c; }
    // Chunk 08: chosen files exist, are ready and of an accepted kind; a file once per list.
    if "file" in h {
        let m = media_problem(h.file, component_fields(k), record, if op == "insert" { () } else { stored });
        if m != () { return m; }
    }
    // Chunk 03: a to-one relation of a component (navbar.logo, footer.logo) names a document of
    // its target type, as a content type's (relation_problem). Links check theirs in link_validate.
    if !is_link(k) {
        let r = relation_problem(h, component_fields(k), record, if op == "insert" { () } else { stored });
        if r != () { return r; }
    }
    if k == "product_image" && record.file_id != () {
        let same = h.product_image.where(p.column, as_parent_id(p.parent, record[p.column])).where("file_id", record.file_id);
        if record.id != () { same = same.where("id", "ne", record.id); }
        if same.count() > 0 { return "This file is already in the list"; }
    }
    ()
}

// The `before_delete` hook: children go first; a row whose entry is gone may always go
// (cleanup after the entry was deleted); otherwise the entry's rules.
fn component_delete_refusal(k, h, id, row, session) {
    for cp in child_places_of(k, row) {
        if h[cp.table].where(cp.column, id).count() > 0 {
            return `Remove its ${cp.label.to_lower()} first`;
        }
    }
    let entry = entry_of(h, k, row);
    if entry == () { return (); }
    entry_refusal(entry, session)
}

// Every component row under an entry (or a component), breadth first: parents before their
// children. Each item: #{ table, id, column, parent, root, row }.
fn component_tree(h, parent_type, parent_id) {
    let out = [];
    let queue = [#{ table: parent_type, id: as_parent_id(parent_type, parent_id), row: () }];
    let i = 0;
    // The place catalogue grouped once per walk (child_places_of rebuilds it on every call, which
    // a release's or a big entry's walk can't afford: the script operation limit).
    let idx = #{ places: places_by_parent() };
    while i < queue.len() {
        let node = queue[i];
        i += 1;
        // A block reads only its own component's table (child_places_of).
        for cp in indexed_child_places(idx, node.table, node.row) {
            for r in h[cp.table].where(cp.column, node.id).sort("position").list() {
                out.push(#{ table: cp.table, id: r.id, column: cp.column, parent: node.id,
                            root: i == 1, row: r });
                queue.push(#{ table: cp.table, id: r.id, row: r });
            }
        }
    }
    out
}

// Copies the component tree under `from_id` onto `to_id` (same parent columns, same positions,
// fields only; a block's component too), parents before children. Returns how many rows it
// inserted. Used by clone_entry.
fn copy_components(h, parent_type, from_id, to_id) { copy_tree(h, parent_type, from_id, to_id, false) }

// copy_components; with `keep_stamps` each copy also carries its source's updated_at (publish
// and discard: the two trees then compare equal for the status).
fn copy_tree(h, parent_type, from_id, to_id, keep_stamps) {
    copy_tree_with(h, parent_type, from_id, to_id, keep_stamps, #{}).rows
}

// copy_tree with options, returning #{ rows, dropped_links }. Chunk 03:
// - without `keep_stamps` (duplicate, the translation fill) a link's place in its target's list
//   (`article_position`) isn't copied: the copy goes last there (link_before_insert);
// - `drop_missing_targets: true` (the translation fill, consistency.md Addition 4): a link whose
//   target has no row in the destination row's locale is left out and counted in
//   `dropped_links` (the link hook would refuse it).
fn copy_tree_with(h, parent_type, from_id, to_id, keep_stamps, opts) {
    let ids = #{};
    let n = 0;
    let dropped = 0;
    let dest_locale = ();
    if opts.drop_missing_targets == true {
        let dest = h[parent_type].get(as_parent_id(parent_type, to_id));
        if dest != () { dest_locale = dest.locale; }
    }
    for c in component_tree(h, parent_type, from_id) {
        let parent = if c.root { to_id } else { ids[c.parent.to_string()] };
        if parent == () { continue; }   // under a row left out
        if is_link(c.table) && opts.drop_missing_targets == true {
            let probe = c.row;
            probe.locale = dest_locale;
            if !link_target_exists(h, c.table, probe) { dropped += 1; continue; }
        }
        let rec = #{};
        for col in copy_columns(c.table) { rec[col] = c.row[col]; }
        if !keep_stamps && c.table == "article_category" { rec.remove("article_position"); }
        // A component's to-one (navbar.logo) whose target has no row there is left empty, counted
        // with the links (a logo has no locale: only a deleted one is left out).
        if !is_link(c.table) && opts.drop_missing_targets == true {
            for f in component_fields(c.table) {
                if f.kind != "relation" || rec[f.name] == () { continue; }
                let rows = h[f.target].where("document_id", rec[f.name].to_string());
                if is_localized(f.target) { rows = rows.where("locale", dest_locale); }
                if rows.count() == 0 { rec[f.name] = (); dropped += 1; }
            }
        }
        rec.position = c.row.position;
        if keep_stamps && c.row.updated_at != () { rec.updated_at = c.row.updated_at; }
        rec[c.column] = parent;
        let nid = h[c.table].insert(rec);
        ids[c.id.to_string()] = nid;
        n += 1;
    }
    #{ rows: n, dropped_links: dropped }
}

// ---------------------------------------------------------------- translations (chunk 07)
// One `translation` record per (type, document, target locale); "outdated" compares the
// source's tree stamp and row count with the ones stored when it was last marked translated;
// the snapshot (the source's values by path) says what changed. `h` also holds `translation`.
// Spec: agents/chunks/07-translations/notes/ (worklist-and-outdated.md, side-by-side.md).

fn translation_id(t, document_id, locale) { t + ":" + document_id + ":" + locale }

// The draft of a document in a locale (or the only row on types without draft & publish), or ().
fn version_row(h, t, document_id, locale) {
    let q = version_query(h[t], t, document_id, locale);
    if has_draft_and_publish(t) { q = q.where("published_at", "is", null()); }
    q.first()
}

// A stored timestamp as a datetime (rows read them back as text), or ().
fn as_time(v) {
    if v == () || v == "" { return (); }
    if type_of(v) == "string" { date(v) } else { v }
}

// #{ latest, rows }: the latest change anywhere in a row's tree (the row and every component
// and block under it) and how many component and block rows it has.
fn tree_stamp(h, t, row) {
    let best = as_time(row.updated_at);
    let tree = component_tree(h, t, row.id);
    for c in tree {
        let u = as_time(c.row.updated_at);
        if u != () && (best == () || u > best) { best = u; }
    }
    #{ latest: best, rows: tree.len() }
}
fn tree_latest(h, t, row) { tree_stamp(h, t, row).latest }
fn tree_rows(h, t, row) { tree_stamp(h, t, row).rows }

// The API entity (api/admin.yaml) a content or component table is served as.
fn entity_of_table(k) {
    let m = #{ article: "articles", blog_page: "blog_page", category: "categories", faq: "faqs",
               global: "global", logo: "logos", page: "pages", plan: "plans",
               product_page: "product_page", product: "products", redirection: "redirections",
               testimonial: "testimonials" };
    let e = m[k];
    if e == () { component_entity(k) } else { e }
}

fn join_path(a, b) { if a == "" { b } else { a + "." + b } }
fn join_label(a, b) { if a == "" { b } else { a + " › " + b } }

// Every translatable value of an entry row, in form order: its fields, then its component and
// block trees. Each item: #{ path, label, kind, table, id, field, value }. Paths:
// `title`, `seo.meta_title`, `perks[2].text` (0-based by position among its siblings),
// `dynamic_zone[0]:hero_block.ctas[1].text`.
fn translation_items(h, t, row) { translation_walk(h, t, row).items }

// translation_items and the row's tree stamp (tree_stamp) from one walk of the tree:
// #{ items, stamp: #{ latest, rows } }. Every component and block row is read once.
fn translation_walk(h, t, row) {
    let out = [];
    for f in fields(t) {
        // Chunk 03: a relation isn't text to translate (consistency.md, "Translations").
        if f.kind == "relation" { continue; }
        out.push(#{ path: f.name, label: f.label, kind: f.kind, values: f.values, table: t,
                    id: as_parent_id(t, row.id), field: f.name, value: row[f.name] });
    }
    let w = tree_items(h, t, row.id, row, "", "");
    let latest = as_time(row.updated_at);
    if w.latest != () && (latest == () || w.latest > latest) { latest = w.latest; }
    #{ items: out + w.items, stamp: #{ latest: latest, rows: w.rows } }
}

// The items under one row, with how many rows the subtree has and its latest stamp.
fn tree_items(h, kind, id, row, path, label) {
    let out = [];
    let rows = 0;
    let latest = ();
    for cp in child_places_of(kind, row) {
        // Chunk 03: a link isn't text to translate, and a link change doesn't make a translation
        // outdated (consistency.md, "Translations"); the status and history still count links.
        if is_link(cp.table) { continue; }
        let i = 0;
        for r in h[cp.table].where(cp.column, as_parent_id(cp.parent, id)).sort("position").list() {
            let p = path;
            let l = label;
            if kind == "block" {
                // a block's content row: its fields sit under the block's own path
            } else if cp.table == "block" {
                p = join_path(path, cp.field + "[" + i + "]:" + r.component);
                l = join_label(label, cp.label + " " + (i + 1) + " (" + component_label(r.component) + ")");
            } else if cp.single {
                p = join_path(path, cp.field);
                l = join_label(label, cp.label);
            } else {
                p = join_path(path, cp.field + "[" + i + "]");
                l = join_label(label, cp.label + " " + (i + 1));
            }
            let own = [];
            for f in component_fields(cp.table) {
                if f.kind == "relation" { continue; }  // chunk 03: nothing to translate
                own.push(#{ path: p + "." + f.name, label: l + " › " + f.label, kind: f.kind, values: f.values,
                            table: cp.table, id: r.id, field: f.name, value: r[f.name] });
            }
            let kids = tree_items(h, cp.table, r.id, r, p, l);
            if children_first(cp.table) { out += kids.items; out += own; } else { out += own; out += kids.items; }
            rows += 1 + kids.rows;
            let u = as_time(r.updated_at);
            if u != () && (latest == () || u > latest) { latest = u; }
            if kids.latest != () && (latest == () || kids.latest > latest) { latest = kids.latest; }
            i += 1;
        }
    }
    #{ items: out, rows: rows, latest: latest }
}

// The values of translation_items as a map path → value.
fn translation_values(h, t, row) { values_of(translation_items(h, t, row)) }
fn values_of(items) {
    let m = #{};
    for it in items { m[it.path] = it.value; }
    m
}

// The snapshot of a source row as stored in `translation.snapshot` (JSON text).
fn translation_snapshot(h, t, row) { translation_values(h, t, row).to_json() }

// Where a translation stands: #{ state, tr, target, source, source_locale, stamp, source_items }.
// state: missing (no target version), not_translated (never marked), no_source (the source
// locale has no version), outdated (the source's tree is newer, or has another row count, than
// when marked), up_to_date. `from_locale` () = the record's source, else the default locale.
// The same rule as table/translation_todo.yaml; keep both in step.
fn translation_status(h, t, document_id, locale, from_locale) {
    let tr = h.translation.get(translation_id(t, document_id, locale));
    let src_locale = from_locale;
    if src_locale == () || src_locale == "" {
        src_locale = if tr != () && tr.source_locale != () { tr.source_locale } else { default_locale(h) };
    }
    let target = version_row(h, t, document_id, locale);
    let source = version_row(h, t, document_id, src_locale);
    // One walk of the source's tree: its stamp now, and its items for the diff and the snapshot.
    let walk = if source == () { () } else { translation_walk(h, t, source) };
    let stamp = if walk == () { () } else { walk.stamp };
    let state = if target == () { "missing" }
        else if tr == () || tr.source_updated_at == () { "not_translated" }
        else if source == () { "no_source" }
        else if stamp.latest > as_time(tr.source_updated_at) || stamp.rows != tr.source_rows { "outdated" }
        else { "up_to_date" };
    #{ state: state, tr: tr, target: target, source: source, source_locale: src_locale, stamp: stamp,
       source_items: if walk == () { () } else { walk.items } }
}

// translation_status plus the refusals mark_translated and translation_diff share: the status
// map with `error` set to the message, or () when the target and its source both exist.
fn translation_check(h, t, document_id, locale, from_locale) {
    if !is_locale(h, locale) { return #{ error: unknown_locale(locale) }; }
    let from = if from_locale == "" { () } else { from_locale };
    if from != () && !is_locale(h, from) { return #{ error: unknown_locale(from) }; }
    let s = translation_status(h, t, document_id, locale, from);
    s.error = ();
    if s.source_locale == locale {
        s.error = locale_name(h, locale) + " is the source; pick a translation";
    } else if s.target == () {
        s.error = "This entry has no " + locale_name(h, locale) + " version yet";
    } else if s.source == () {
        s.error = "This entry has no " + locale_name(h, s.source_locale) + " version to translate from";
    }
    s
}

fn translation_state(h, t, document_id, locale) { translation_status(h, t, document_id, locale, ()).state }
fn translation_outdated(h, t, document_id, locale) { translation_state(h, t, document_id, locale) == "outdated" }

// The (document, locale) pairs an action over `ids` works on, documents first, then locales
// in the order given: #{ pairs, locales } or #{ error }. Exactly one of `locale` / `locales`
// on a localized type; each code configured; duplicates ignored. `verb` names the action in
// "Name the locale to publish". Types without locales get one pair per document, locale ().
// Spec: agents/chunks/07-translations/notes/multi-locale-publish.md
fn locale_pairs(h, t, ids, locale, locales_arg, verb) {
    let codes = [];
    if is_localized(t) {
        let one = locale != () && locale != "";
        let many = locales_arg != ();
        if one && many { return #{ error: "Give either locale or locales" }; }
        if one { codes.push(locale); }
        if many {
            for c in locales_arg { if !codes.contains(c) { codes.push(c); } }
        }
        if codes.len() == 0 { return #{ error: `Name the locale to ${verb}` }; }
        for c in codes {
            if !is_locale(h, c) { return #{ error: unknown_locale(c) }; }
        }
    } else {
        codes.push(());
    }
    let pairs = [];
    for d in ids {
        for c in codes { pairs.push(#{ document_id: d, locale: c }); }
    }
    #{ pairs: pairs, locales: codes }
}

// ---------------------------------------------------------------- review workflows (chunk 12)
// An entry's stage and assignee per document × locale (entry_review; no row = the workflow's
// first stage), who may move entries into and out of a stage (review_stage_role), and the stage
// required to publish. `h` holds the review tables (review_tables()) plus whatever else the
// caller passes. The lists read the same rule from the view entry_review_state
// (tests/schema.sql): keep both in step.
// Spec: agents/chunks/12-review-workflows/notes/

fn review_tables() { ["review_workflow", "review_workflow_type", "review_stage", "review_stage_role", "entry_review", "admin_name"] }

// How a type is named where people read it: the menu's names (Articles, /blog, FAQ, Global).
fn type_label(t) {
    let m = #{ article: "Articles", blog_page: "/blog", category: "Categories", faq: "FAQ", global: "Global",
               logo: "Logos", page: "Pages", plan: "Plans", product_page: "/products", product: "Products",
               redirection: "Redirection", testimonial: "Testimonials" };
    let l = m[t];
    if l == () { t.to_string() } else { l }
}

// "A, B, C" (messages).
fn join_names(list) { list.reduce(|s, x| if s == "" { x } else { s + ", " + x }, "") }

// Two ids are the same whatever their type (an int column, a text id from a client).
fn same_id(a, b) { a != () && b != () && a.to_string() == b.to_string() }

// entry_review's id: `<type>:<document_id>:<locale or "">` (entry_queue's key).
fn review_key(t, document_id, locale) {
    t + ":" + document_id + ":" + (if locale == () { "" } else { locale.to_string() })
}

// The review state of one document × locale: #{ workflow, stages, stage, required_stage,
// ready_to_publish, assignee_id, row }. `workflow` is () for a type without a workflow (then
// ready_to_publish is true). `stage`: the row's stage when it is one of the workflow's stages,
// else (no row, NULL, a stage of a workflow the type has left) the first stage.
fn review_state(h, t, document_id, locale) {
    let none = #{ workflow: (), stages: [], stage: (), required_stage: (), ready_to_publish: true, assignee_id: (), row: () };
    let wt = h.review_workflow_type.get(t);
    if wt == () { return none; }
    let wf = h.review_workflow.get(wt.workflow_id);
    if wf == () { return none; }
    let stages = h.review_stage.where("workflow_id", wf.id).sort("position", "asc").list();
    let row = h.entry_review.get(review_key(t, document_id, locale));
    let stage = ();
    if row != () && row.stage_id != () {
        for s in stages { if same_id(s.id, row.stage_id) { stage = s; } }
    }
    if stage == () && stages.len() > 0 { stage = stages[0]; }
    let required = ();
    if wf.required_stage_id != () {
        for s in stages { if same_id(s.id, wf.required_stage_id) { required = s; } }
    }
    // Who may move entries into / out of each stage: one read for the whole workflow.
    let roles = #{};
    let ids = stages.map(|s| s.id);
    if ids.len() > 0 {
        for r in h.review_stage_role.where("stage_id", "in", ids).list() {
            let k = r.stage_id.to_string() + ":" + r.direction;
            if roles[k] == () { roles[k] = []; }
            roles[k].push(r.role);
        }
    }
    #{
        workflow: wf, stages: stages, stage: stage, required_stage: required,
        ready_to_publish: required == () || (stage != () && same_id(stage.id, required.id)),
        assignee_id: if row == () { () } else { row.assignee_id },
        row: row, roles: roles
    }
}

// The roles that may move entries into ("to") or out of ("from") a stage of `state`'s workflow.
fn stage_roles(state, stage_id, direction) {
    let l = state.roles[stage_id.to_string() + ":" + direction];
    if l == () { [] } else { l }
}
fn any_role(session, roles) {
    for r in roles { if has(session, r) { return true; } }
    false
}
// Super Admin always; else any of the person's roles is listed (rights add up). `state`:
// review_state's answer for the entry.
fn may_enter_stage(state, session, stage_id) {
    has(session, "super_admin") || any_role(session, stage_roles(state, stage_id, "to"))
}
fn may_leave_stage(state, session, stage_id) {
    has(session, "super_admin") || any_role(session, stage_roles(state, stage_id, "from"))
}
// Whose entry this is: an author's right covers only the drafts they created.
fn own_entry(session, draft) {
    has(session, "author") && draft != () && same_id(draft.created_by_id, session.user_id)
}
// The roles of `session` that apply to this entry, each with its own check (Q5, as for
// publishing): Super Admin always; author only on their own entry, in any language; editor and
// reviewer within their languages when they have any; translator only in theirs. One role's
// right never stands in for another's: an author who is also a French reviewer has only
// "reviewer" on French entries of others and nothing on English ones. `draft`: the live draft
// row; none means no role applies (fail closed).
fn review_roles(session, draft, locale) {
    if draft == () { return []; }
    let out = [];
    if has(session, "super_admin") { out.push("super_admin"); }
    if own_entry(session, draft) { out.push("author"); }
    if has(session, "editor") && lang_ok(session, locale) { out.push("editor"); }
    if has(session, "reviewer") && lang_ok(session, locale) { out.push("reviewer"); }
    if translator_lang(session, locale) { out.push("translator"); }
    out
}
// The session as the stage checks see it on this entry: only the roles that apply. Stage rights
// add up over those roles (may_enter_stage / may_leave_stage take it in place of `session`).
fn review_session(session, draft, locale) {
    #{ roles: review_roles(session, draft, locale), locales: locales_of(session), user_id: session.user_id }
}
fn may_review_locale(session, draft, locale) { review_roles(session, draft, locale).len() > 0 }

// Why `session` may not move this entry at all (no role applies: the language or ownership, then
// leaving the current stage with the roles that apply), or (). `draft`: the entry's draft row
// (read by the caller; the body is the boundary, as move_stage and assign_entry run under the
// editorial rule's reviewer exception). `verb` "move" words the stage refusal for move_stage,
// "assign" for assign_entry.
fn review_refusal(h, session, state, draft, locale, verb) {
    let as_entry = review_session(session, draft, locale);
    if as_entry.roles.len() == 0 {
        if locale == () { return "You may only change the review stage of your own entries"; }
        return `You may not change the review stage of entries in ${locale_name(h, locale)}`;
    }
    if state.stage != () && !may_leave_stage(state, as_entry, state.stage.id) {
        if verb == "assign" { return `You may not change the assignee while the entry is in "${state.stage.name}"`; }
        return `You may not move entries out of "${state.stage.name}"`;
    }
    ()
}

// The stage problem of a draft about to be published (lower case, for pair_problem), or ().
fn stage_problem(h, t, draft) {
    let st = review_state(h, t, draft.document_id, draft.locale);
    if st.ready_to_publish { return (); }
    `not in "${st.required_stage.name}" yet`
}
fn capitalised(s) {
    if s == () || s == "" { return s; }
    let first = s.sub_string(0, 1);
    first.make_upper();
    first + s.sub_string(1)
}

// May a person with `roles` (a list) open this entry row? Any role but author reads every
// entry; someone who is only an author reads the rows they created (the editorial rule's read).
fn may_read_entry_as(roles, user_id, draft) {
    for r in ["super_admin", "editor", "reviewer", "translator"] { if roles.contains(r) { return true; } }
    roles.contains("author") && user_id != () && draft.created_by_id == user_id
}

// review_workflow's validate: name required and short, unique; the required stage one of its own.
fn review_workflow_problem(h, record, stored, op) {
    let name = if record.name == () { "" } else { record.name.to_string() };
    if name == "" { return "Name is required"; }
    if name.len() > 255 { return "Name can not be longer than 255 characters"; }
    for w in h.review_workflow.where("name", name).list() {
        if op == "insert" || !same_id(w.id, stored.id) { return "A workflow with this name already exists"; }
    }
    if record.required_stage_id != () {
        let s = h.review_stage.get(record.required_stage_id);
        if s == () || op == "insert" || !same_id(s.workflow_id, stored.id) {
            return "The stage required to publish must be one of this workflow's stages";
        }
    }
    ()
}

// review_stage's validate: name required, short, unique in its workflow; colour #RRGGBB; the
// workflow fixed after insert.
fn review_stage_problem(h, record, stored, op) {
    let name = if record.name == () { "" } else { record.name.to_string() };
    if name == "" { return "Name is required"; }
    if name.len() > 255 { return "Name can not be longer than 255 characters"; }
    if op != "insert" && !same_id(record.workflow_id, stored.workflow_id) { return "A stage can't move to another workflow"; }
    for s in h.review_stage.where("workflow_id", record.workflow_id).where("name", name).list() {
        if op == "insert" || !same_id(s.id, stored.id) { return "Stage names must be unique"; }
    }
    if !hex_colour(record.color) { return "Color must be a hex colour such as #4945FF"; }
    ()
}
fn hex_colour(c) {
    if c == () { return false; }
    let s = c.to_string();
    if s.len() != 7 || s.sub_string(0, 1) != "#" { return false; }
    for ch in s.sub_string(1).chars() {
        let x = ch.to_string();
        if !((x >= "0" && x <= "9") || (x >= "A" && x <= "F") || (x >= "a" && x <= "f")) { return false; }
    }
    true
}

// Why a stage can't be deleted, or (): the workflow's only stage; its required stage; and, with
// `with_entries` (a plain delete), entries still on it (delete_stage moves them first).
fn stage_delete_refusal(h, row, with_entries) {
    let wf = h.review_workflow.get(row.workflow_id);
    if wf == () { return (); }   // the workflow is being deleted: its stages go with it
    if h.review_stage.where("workflow_id", row.workflow_id).count() <= 1 { return "A workflow must have at least one stage"; }
    if same_id(wf.required_stage_id, row.id) {
        return `"${row.name}" is required to publish in "${wf.name}"; choose another required stage first`;
    }
    if with_entries {
        let n = h.entry_review.where("stage_id", row.id).count();
        if n == 1 { return `1 entry is in "${row.name}"; use Delete stage to move it to the previous stage`; }
        if n > 1 { return `${n} entries are in "${row.name}"; use Delete stage to move them to the previous stage`; }
    }
    ()
}

// Where a deleted stage's entries go: the nearest earlier stage by position, else the next.
fn stage_to_move_to(h, row) {
    let before = ();
    let after = ();
    for s in h.review_stage.where("workflow_id", row.workflow_id).sort("position", "asc").list() {
        if same_id(s.id, row.id) { continue; }
        if s.position < row.position || (s.position == row.position && s.id < row.id) { before = s; }
        else if after == () { after = s; }
    }
    if before != () { before } else { after }
}

// A refusal about one (document, locale) pair, worded for the call: the problem alone for one
// document in one locale; "French (fr): …" for one document in several; "Orbit: …" for several
// documents, with " (French (fr))" after the label when several locales are given.
fn pair_problem(h, t, draft, problem, documents, locale_count) {
    if documents == 1 && locale_count == 1 { return problem; }
    if documents == 1 { return locale_name(h, draft.locale) + ": " + problem; }
    let label = entry_label(t, draft);
    if locale_count > 1 { label += " (" + locale_name(h, draft.locale) + ")"; }
    label + ": " + problem
}

// ---------------------------------------------------------------- content history (chunk 13)
// A version (history_version) is a snapshot of an entry × locale's draft row (the only row on
// types without draft & publish) with its whole component and block tree, as JSON text:
// #{ fields, tree: [#{ table, column, parent, position, fields }], links: [] }. `parent` is the
// index of the parent item in `tree`, -1 for the entry row; no row ids (a restore makes new
// rows). Every writer is an action; they all go through write_snapshot. `h` holds
// walk_tables() and `history_version`.
// Spec: agents/chunks/13-content-history/notes/ (storage.md, snapshots.md, restore.md,
// retention.md, history-page.md)

fn history_tables() { walk_tables() + ["history_version"] }

// app.history_retention_days as whole days; 90 (Strapi's default) when it isn't set.
fn retention_days(v) {
    if v == () || v == "" { return 90; }
    if type_of(v) == "f64" { return v.to_int(); }
    if type_of(v) == "string" { return parse_int(v); }
    v
}

// A person whose only content role is reviewer (they publish, never change entries).
fn reviewer_only(session) {
    has(session, "reviewer") && !may_create(session) && !has(session, "translator")
}

// Why this person may not restore a version of an entry in `locale` (`created_by_id`: the
// entry's creator), or (): whoever may save that entry × locale (09's "edit") may restore it.
fn restore_refusal(h, session, locale, created_by_id) {
    if reviewer_only(session) { return "Reviewers publish entries; they don't change them"; }
    if !may_write_locale(session, locale) {
        return if locale == () { "You may not change entries" } else { "You may not change entries in " + locale_name(h, locale) };
    }
    let own = has(session, "author") && session.user_id != () && created_by_id == session.user_id;
    if !may_write_any(session, locale) && !own { return "You may only change your own entries"; }
    ()
}

// Who makes a version: #{ id, name } of the session (the desktop's own session: no id, its
// user_name). `desktop` is session.is_desktop() (action bodies ask the handle).
fn version_author(session, desktop) {
    #{ id: if desktop { () } else { session.user_id }, name: session.user_name }
}

// all_places() grouped by parent, built once per walk: child_places_of rebuilds the whole
// catalogue on every call, which a walk over a big tree can't afford (the script operation
// limit). #{ places: #{ parent → [place] }, columns: #{ table → copy_columns } }.
// all_places() grouped by parent only (component_tree's walk; no copy columns).
fn places_by_parent() {
    let by_parent = #{};
    for p in all_places() {
        if by_parent[p.parent] == () { by_parent[p.parent] = []; }
        by_parent[p.parent].push(p);
    }
    by_parent
}
fn place_index() {
    let by_parent = #{};
    let columns = #{};
    for p in all_places() {
        if by_parent[p.parent] == () { by_parent[p.parent] = []; }
        by_parent[p.parent].push(p);
        if columns[p.table] == () { columns[p.table] = copy_columns(p.table); }
    }
    #{ places: by_parent, columns: columns }
}
// child_places_of over a place_index().
fn indexed_child_places(idx, kind, row) {
    let l = idx.places[kind];
    if l == () { return []; }
    if kind == "block" {
        let c = if row == () { () } else { row.component };
        return l.filter(|p| p.table == c);
    }
    l
}

// The latest stamp and row count of a row's tree (tree_stamp over a place_index()).
fn indexed_stamp(h, idx, t, row) {
    let latest = as_time(row.updated_at);
    let rows = 0;
    let queue = [#{ table: t, id: as_parent_id(t, row.id), row: row }];
    let i = 0;
    while i < queue.len() {
        let node = queue[i];
        i += 1;
        for cp in indexed_child_places(idx, node.table, node.row) {
            for r in h[cp.table].where(cp.column, node.id).list() {
                rows += 1;
                let u = as_time(r.updated_at);
                if u != () && (latest == () || u > latest) { latest = u; }
                queue.push(#{ table: cp.table, id: r.id, row: r });
            }
        }
    }
    #{ latest: latest, rows: rows }
}

// The snapshot of an entry row and its tree stamp, from one walk of the tree:
// #{ data, latest, rows } (latest/rows as tree_stamp). `idx`: place_index().
fn snapshot_of(h, idx, t, row) {
    let values = #{};
    for f in fields(t) { values[f.name] = row[f.name]; }
    let tree = [];
    let latest = as_time(row.updated_at);
    let queue = [#{ table: t, id: as_parent_id(t, row.id), row: row, index: -1 }];
    let i = 0;
    while i < queue.len() {
        let node = queue[i];
        i += 1;
        for cp in indexed_child_places(idx, node.table, node.row) {
            for r in h[cp.table].where(cp.column, node.id).sort("position").list() {
                let own = #{};
                for col in idx.columns[cp.table] { own[col] = r[col]; }
                tree.push(#{ table: cp.table, column: cp.column, parent: node.index,
                             position: r.position, fields: own });
                let u = as_time(r.updated_at);
                if u != () && (latest == () || u > latest) { latest = u; }
                queue.push(#{ table: cp.table, id: r.id, row: r, index: tree.len() - 1 });
            }
        }
    }
    #{ data: #{ fields: values, tree: tree, links: [] }, latest: latest, rows: tree.len() }
}

// The entry's status as 06's `status` column computes it (draft / modified / published; () on
// types without draft & publish), from the draft's stamp and the published row's tree.
fn entry_status(h, idx, t, draft, stamp) {
    if !has_draft_and_publish(t) { return (); }
    let pub = published_row(h[t], t, draft.document_id, draft.locale);
    if pub == () { return "draft"; }
    let ps = indexed_stamp(h, idx, t, pub);
    if stamp.rows != ps.rows { return "modified"; }
    if stamp.latest != () && (ps.latest == () || stamp.latest > ps.latest) { return "modified"; }
    "published"
}

// The newest version of an entry × locale, or ().
fn newest_version(h, t, document_id, locale) {
    versions_of(h, t, document_id, locale).sort("taken_at", "desc").sort("id", "desc").first()
}
fn versions_of(h, t, document_id, locale) {
    let q = h.history_version.where("entry_type", t).where("document_id", document_id);
    if locale == () { q.where("locale", "is", null()) } else { q.where("locale", locale) }
}

// Two timestamps (datetimes or stored text) are the same instant; both empty counts as same.
fn same_time(a, b) {
    let x = as_time(a);
    let y = as_time(b);
    if x == () || y == () { return x == () && y == (); }
    x == y
}

// Gives version `v` (a row as read) its expiry date: the only change a version takes.
fn expire_version(h, v, at) {
    h.history_version.patch(v.id, #{ expires_at: at });
}

// Does the version hold the row's tree as it is now (its stamp and row count)?
fn version_matches(v, stamp) {
    v != () && same_time(v.tree_latest, stamp.latest) && v.tree_rows == stamp.rows
}

// Two snapshot values are equal (one may have come back from JSON).
fn same_value(a, b) { #{ v: a }.to_json() == #{ v: b }.to_json() }

// The labels of the fields that differ between two snapshots ("Name, Perks 3 › Text"), by
// path; at most 12, then "and N more". () when nothing differs.
fn changed_labels(t, before, after) {
    let old = #{};
    for it in snapshot_items(t, before).items { old[it.path] = it; }
    let labels = [];
    let seen = #{};
    for it in snapshot_items(t, after).items {
        let o = old[it.path];
        if o == () || !same_value(o.value, it.value) {
            if !(it.label in seen) { seen[it.label] = true; labels.push(it.label); }
        }
        if o != () { old.remove(it.path); }
    }
    for o in old.values() {
        if !(o.label in seen) { seen[o.label] = true; labels.push(o.label); }
    }
    if labels.len() == 0 { return (); }
    let shown = if labels.len() > 12 { labels.extract(0, 12) } else { labels };
    let text = join_names(shown);
    if labels.len() > 12 { text += ` and ${labels.len() - 12} more`; }
    text
}

// Deletes an entry × locale's expired versions (expires_at before `now`); how many.
fn purge_expired(h, t, document_id, locale, now) {
    let n = 0;
    for v in versions_of(h, t, document_id, locale).where("expires_at", "lt", now).list() {
        h.history_version.delete(v.id);
        n += 1;
    }
    n
}

// Writes a new version of `row` (the entry × locale's draft, read after the caller's last
// write). `opts`: #{ author: #{ id, name } or (), days (retention), now, restored_from }. First
// deletes the entry × locale's expired versions; the previous newest gets its expiry date
// (now + days) unless it has one already. Returns #{ id, purged, snapshot }.
fn write_snapshot(h, t, row, event, opts) {
    let idx = if opts.index == () { place_index() } else { opts.index };
    // A caller that already walked the row's tree (snapshot_version's stamp) passes it in.
    let snap = if opts.snapshot == () { snapshot_of(h, idx, t, row) } else { opts.snapshot };
    let now = opts.now;
    let purged = purge_expired(h, t, row.document_id, row.locale, now);
    // The caller may already have read the newest version (snapshot_version): `known_newest`
    // true with `newest` (() when there is none). The newest never expires, so the purge
    // above can't have removed it.
    let prev = if opts.known_newest == true { opts.newest } else { newest_version(h, t, row.document_id, row.locale) };
    let changed = if prev == () { () } else { changed_labels(t, parse_json(prev.data), snap.data) };
    let author = opts.author;
    let id = h.history_version.insert(#{
        entry_type: t, document_id: row.document_id, locale: row.locale,
        status: entry_status(h, idx, t, row, snap), event: event, taken_at: now,
        author_id: if author == () { () } else { author.id },
        author_name: if author == () { () } else { author.name },
        created_by_id: row.created_by_id,
        tree_latest: as_time(snap.latest), tree_rows: snap.rows,
        data: snap.data.to_json(), changed_fields: changed,
        restored_from: opts.restored_from, expires_at: ()
    });
    if prev != () && prev.expires_at == () {
        expire_version(h, prev, now.add_days(retention_days(opts.days)));
    }
    #{ id: id, purged: purged, snapshot: snap }
}

// The newest version of each of `rows` (entry rows of one type) gets an expiry date when it has
// none: the entry is being deleted, so no newer version will supersede it. How many.
fn expire_versions_of(h, t, rows, now, days) {
    let n = 0;
    let done = #{};
    for r in rows {
        let key = r.document_id + "|" + (if r.locale == () { "" } else { r.locale });
        if key in done { continue; }
        done[key] = true;
        for v in versions_of(h, t, r.document_id, r.locale).where("expires_at", "is", null()).list() {
            expire_version(h, v, now.add_days(retention_days(days)));
            n += 1;
        }
    }
    n
}

// The snapshot's values as items in form order, the same paths and labels as
// translation_items (`seo.meta_title`, `perks[2].text`, `dynamic_zone[0]:hero_block.title`),
// read from the stored data against today's fields: #{ items, unknown }. Each item:
// #{ path, label, kind, values, value, added } (`added`: a field of today the snapshot lacks);
// `unknown`: #{ path, label, value } of snapshot values that are no field any more.
fn snapshot_items(t, data) {
    let out = [];
    let unknown = [];
    let fm = if data.fields == () { #{} } else { data.fields };
    let names = field_names(t);
    for f in fields(t) {
        out.push(#{ path: f.name, label: f.label, kind: f.kind, values: f.values,
                    value: fm[f.name], added: !(f.name in fm), target: f.target });
    }
    for k in fm.keys() {
        if !names.contains(k) { unknown.push(#{ path: k, label: k, value: fm[k] }); }
    }
    let tree = if data.tree == () { [] } else { data.tree };
    let kids = #{};
    let i = 0;
    for it in tree {
        let k = it.parent.to_string();
        if kids[k] == () { kids[k] = []; }
        kids[k].push(i);
        i += 1;
    }
    let w = snapshot_walk(place_index(), tree, kids, t, (), -1, "", "");
    #{ items: out + w.items, unknown: unknown + w.unknown }
}

fn snapshot_walk(idx, tree, kids, kind, component, index, path, label) {
    let out = [];
    let unknown = [];
    let mine = kids[index.to_string()];
    if mine == () { return #{ items: out, unknown: unknown }; }
    for cp in indexed_child_places(idx, kind, #{ component: component }) {
        let i = 0;
        for j in mine {
            let it = tree[j];
            if it.table != cp.table || it.column != cp.column { continue; }
            let p = path;
            let l = label;
            let comp = if it.fields == () { () } else { it.fields.component };
            if kind == "block" {
                // a block's content row: its fields sit under the block's own path
            } else if cp.table == "block" {
                p = join_path(path, cp.field + "[" + i + "]:" + comp);
                l = join_label(label, cp.label + " " + (i + 1) + " (" + component_label(comp) + ")");
            } else if cp.single {
                p = join_path(path, cp.field);
                l = join_label(label, cp.label);
            } else {
                p = join_path(path, cp.field + "[" + i + "]");
                l = join_label(label, cp.label + " " + (i + 1));
            }
            let fm = if it.fields == () { #{} } else { it.fields };
            let own = [];
            let cols = idx.columns[cp.table];
            for f in component_fields(cp.table) {
                own.push(#{ path: p + "." + f.name, label: l + " › " + f.label, kind: f.kind,
                            values: f.values, value: fm[f.name], added: !(f.name in fm), target: f.target });
            }
            for k in fm.keys() {
                if !cols.contains(k) { unknown.push(#{ path: p + "." + k, label: l + " › " + k, value: fm[k] }); }
            }
            let sub = snapshot_walk(idx, tree, kids, cp.table, comp, j, p, l);
            if children_first(cp.table) { out += sub.items; out += own; } else { out += own; out += sub.items; }
            unknown += sub.unknown;
            i += 1;
        }
    }
    #{ items: out, unknown: unknown }
}

// Puts a snapshot back onto the draft (same row, same id): today's fields from the snapshot (a
// field it lacks, added since, becomes empty; snapshot keys that are no field any more are
// skipped), stamped now by `user_id`; the draft's tree replaced by new rows from the snapshot's
// tree, parents first (an item whose table is no component any more, or whose place is gone,
// is skipped with its subtree). The published row is never touched. Chunk 03: a link whose target
// has no row in the draft's locale any more is skipped, a to-one pointing at one is restored
// empty; both are counted. Returns #{ rows (component rows inserted), missing_relations }.
fn restore_snapshot(h, t, draft, data, user_id, now) {
    let fm = if data.fields == () { #{} } else { data.fields };
    let rec = #{};
    let missing = 0;
    for f in fields(t) { rec[f.name] = fm[f.name]; }
    // Chunk 08: a file deleted since the version is left out (the field becomes empty).
    for f in fields(t) {
        if f.kind == "media" && rec[f.name] != () && "file" in h && h.file.get(rec[f.name]) == () { rec[f.name] = (); }
        if f.kind == "relation" && f.single == true && rec[f.name] != () && f.target in h
            && !target_row_exists(h, f.target, rec[f.name], draft.locale) {
            rec[f.name] = ();
            missing += 1;
        }
    }
    rec.updated_at = now;
    if user_id != () { rec.updated_by_id = user_id; }
    h[t].patch(draft.id, rec);
    delete_tree(h, component_tree(h, t, draft.id));
    let ids = #{};
    let n = 0;
    let i = -1;
    for it in (if data.tree == () { [] } else { data.tree }) {
        i += 1;
        if !is_component(it.table) { continue; }
        if places(it.table).filter(|p| p.column == it.column).len() == 0 { continue; }
        let parent = if it.parent == -1 { as_parent_id(t, draft.id) } else { ids[it.parent.to_string()] };
        if parent == () { continue; }
        let src = if it.fields == () { #{} } else { it.fields };
        let r = #{};
        for col in copy_columns(it.table) {
            if col in src { r[col] = src[col]; }
        }
        // Chunk 08: a file deleted since is left out; a file row without its file is skipped.
        let gone = false;
        for f in component_fields(it.table) {
            if f.kind == "media" && r[f.name] != () && "file" in h && h.file.get(r[f.name]) == () {
                if f.required { gone = true; } else { r[f.name] = (); }
            }
        }
        if gone { continue; }
        // Chunk 03: a link whose target has no row in the draft's locale any more is left out
        // and counted (the link hook would refuse it; consistency.md, "Content history").
        if is_link(it.table) {
            let probe = r;
            probe.locale = draft.locale;
            if !link_target_exists(h, it.table, probe) { missing += 1; continue; }
        } else {
            // A component's to-one (navbar.logo) whose target is gone is restored empty, counted.
            for f in component_fields(it.table) {
                if f.kind != "relation" || r[f.name] == () { continue; }
                if !target_row_exists(h, f.target, r[f.name], draft.locale) { r[f.name] = (); missing += 1; }
            }
        }
        r.position = it.position;
        r[it.column] = parent;
        ids[i.to_string()] = h[it.table].insert(r);
        n += 1;
    }
    #{ rows: n, missing_relations: missing }
}

// Chunk 03 (consistency.md, "Content history"): the relation items of a version preview (kind
// `relation`, with their `target` type) get `title`, the target's title in `locale` ("Untitled"
// when it has none, "(deleted)" when the document has no row there any more). One read per target
// type. `h` holds the target tables. Returns #{ items, missing } (missing: how many are gone).
fn link_titles(h, items, locale) {
    let wanted = #{};
    for it in items {
        if it.kind != "relation" || it.value == () || it.target == () || !(it.target in h) { continue; }
        if wanted[it.target] == () { wanted[it.target] = []; }
        let d = it.value.to_string();
        if !wanted[it.target].contains(d) { wanted[it.target].push(d); }
    }
    let titles = #{};
    for tt in wanted.keys() {
        let q = h[tt].where("document_id", "in", wanted[tt]);
        if is_localized(tt) { q = if locale == () { q.where("locale", "is", null()) } else { q.where("locale", locale) }; }
        for r in q.list() {
            let key = tt + "|" + r.document_id;
            // The draft names it (the only row on types without draft & publish).
            if !(key in titles) || r.published_at == () { titles[key] = entry_label(tt, r); }
        }
    }
    let missing = 0;
    let out = [];
    for it in items {
        if it.kind == "relation" && it.value != () && it.target != () && it.target in h {
            let key = it.target + "|" + it.value.to_string();
            if key in titles { it.title = titles[key]; } else { it.title = "(deleted)"; missing += 1; }
        }
        out.push(it);
    }
    #{ items: out, missing: missing }
}

// What the History page shows for version `v`: the version_preview answer. `prev`: the version
// before it (or ()); `current`: it is the newest and the draft still matches it.
// Chunk 03: `h` holds the relation targets' tables; relation items carry the target's `title`
// (link_titles) and `missing_relations` counts the targets gone from the version's locale.
fn version_preview(h, t, v, prev, current) {
    let data = parse_json(v.data);
    let snap = snapshot_items(t, data);
    let before = #{};
    if prev != () {
        for it in snapshot_items(t, parse_json(prev.data)).items { before[it.path] = it.value; }
    }
    let list = [];
    for it in snap.items {
        let changed = !it.added && (!(it.path in before) || !same_value(before[it.path], it.value));
        list.push(#{ path: it.path, label: it.label, kind: it.kind, value: it.value,
                     changed: prev != () && changed, added: it.added, target: it.target });
    }
    let titled = link_titles(h, list, v.locale);
    let title = data.fields[title_field(t)];
    #{
        entry: #{ type: t, document_id: v.document_id, locale: v.locale,
                  title: if title == () || title.to_string() == "" { "Untitled" } else { title.to_string() } },
        fields: titled.items, unknown: snap.unknown,
        missing_relations: titled.missing, missing_assets: 0, current: current
    }
}

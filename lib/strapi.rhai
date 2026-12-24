// The Strapi-compatible content API (chunk 10, api/strapi.yaml): Strapi's names for our tables
// and columns, the translator from Strapi's query parameters to reads of `strapi_rows`, the
// Public role and API tokens, LaunchPad's populate presets, and the answers in Strapi v5's shape.
// Pure functions except where a handle is passed in: lib/ can't call table(), so the actions run
// the reads this library asks for (`run.reads`) and hand the rows back (`resume`).
// Spec: agents/chunks/10-rest-api/notes/ (overview.md first; query-params.md, response-shape.md,
// populate-and-performance.md, access-and-tokens.md, writes.md).
import "content" as content;
import "media" as media;

// ---------------------------------------------------------------- routes and names

// `{plural}` of /api/{plural} → the table and whether it is a single type. Collections answer
// at their plural name, single types at their singular name; anything else is 404.
fn api_types() {
    #{ "articles": "article", "blog-page": "blog_page", "categories": "category", "faqs": "faq",
       "global": "global", "logos": "logo", "pages": "page", "plans": "plan",
       "product-page": "product_page", "products": "product", "redirections": "redirection",
       "testimonials": "testimonial" }
}
fn route(plural) {
    if plural == () { return (); }
    let t = api_types()[plural.to_string()];
    if t == () { return (); }
    #{ table: t, single: content::is_single(t) }
}

// Every table strapi_rows may read (keep in step with table/strapi_rows.yaml).
fn readable_tables() { content::types() + ["file"] + content::component_types() }

// A column's Strapi name. Only these differ from the column (response-shape.md "Names").
fn renames() {
    #{ seo: #{ meta_title: "metaTitle", meta_description: "metaDescription", meta_robots: "metaRobots",
               structured_data: "structuredData", meta_viewport: "metaViewport",
               canonical_url: "canonicalURL", meta_image_id: "metaImage" },
       link: #{ url: "URL" }, button: #{ url: "URL" },
       social_media_card: #{ title: "Title", description: "Description" } }
}
fn api_name(table, column) {
    let sys = #{ document_id: "documentId", created_at: "createdAt", updated_at: "updatedAt",
                 published_at: "publishedAt" };
    if column in sys { return sys[column]; }
    let r = renames()[table];
    if r != () && column in r { return r[column]; }
    if column.ends_with("_id") && column != "document_id" {
        // A media column (image_id) is the attribute without its suffix.
        let f = content::field_map(table)[column];
        if f == () && content::is_component(table) {
            for x in content::component_fields(table) { if x.name == column { f = x; } }
        }
        if f != () && f.kind == "media" { return column.sub_string(0, column.len() - 3); }
    }
    column
}

// A component or zone field's Strapi name (CTA, CTAs; the rest as stored).
fn api_field(parent, place) {
    if place.field == "cta" { return "CTA"; }
    if place.field == "ctas" { return "CTAs"; }
    place.field
}

fn block_uids() {
    #{ hero_block: "dynamic-zone.hero", cta_block: "dynamic-zone.cta",
       features_block: "dynamic-zone.features", faq_block: "dynamic-zone.faq",
       brands_block: "dynamic-zone.brands", pricing_block: "dynamic-zone.pricing",
       launches_block: "dynamic-zone.launches", how_it_works_block: "dynamic-zone.how-it-works",
       testimonials_block: "dynamic-zone.testimonials",
       related_articles_block: "dynamic-zone.related-articles",
       related_products_block: "dynamic-zone.related-products",
       form_section_block: "dynamic-zone.form-next-to-section" }
}
fn component_uid(k) { block_uids()[k] }
fn block_key(uid) {
    let m = block_uids();
    for k in m.keys() { if m[k] == uid { return k; } }
    ()
}

// The number a row or component id is sent as: content rows keep their integer id; seeded
// component ids (`perk:0000000000000082`) keep Strapi's number; ids contrapi made
// (`perk:<16 hex>`) send their first 13 hex digits as a number (stable, below 2^53).
fn doc_id(id) {
    if type_of(id) == "i64" { return id; }
    let s = id.to_string();
    let i = s.index_of(":");
    let tail = if i < 0 { s } else { s.sub_string(i + 1) };
    let digits = true;
    for c in tail.chars() { if c < '0' || c > '9' { digits = false; break; } }
    if digits && tail != "" { return parse_int(tail); }
    let hex = if tail.len() > 13 { tail.sub_string(0, 13) } else { tail };
    let n = 0;
    try { n = parse_int(hex, 16); } catch { n = 0; }
    n
}

// The relations of a content type or component (chunk 03), by Strapi name, from the catalogue
// of lib/content.rhai: #{ kind: "relation", target, multiple, via, … }. `via` says how a read
// finds the target rows (agents/chunks/03-relations/notes/populate.md, storage.md):
//   "column"        the target's document id on this row (plan.product, navbar.logo): `column`
//   "link"          link component rows under this row (article.categories, brands_block.logos):
//                   `link` table, `parent_column` (→ this row's id), `target_column`
//   "inverse"       target rows whose column names this document (product.plans): `target_column`,
//                   `position_column` (the order of this side's list)
//   "inverse_link"  link rows naming this document (category.articles): `link`, `target_column`
//                   (on the link), `link_column` (the link's source row id), `position_column`
fn relations(t) { relations_with(t, content::child_places(t)) }

fn relations_with(t, places) {
    let out = #{};
    if content::is_link(t) { return out; }
    let list = if content::is_type(t) { content::fields(t) } else if content::is_component(t) { content::component_fields(t) } else { [] };
    for f in list {
        if f.kind != "relation" || f.single != true || !f.name.ends_with("_document_id") { continue; }
        out[f.name.sub_string(0, f.name.len() - 12)] =
            #{ kind: "relation", target: f.target, multiple: false, via: "column", column: f.name };
    }
    for p in places {
        if !content::is_link(p.table) { continue; }
        let lt = content::link_target(p.table);
        out[p.field] = #{ kind: "relation", target: lt.type, multiple: true, via: "link", link: p.table,
                          parent_column: p.column, target_column: lt.column };
    }
    if content::is_type(t) {
        // The inverse sides, as the web form lists them (content::form_relations).
        for r in content::form_relations(t, []) {
            if r.inverse != true { continue; }
            let x = #{ kind: "relation", target: r.target, multiple: true, target_column: r.target_column,
                       position_column: r.position_column };
            if r.link == true {
                x.via = "inverse_link"; x.link = r.component; x.link_column = r.link_column;
            } else {
                x.via = "inverse";
            }
            out[r.name] = x;
        }
    }
    out
}

// Pairs [target column, source column] a relation's target row is matched on: the document,
// and the locale when the target has locales (a logo has none; its key is the document only).
fn with_locale(target, pairs) {
    if content::is_localized(target) { pairs + [["locale", "locale"]] } else { pairs }
}

// A filter through a relation (`filters[product][slug][$eq]=…`): the source row has a target row
// matching `cond` (an EXISTS in strapi_rows, node "rel"). Only the request's version of a draft &
// publish target counts (`status`: the plan's rel_status), as Strapi's relations reach it and so a
// published request can't test values that exist only in drafts; a target without draft &
// publish has one row. category.articles' link rows carry their article row's version
// (is_list_row), so the link is narrowed to that version as well.
fn relation_filter(a, cond, status) {
    let target_cond = version_cond(a.target, cond, status);
    switch a.via {
        "column" => ["rel", a.target, with_locale(a.target, [["document_id", a.column]]), target_cond],
        "inverse" => ["rel", a.target, with_locale(a.target, [[a.target_column, "document_id"]]), target_cond],
        "link" => ["rel", a.link, [[a.parent_column, "id"]],
                   ["rel", a.target, with_locale(a.target, [["document_id", a.target_column]]), target_cond]],
        "inverse_link" => ["rel", a.link, [[a.target_column, "document_id"], ["locale", "locale"]],
                           ["and", [["cmp", "is_list_row", "eq", if status == "draft" { "true" } else { "false" }],
                                    ["rel", a.target, [["id", a.link_column]], target_cond]]]],
        _ => ["false"]
    }
}

// `cond` on rows of `t`, narrowed to the request's version when `t` has draft & publish.
fn version_cond(t, cond, status) {
    if !content::has_draft_and_publish(t) { return cond; }
    ["and", [cond, ["cmp", "published_at", "null", status == "draft"]]]
}

// Every attribute of a content type or component table, by Strapi name:
// #{ kind, column, table, target, multiple }, kind ∈ scalar blocks json component repeatable
// dynamiczone relation media localizations.
fn attrs(t) { attrs_with(t, content::child_places(t)) }

// attrs() of every content type and component table at once, from one pass over the places
// (a request's populate touches up to ~30 tables; one attrs() call each rebuilds the catalogue).
fn attrs_index() {
    let by_parent = #{};
    for p in content::all_places() {
        if p.parent in by_parent { by_parent[p.parent].push(p); } else { by_parent[p.parent] = [p]; }
    }
    let out = #{};
    for t in content::types() + content::component_types() {
        let ps = by_parent[t];
        out[t] = attrs_with(t, if ps == () { [] } else { ps });
    }
    out
}

fn attrs_with(t, places) {
    let out = #{};
    let list = if content::is_type(t) { content::fields(t) } else { content::component_fields(t) };
    let ren = renames()[t];
    for f in list {
        // A stored relation (plan.product_document_id) isn't an attribute: the relation itself is
        // relations_with(t)'s (`product`).
        if f.kind == "relation" { continue; }
        let name = if ren != () && f.name in ren { ren[f.name] }
                   else if f.kind == "media" { f.name.sub_string(0, f.name.len() - 3) }
                   else { f.name };
        if f.kind == "media" {
            out[name] = #{ kind: "media", column: f.name, multiple: false };
        } else if f.kind == "blocks" || f.kind == "json" {
            out[name] = #{ kind: f.kind, column: f.name };
        } else {
            out[name] = #{ kind: "scalar", column: f.name };
        }
    }
    for p in places {
        if content::is_link(p.table) { continue; }   // a relation, below
        if p.field == "dynamic_zone" {
            out["dynamic_zone"] = #{ kind: "dynamiczone", column: p.column };
        } else if p.table == "product_image" {
            out[p.field] = #{ kind: "media", multiple: true, table: "product_image", column: p.column };
        } else {
            out[api_field(t, p)] = #{ kind: if p.single { "component" } else { "repeatable" },
                                      table: p.table, column: p.column };
        }
    }
    let r = relations_with(t, places);
    for k in r.keys() { out[k] = r[k]; }
    if content::is_localized(t) { out["localizations"] = #{ kind: "localizations" }; }
    out
}

// Strapi's system attributes of a content type → columns.
fn system_columns(t) {
    let m = #{ id: "id", documentId: "document_id", createdAt: "created_at", updatedAt: "updated_at",
               publishedAt: "published_at" };
    if content::is_localized(t) { m.locale = "locale"; }
    m
}
// Scalar attributes a filter, sort or `fields` may name, by Strapi name → column.
fn scalar_columns(t) {
    let m = if content::is_type(t) { system_columns(t) } else { #{ id: "id" } };
    let a = attrs(t);
    for k in a.keys() {
        let x = a[k];
        if x.kind == "scalar" || x.kind == "blocks" || x.kind == "json" { m[k] = x.column; }
    }
    m
}
// The file object's attributes (media `fields`).
fn file_fields() {
    ["id", "documentId", "name", "alternativeText", "caption", "focalPoint", "width", "height",
     "formats", "hash", "ext", "mime", "size", "url", "previewUrl", "provider", "provider_metadata",
     "createdAt", "updatedAt", "publishedAt"]
}

// ---------------------------------------------------------------- errors

fn error_of(status, name, message, details) {
    #{ status: status, name: name, message: message, details: if details == () { #{} } else { details } }
}
fn not_found() { error_of(404, "NotFoundError", "Not Found", #{}) }
fn forbidden() { error_of(403, "ForbiddenError", "Forbidden", #{}) }
fn unauthorized() { error_of(401, "UnauthorizedError", "Missing or invalid credentials", #{}) }
fn invalid_key(key, path, param) {
    let msg = if path == () { `Invalid key ${key}` } else { `Invalid key ${key} at ${path}` };
    error_of(400, "ValidationError", msg, #{ key: key, path: path, source: "query", param: param })
}
// Inside the parser a refusal is thrown as #{ strapi: <error> } and caught at the edge.
fn fail_with(e) { throw #{ strapi: e }; }
fn caught(e) {
    if type_of(e) == "map" && e.strapi != () { return e.strapi; }
    throw e;
}
fn body_of(e) { #{ data: (), error: e } }

// ---------------------------------------------------------------- access

// The Public role (users-permissions, LaunchPad's settings): find on every type, findOne on the
// collections, no writes.
fn public_permissions() {
    let out = [];
    for t in content::types() {
        out.push(t + ".find");
        if !content::is_single(t) { out.push(t + ".find_one"); }
    }
    out
}

// Who is calling: no bearer → the Public role; a bearer → its api_token row (looked up by the
// action as hash_secret(bearer)), refused when missing, revoked or expired.
fn caller(token_row, bearer, now) {
    if bearer == () || bearer == "" { return #{ kind: "public" }; }
    if token_row == () || token_row.revoked == true { return #{ error: unauthorized() }; }
    let exp = content::as_time(token_row.expires_at);
    if exp != () && exp <= now { return #{ error: unauthorized() }; }
    let perms = [];
    if token_row.permissions != () && token_row.permissions != "" {
        try { perms = parse_json(`{"v":${token_row.permissions}}`).v; } catch { perms = []; }
    }
    #{ kind: token_row.type, name: token_row.name, id: token_row.id, permissions: perms,
       last_used_at: token_row.last_used_at }
}

fn allowed(caller, t, action) {
    let k = caller.kind;
    // `publish` (status=published on a write) is a right of its own: full-access tokens have it,
    // custom tokens only with "<type>.publish", nobody else.
    if k == "full-access" { return true; }
    if k == "read-only" { return action == "find" || action == "find_one"; }
    if k == "custom" {
        let p = caller.permissions;
        return p != () && p.contains(t + "." + action);
    }
    public_permissions().contains(t + "." + action)
}

// Whether the token's last_used_at is older than an hour (one write an hour, not per request).
fn token_touch_due(caller, now) {
    if caller.kind == "public" || caller.id == () { return false; }
    let last = content::as_time(caller.last_used_at);
    last == () || last.add_hours(1) < now
}

// ---------------------------------------------------------------- parsing helpers

fn text_of(v) { if v == () { () } else { v.to_string() } }
fn int_or(v, d) {
    if v == () || v == "" { return d; }
    if type_of(v) == "i64" { return v; }
    let n = d;
    try { n = parse_int(v.to_string()); } catch { n = d; }
    n
}
// A query-string list: an array as sent, or comma-separated text.
fn list_of(v) {
    if v == () { return []; }
    if type_of(v) == "array" { return v; }
    if type_of(v) == "map" {
        // `x[0]=a&x[1]=b` may arrive as a map keyed by position.
        let out = [];
        for k in v.keys() { out.push(v[k]); }
        return out;
    }
    let out = [];
    for p in v.to_string().split(",") { let s = p; s.trim(); if s != "" { out.push(s); } }
    out
}
fn bool_of(v) {
    let s = v.to_string().to_lower();
    if ["true", "t", "1"].contains(s) { return true; }
    if ["false", "f", "0"].contains(s) { return false; }
    fail_with(error_of(400, "ValidationError",
        "Invalid boolean, expected one of true, t, 1, false, f, 0 (case-insensitive)", #{}));
}

// ---------------------------------------------------------------- filters

// The operators in Strapi's documentation order (several on one attribute keep this order).
fn operators() {
    ["$eq", "$eqi", "$ne", "$nei", "$lt", "$lte", "$gt", "$gte", "$in", "$notIn", "$contains",
     "$notContains", "$containsi", "$notContainsi", "$null", "$notNull", "$between",
     "$startsWith", "$startsWithi", "$endsWith", "$endsWithi"]
}

// One object of a filter: ["and", [node…]], every key a node (dynamic zones and media dropped).
// `status`: the version ("draft" / "published") relation filters reach (relation_filter).
fn filter_object(t, obj, path, status) {
    if type_of(obj) == "array" {
        let parts = [];
        for o in obj { parts.push(filter_object(t, o, path, status)); }
        return ["and", parts];
    }
    if type_of(obj) != "map" { fail_with(invalid_key(obj.to_string(), path, "filters")); }
    let items = [];
    let cols = scalar_columns(t);
    let a = attrs(t);
    for k in obj.keys() {
        let v = obj[k];
        if k == "$and" || k == "$or" {
            let parts = [];
            for o in list_of(v) { parts.push(filter_object(t, o, path, status)); }
            items.push([if k == "$and" { "and" } else { "or" }, parts]);
        } else if k == "$not" {
            items.push(["not", filter_object(t, v, path, status)]);
        } else if k in cols {
            items.push(filter_attribute(cols[k], k, v, path));
        } else if k in a {
            let x = a[k];
            if x.kind == "dynamiczone" || x.kind == "media" { continue; }
            if x.kind == "localizations" { items.push(["false"]); continue; }
            let p = if path == () { k } else { path + "." + k };
            if x.kind == "relation" { items.push(relation_filter(x, filter_object(x.target, v, p, status), status)); continue; }
            // A component: EXISTS over its rows.
            items.push(["comp", x.table, x.column, filter_object(x.table, v, p, status)]);
        } else {
            fail_with(invalid_key(k, path, "filters"));
        }
    }
    ["and", items]
}

fn filter_attribute(col, key, v, path) {
    if type_of(v) != "map" {
        if type_of(v) == "array" { return ["cmp", col, "in", v.map(|x| x.to_string())]; }
        return ["cmp", col, "eq", text_of(v)];
    }
    let here = if path == () { key } else { path + "." + key };
    for op in v.keys() {
        if !operators().contains(op) { fail_with(invalid_key(op, here, "filters")); }
    }
    let nodes = [];
    for op in operators() {
        if !(op in v) { continue; }
        let x = v[op];
        let name = op.sub_string(1);
        if name == "in" || name == "notIn" {
            nodes.push(["cmp", col, name, list_of(x).map(|y| y.to_string())]);
        } else if name == "between" {
            let l = list_of(x);
            if l.len() != 2 { fail_with(invalid_key(op, here, "filters")); }
            nodes.push(["cmp", col, name, [l[0].to_string(), l[1].to_string()]]);
        } else if name == "null" || name == "notNull" {
            nodes.push(["cmp", col, name, bool_of(x)]);
        } else {
            if type_of(x) == "map" || type_of(x) == "array" { fail_with(invalid_key(op, here, "filters")); }
            nodes.push(["cmp", col, name, text_of(x)]);
        }
    }
    if nodes.len() == 1 { nodes[0] } else { ["and", nodes] }
}

// ---------------------------------------------------------------- sort, fields, pagination

fn parse_sort(t, s) {
    if s == () || s == "" { return [["id", "asc"]]; }
    let cols = scalar_columns(t);
    let pairs = [];
    if type_of(s) == "map" {
        for k in s.keys() { pairs.push([k, s[k].to_string()]); }
    } else {
        for item in list_of(s) {
            if type_of(item) == "map" {
                for k in item.keys() { pairs.push([k, item[k].to_string()]); }
                continue;
            }
            let txt = item.to_string();
            let i = txt.index_of(":");
            if i < 0 { pairs.push([txt, "asc"]); } else { pairs.push([txt.sub_string(0, i), txt.sub_string(i + 1)]); }
        }
    }
    let out = [];
    let has_id = false;
    for p in pairs {
        let dir = p[1].to_lower();
        if dir != "asc" && dir != "desc" {
            fail_with(error_of(400, "ValidationError", "Invalid order. order can only be one of asc|desc|ASC|DESC", #{}));
        }
        let c = cols[p[0]];
        if c == () || !(p[0] in cols) { fail_with(invalid_key(p[0], (), "sort")); }
        if c == "id" { has_id = true; }
        out.push([c, dir]);
    }
    if !has_id { out.push(["id", "asc"]); }
    out
}

// `fields`: the scalar columns to send (id and documentId always go); () = all.
fn parse_fields(t, f, param) {
    if f == () { return (); }
    let names = list_of(f);
    if names.contains("*") { return (); }
    let cols = scalar_columns(t);
    let out = [];
    for n in names {
        let k = n.to_string();
        if !(k in cols) { fail_with(invalid_key(k, (), param)); }
        let c = cols[k];
        if c != "id" && c != "document_id" && !out.contains(c) { out.push(c); }
    }
    out
}
fn parse_file_fields(f) {
    if f == () { return (); }
    let names = list_of(f);
    if names.contains("*") { return (); }
    let out = [];
    for n in names {
        let k = n.to_string();
        if !file_fields().contains(k) { fail_with(invalid_key(k, (), "fields")); }
        out.push(k);
    }
    out
}

fn parse_paging(p) {
    if p == () || type_of(p) != "map" { return [#{ mode: "page", page: 1, size: 25 }, true]; }
    let count = true;
    if "withCount" in p { count = bool_of(p.withCount); }
    let by_page = ("page" in p) || ("pageSize" in p);
    let by_offset = ("start" in p) || ("limit" in p);
    if by_page && by_offset {
        fail_with(error_of(400, "PaginationError", "Cannot use both page & offset pagination in the same query", #{}));
    }
    if by_offset {
        let start = int_or(p.start, 0);
        if start < 0 { start = 0; }
        let limit = int_or(p.limit, 25);
        // Strapi answers one row for -1 (a bug); we send every row up to the maximum.
        if limit < 0 || limit > 100 { limit = 100; }
        return [#{ mode: "offset", start: start, limit: limit }, count];
    }
    let page = int_or(p.page, 1);
    if page < 1 { page = 1; }
    let size = int_or(p.pageSize, 25);
    if size < 1 { size = 25; }
    if size > 100 { size = 100; }
    [#{ mode: "page", page: page, size: size }, count]
}

// ---------------------------------------------------------------- populate

// The normalised populate tree of table `t`: #{ <attribute>: subtree }, a subtree being
// #{ attr, fields, where, order, populate: <tree of the target>, on: #{ <block key>: subtree } }.
fn populate_tree(t, p) {
    try { return norm_populate(t, p, (), "published"); } catch (e) { return #{ error: caught(e) }; }
}

fn target_of(t, a) {
    switch a.kind {
        "component" | "repeatable" => a.table,
        "relation" => a.target,
        "localizations" => t,
        "media" => "file",
        _ => ()
    }
}

fn empty_sub(t, a) {
    let s = #{ attr: a, fields: (), where: (), order: (), populate: #{}, on: () };
    if a.kind == "dynamiczone" {
        let on = #{};
        for k in content::zone_components(t) { on[k] = #{ attr: #{ kind: "zone" }, fields: (), where: (), order: (), populate: #{}, on: () }; }
        s.on = on;
    }
    s
}

fn star(t) { star_with(t, attrs(t)) }
fn star_with(t, a) {
    let out = #{};
    for k in a.keys() {
        let x = a[k];
        if x.kind == "scalar" || x.kind == "blocks" || x.kind == "json" { continue; }
        out[k] = empty_sub(t, x);
    }
    out
}

// A value that turns populating off (`populate[x]=false`).
fn falsy(v) {
    if v == () { return true; }
    if type_of(v) == "bool" { return !v; }
    let s = v.to_string();
    s == "false" || s == "0" || s == ""
}

// The populate tree, worked through a queue rather than by recursion (scripts may nest only ~16
// calls deep, and LaunchPad's presets go six levels down). Items: P = a populate value for a
// table (→ a tree), S = one attribute's value (→ its subtree).
// `status`: the version relation filters inside `populate[x][filters]` reach (filter_object).
fn norm_populate(t, p, path, status) {
    if falsy(p) { return #{}; }
    let done = [];
    let idx = attrs_index();
    let queue = [#{ k: "P", path: [], table: t, raw: p, at: path }];
    let qi = 0;
    while qi < queue.len() {
        let it = queue[qi];
        qi += 1;
        if it.k == "P" {
            let tbl = it.table;
            let raw = it.raw;
            let out = #{};
            let kind = type_of(raw);
            if raw == () || falsy(raw) {
                // nothing
            } else if (kind == "bool" && raw) || raw.to_string() == "*" || raw.to_string() == "true" {
                out = star_with(tbl, idx[tbl]);
            } else if kind == "string" || kind == "array" {
                let names = list_of(raw);
                let rests = #{};
                let a_all = idx[tbl];
                for item in names {
                    let name = item.to_string();
                    if name == "*" { let st = star_with(tbl, a_all); for k in st.keys() { out[k] = st[k]; } continue; }
                    // `a.b.c`: a populated with b populated with c.
                    let dot = name.index_of(".");
                    let head = if dot < 0 { name } else { name.sub_string(0, dot) };
                    let a = a_all[head];
                    if a == () || a.kind == "scalar" || a.kind == "blocks" || a.kind == "json" {
                        fail_with(invalid_key(head, it.at, "populate"));
                    }
                    if !(head in out) { out[head] = empty_sub(tbl, a); }
                    if dot >= 0 {
                        let target = target_of(tbl, a);
                        if target == () || a.kind == "media" { fail_with(invalid_key(name.sub_string(dot + 1), head, "populate")); }
                        if head in rests { rests[head].push(name.sub_string(dot + 1)); } else { rests[head] = [name.sub_string(dot + 1)]; }
                    }
                }
                for head in rests.keys() {
                    queue.push(#{ k: "P", path: it.path + [head, "populate"], table: target_of(tbl, a_all[head]),
                                  raw: rests[head], at: head });
                }
            } else if kind == "map" {
                let a_all = idx[tbl];
                for k in raw.keys() {
                    if k == "*" { let st = star_with(tbl, a_all); for x in st.keys() { out[x] = st[x]; } continue; }
                    let a = a_all[k];
                    if a == () || a.kind == "scalar" || a.kind == "blocks" || a.kind == "json" {
                        fail_with(invalid_key(k, it.at, "populate"));
                    }
                    let v = raw[k];
                    if falsy(v) { continue; }
                    out[k] = empty_sub(tbl, a);
                    if type_of(v) == "map" {
                        queue.push(#{ k: "S", path: it.path + [k], table: tbl, name: k, attr: a, raw: v });
                    }
                }
            } else {
                fail_with(invalid_key(raw.to_string(), it.at, "populate"));
            }
            done.push([it.path, out]);
            continue;
        }
        // S: one attribute's object form.
        let tbl = it.table;
        let k = it.name;
        let a = it.attr;
        let v = it.raw;
        for x in v.keys() {
            if !["fields", "filters", "sort", "populate", "on"].contains(x) { fail_with(invalid_key(x, k, "populate")); }
        }
        let sub = if a.kind == "zone" { #{ attr: a, fields: (), where: (), order: (), populate: #{}, on: () } } else { empty_sub(tbl, a) };
        if "on" in v {
            if a.kind != "dynamiczone" {
                fail_with(error_of(400, "ValidationError",
                    `Using fragments is not permitted to populate "${k}" as it isn't a dynamic zone`, #{}));
            }
            if "populate" in v && (type_of(v.populate) != "string" || v.populate != "*") {
                fail_with(error_of(400, "ValidationError",
                    `Invalid nested population query detected: "${k}" is populated with fragments ("on"), so it can't take "populate" too`, #{}));
            }
            let frags = v.on;
            if type_of(frags) != "map" { fail_with(invalid_key("on", k, "populate")); }
            let on = #{};
            for uid in frags.keys() {
                let bk = block_key(uid);
                if bk == () || !content::zone_components(tbl).contains(bk) { fail_with(invalid_key(uid, k, "populate")); }
                let fv = frags[uid];
                if falsy(fv) { continue; }
                on[bk] = #{ attr: #{ kind: "zone", table: bk }, fields: (), where: (), order: (), populate: #{}, on: () };
                if type_of(fv) == "map" {
                    queue.push(#{ k: "S", path: it.path + ["on", bk], table: bk, name: uid,
                                  attr: #{ kind: "zone", table: bk }, raw: fv });
                }
            }
            sub.on = on;
        } else if a.kind == "dynamiczone" {
            // Without fragments every component of the zone, each populated as asked.
            if "populate" in v {
                for bk in sub.on.keys() {
                    queue.push(#{ k: "P", path: it.path + ["on", bk, "populate"], table: bk, raw: v.populate, at: k });
                }
            }
        } else if a.kind == "media" {
            if "fields" in v { sub.fields = parse_file_fields(v.fields); }
            if "populate" in v || "filters" in v || "sort" in v { fail_with(invalid_key("populate", k, "populate")); }
        } else {
            let target = if a.kind == "zone" { a.table } else { target_of(tbl, a) };
            if "fields" in v { sub.fields = parse_fields(target, v.fields, "fields"); }
            if "filters" in v { sub.where = filter_object(target, v.filters, (), status); }
            if "sort" in v { sub.order = parse_sort(target, v.sort); }
            if "populate" in v {
                queue.push(#{ k: "P", path: it.path + ["populate"], table: target, raw: v.populate, at: k });
            }
        }
        done.push([it.path, sub]);
    }
    assemble_tree(done)
}

// The populate tree from its pieces ([path, value], the root's path empty): deepest first, each
// piece goes into its nearest recorded ancestor, so every map is copied once.
fn assemble_tree(done) {
    let key_of = |path| path.reduce(|s, x| s + "|" + x, "");
    let at = #{};
    for i in 0..done.len() { at[key_of.call(done[i][0])] = i; }
    let order = [];
    for i in 0..done.len() { order.push([done[i][0].len(), i]); }
    order.sort(|a, b| b[0] - a[0]);
    for o in order {
        let i = o[1];
        let path = done[i][0];
        if path.len() == 0 { continue; }
        let cut = path.len() - 1;
        while cut > 0 && !(key_of.call(path.extract(0, cut)) in at) { cut -= 1; }
        let j = at[key_of.call(path.extract(0, cut))];
        let rest = path.extract(cut);
        let v = done[i][1];
        switch rest.len() {
            1 => { done[j][1][rest[0]] = v; }
            2 => { done[j][1][rest[0]][rest[1]] = v; }
            3 => { done[j][1][rest[0]][rest[1]][rest[2]] = v; }
            _ => throw "populate tree: unexpected path"
        }
    }
    let r = at[""];
    if r == () { #{} } else { done[r][1] }
}

// ---------------------------------------------------------------- LaunchPad's presets

// LaunchPad's populate middlewares replace the client's populate on these six types (find and
// findOne); the same objects as data (Q4: kept for compatibility).
fn preset_types() { ["article", "blog_page", "global", "page", "product_page", "product"] }

fn zone_preset(all) {
    let img = #{ populate: #{ image: "true" } };
    let m = #{
        "dynamic-zone.hero": #{ populate: #{ CTAs: "true" } },
        "dynamic-zone.features": #{ populate: #{
            globe_card: "true",
            ray_card: #{ populate: #{ before_ray_items: "true", after_ray_items: "true" } },
            graph_card: #{ populate: #{ top_items: "true" } },
            social_media_card: #{ populate: #{ logos: img } } } },
        "dynamic-zone.testimonials": #{ populate: #{ testimonials: #{ populate: #{ user: #{ populate: #{ image: "true" } } } } } },
        "dynamic-zone.how-it-works": #{ populate: #{ steps: "true" } },
        "dynamic-zone.brands": #{ populate: #{ logos: img } },
        "dynamic-zone.pricing": #{ populate: #{ plans: #{ populate: #{
            perks: "true", additional_perks: "true", CTA: "true", product: "true",
            localizations: #{ populate: #{ perks: "true", additional_perks: "true", CTA: "true" } } } } } },
        "dynamic-zone.launches": #{ populate: #{ launches: "true" } },
        "dynamic-zone.cta": #{ populate: #{ CTAs: "true" } },
        "dynamic-zone.form-next-to-section": #{ populate: #{
            form: #{ populate: #{ inputs: "true" } },
            section: #{ populate: #{ users: img } },
            social_media_icon_links: #{ populate: #{ image: "true", link: "true" } } } },
        "dynamic-zone.faq": #{ populate: #{ faqs: "true" } }
    };
    if all {
        m["dynamic-zone.related-products"] = #{ populate: #{ products: #{ populate: #{ images: "true" } } } };
        m["dynamic-zone.related-articles"] = #{ populate: #{ articles: img } };
    }
    m
}

fn preset_object(t) {
    let seo = #{ populate: #{ metaImage: "true" } };
    let logo = #{ populate: #{ image: "true" } };
    let cat_articles = #{ populate: #{ dynamic_zone: #{ on: #{ "dynamic-zone.related-articles": "true" } } } };
    switch t {
        "global" => #{
            seo: seo,
            navbar: #{ populate: #{ left_navbar_items: "true", right_navbar_items: "true", logo: logo } },
            footer: #{ populate: #{ internal_links: "true", policy_links: "true", social_media_links: "true", logo: logo } } },
        "page" => #{ localizations: "true", seo: seo, dynamic_zone: #{ on: zone_preset(false) } },
        "blog_page" | "product_page" => #{ localizations: "true", seo: seo, dynamic_zone: #{ on: zone_preset(true) } },
        "product" => #{
            perks: "true", images: "true", localizations: "true",
            plans: #{ populate: #{ perks: "true", CTA: "true", product: "true",
                       localizations: #{ populate: #{ perks: "true", additional_perks: "true", CTA: "true" } } } },
            dynamic_zone: #{ on: #{
                "dynamic-zone.related-products": #{ populate: #{ products: #{ populate: #{ images: "true" } } } },
                "dynamic-zone.cta": #{ populate: #{ CTAs: "true" } } } },
            categories: #{ populate: #{ product: "true", articles: cat_articles } } },
        "article" => #{
            localizations: "true", image: "true", seo: seo,
            categories: #{ populate: #{ product: "true", articles: cat_articles } },
            dynamic_zone: #{ on: #{
                "dynamic-zone.related-articles": #{ populate: #{ articles: logo } },
                "dynamic-zone.cta": #{ populate: #{ CTAs: "true" } } } } },
        _ => ()
    }
}

fn populate_preset(t) { populate_preset_as(t, "published") }
fn populate_preset_as(t, status) {
    let o = preset_object(t);
    if o == () { return (); }
    norm_populate(t, o, (), status)
}

// ---------------------------------------------------------------- the plan

// Whether plan() needs the default locale (the action reads it only then).
fn needs_default_locale(t, args) {
    if !content::is_localized(t) { return false; }
    if args.locale != () && args.locale != "" { return false; }
    let f = args.filters;
    !(type_of(f) == "map" && "locale" in f)
}

// The plan of one request (query-params.md "The plan"), or #{ error }.
// ctx: #{ default_locale, public_drafts, caller }.
fn plan(t, args, ctx) {
    try { return make_plan(t, args, ctx); } catch (e) { return #{ error: caught(e) }; }
}

fn make_plan(t, args, ctx) {
    let p = #{ type: t, single: content::is_single(t) };
    // Q6: Strapi's rarely used parameters are refused until someone needs them.
    if args._q != () { fail_with(invalid_key("_q", (), "query")); }
    // status: published by default, draft on request; ignored on types without draft & publish.
    p.status = if !content::has_draft_and_publish(t) { () } else if args.status == "draft" { "draft" } else { "published" };
    // The version populated relations and relation filters reach on draft & publish targets: the
    // request's status, also from a type without draft & publish (a category's articles;
    // populate.md). Drafts are refused to the Public role when its drafts switch is off, on every
    // type, since a category's relations reach drafts too.
    p.rel_status = if args.status == "draft" { "draft" } else { "published" };
    if p.rel_status == "draft" {
        let c = ctx.caller;
        if (c == () || c.kind == "public") && ctx.public_drafts != true { fail_with(forbidden()); }
    }
    // locale: the parameter, else the default; a top-level `filters[locale]` decides instead.
    let f = args.filters;
    if !content::is_localized(t) {
        p.locale = ();
    } else if type_of(f) == "map" && "locale" in f {
        p.locale = ();
    } else if args.locale != () && args.locale != "" {
        p.locale = args.locale.to_string();
    } else {
        p.locale = ctx.default_locale;
    }
    p.where = if f == () || f == "" { () } else { filter_object(t, f, (), p.rel_status) };
    p.order = parse_sort(t, args.sort);
    p.select = parse_fields(t, args.fields, "fields");
    let pg = parse_paging(args.pagination);
    p.paging = pg[0];
    p.count = pg[1];
    if preset_types().contains(t) {
        p.populate = populate_preset_as(t, p.rel_status);
        p.preset = true;
    } else {
        p.populate = norm_populate(t, args.populate, (), p.rel_status);
        p.preset = false;
    }
    p
}

// ---------------------------------------------------------------- reads

// The child reads of one group of rows: one spec per populated attribute.
// A spec: #{ name, table, kind, tree, sub, link: #{ child, parent }, single, status, order }.
// kind ∈ doc (localizations, relation targets) comp zone_comp block file media_link rel_link.
// `link.child` / `link.parent`: the column (or columns, matched together) a child row and its
// parent row share. `order`: the read's order when the spec has its own (a relation's list).
fn child_specs(g) {
    let out = [];
    if g.kind == "rel_link" {
        // A link row stands for its target entry, read as a document.
        let x = g.target;
        out.push(#{ name: g.name, table: x.table, kind: "doc", tree: x.tree, sub: x.sub, link: x.link,
                    single: true });
        return out;
    }
    if g.kind == "block" {
        for k in g.on.keys() {
            let s = g.on[k];
            out.push(#{ name: k, table: k, kind: "zone_comp", tree: s.populate, sub: s,
                        link: #{ child: "block_id", parent: "id" }, single: true });
        }
        return out;
    }
    if g.kind == "media_link" {
        out.push(#{ name: "file", table: "file", kind: "file", tree: #{}, sub: g.sub,
                    link: #{ child: "id", parent: "file_id" }, single: true });
        return out;
    }
    for name in g.tree.keys() {
        let s = g.tree[name];
        let a = s.attr;
        switch a.kind {
            "component" => out.push(#{ name: name, table: a.table, kind: "comp", tree: s.populate, sub: s,
                                       link: #{ child: a.column, parent: "id" }, single: true }),
            "repeatable" => out.push(#{ name: name, table: a.table, kind: "comp", tree: s.populate, sub: s,
                                        link: #{ child: a.column, parent: "id" }, single: false }),
            "media" => if a.multiple {
                out.push(#{ name: name, table: "product_image", kind: "media_link", tree: #{}, sub: s,
                            link: #{ child: a.column, parent: "id" }, single: false });
            } else {
                out.push(#{ name: name, table: "file", kind: "file", tree: #{}, sub: s,
                            link: #{ child: "id", parent: a.column }, single: true });
            },
            "dynamiczone" => out.push(#{ name: name, table: "block", kind: "block", tree: #{}, sub: s, on: s.on,
                                         link: #{ child: a.column, parent: "id" }, single: false }),
            "localizations" => out.push(#{ name: name, table: g.table, kind: "doc", tree: s.populate, sub: s,
                                           link: #{ child: "document_id", parent: "document_id" }, single: false,
                                           localizations: true }),
            "relation" => out.push(relation_spec(name, s, a)),
            _ => ()
        }
    }
    out
}

// The read of one populated relation (`a` from relations_with, `s` its populate subtree). The
// target rows are picked by document, locale (targets with locales) and version (the request's
// status on draft & publish targets, next_level); a link table is read first, in its order, and
// each link row then stands for its target (kind rel_link).
fn relation_spec(name, s, a) {
    let none = #{ fields: (), where: (), order: (), populate: #{} };
    switch a.via {
        "column" => #{ name: name, table: a.target, kind: "doc", tree: s.populate, sub: s, single: true,
                       link: link_cols(with_locale(a.target, [["document_id", a.column]])) },
        "inverse" => #{ name: name, table: a.target, kind: "doc", tree: s.populate, sub: s, single: false,
                        link: link_cols(with_locale(a.target, [[a.target_column, "document_id"]])),
                        order: [[a.position_column, "asc"], ["id", "asc"]] },
        "link" => #{ name: name, table: a.link, kind: "rel_link", tree: #{}, sub: none, single: false,
                     link: #{ child: a.parent_column, parent: "id" }, order: [["position", "asc"], ["id", "asc"]],
                     target: #{ table: a.target, tree: s.populate, sub: s,
                                link: link_cols(with_locale(a.target, [["document_id", a.target_column]])) } },
        // category.articles: the links of the request's version (a link's is_list_row is its
        // article row's), in the category's order.
        "inverse_link" => #{ name: name, table: a.link, kind: "rel_link", tree: #{}, sub: none, single: false,
                             link: #{ child: [a.target_column, "locale"], parent: ["document_id", "locale"] },
                             version: true, order: [[a.position_column, "asc"], ["id", "asc"]],
                             target: #{ table: a.target, tree: s.populate, sub: s,
                                        link: #{ child: "id", parent: a.link_column } } },
        _ => throw `populate: unknown relation kind ${a.via}`
    }
}

// [[child column, parent column], …] → #{ child, parent }: one column each, or lists.
fn link_cols(pairs) {
    if pairs.len() == 1 { return #{ child: pairs[0][0], parent: pairs[0][1] }; }
    #{ child: pairs.map(|p| p[0]), parent: pairs.map(|p| p[1]) }
}

// The key a row has on `cols` (one column or a list): text, or () when a part is missing.
fn link_key(row, cols) {
    if type_of(cols) != "array" {
        let v = row[cols];
        return if v == () { () } else { v.to_string() };
    }
    let s = "";
    for c in cols {
        let v = row[c];
        if v == () { return (); }
        s += v.to_string() + "|";
    }
    s
}
fn col_list(cols) { if type_of(cols) == "array" { cols } else { [cols] } }

// The reads one request makes for a populate tree, as [[level, table], …]: one per table per
// level, never per row (scenario read-plan-budget).
fn read_plan(t, tree) {
    let out = [[0, t]];
    let groups = [#{ table: t, kind: "doc", tree: tree, on: () }];
    let level = 0;
    while groups.len() > 0 && level < 12 {
        level += 1;
        let next = [];
        let seen = [];
        for g in groups {
            for s in child_specs(g) {
                let key = if s.order != () && s.sub.order == () { s.table + "|" + json_text(s.order) } else { s.table };
                if !seen.contains(key) { seen.push(key); out.push([level, s.table]); }
                next.push(s);
            }
        }
        groups = next;
    }
    out
}

// The strapi_rows args of one read.
fn read_args(table, where_node, locale, status, order, limit, offset, count) {
    #{ type: table,
       where: if where_node == () { "" } else { json_text(where_node) },
       locale: if locale == () || locale == "*" { "" } else { locale },
       status: if status == () { "" } else { status },
       order: if order == () { "" } else { json_text(order) },
       limit: if limit == () { "" } else { limit.to_string() },
       offset: if offset == () { "" } else { offset.to_string() },
       count: if count { "1" } else { "" } }
}
// A list as JSON text (to_json works on maps: wrap, then cut `{"v":` and `}` off).
fn json_text(v) {
    let s = #{ v: v }.to_json();
    s.sub_string(5, s.len() - 6)
}

// Whether a request's reads go to strapi_rows as one `batch` statement: a populate level's reads
// (conditions in `where` only), when there are several. The root read (locale, status, paging,
// count) goes alone.
fn batchable(reads) {
    if reads.len() < 2 || reads.len() > 50 { return false; }
    for a in reads {
        if a.locale != "" || a.status != "" || a.limit != "" || a.count != "" { return false; }
    }
    true
}
fn batch_args(reads) { #{ batch: json_text(reads.map(|a| #{ type: a.type, "where": a["where"], order: a.order })) } }
// The one row of a batch read → per read, its records (as one read's, `doc` already parsed).
fn unbatch(records) {
    let lists = parse_json(`{"v":${records[0].doc}}`).v;
    lists.map(|l| {
        let out = [];
        for i in 0..l.len() { out.push(#{ pos: i, total: (), doc: l[i] }); }
        out
    })
}

// Rows of one strapi_rows read, in order, parsed.
fn parse_rows(records) {
    let rows = [];
    for r in records { rows.push(#{ pos: r.pos, total: r.total, doc: if type_of(r.doc) == "string" { parse_json(r.doc) } else { r.doc } }); }
    rows.sort(|a, b| a.pos - b.pos);
    rows.map(|r| r.doc)
}
fn total_of(records) {
    if records.len() == 0 { return 0; }
    let t = records[0].total;
    if t == () { 0 } else { t }
}

// ---------------------------------------------------------------- a request as a run of reads

// A request runs as: start → (the action reads run.reads, resume with the rows)* → run.out.
// run.out = #{ status, body }.

fn find_start(t, single, plan, one_document) {
    let root = #{ table: t, kind: "doc", tree: plan.populate, sub: #{ fields: plan.select }, on: (),
                  single: false, rows: [] };
    let where_node = plan.where;
    if one_document != () {
        let c = ["cmp", "document_id", "eq", one_document];
        where_node = if where_node == () { ["and", [c]] } else { ["and", [where_node, c]] };
    }
    let limit = (); let offset = ();
    if single || one_document != () {
        limit = 1; offset = 0;
    } else if plan.paging.mode == "page" {
        limit = plan.paging.size; offset = (plan.paging.page - 1) * plan.paging.size;
    } else {
        limit = plan.paging.limit; offset = plan.paging.start;
    }
    let count = !single && one_document == () && plan.count;
    let a = read_args(t, where_node, plan.locale, plan.status, plan.order, limit, offset, count);
    #{ phase: "root", plan: plan, single: single, one: one_document != (), root_args: a,
       levels: [[root]], reads: [a], pending: [], total: 0, out: () }
}

fn resume(run, results) {
    if run.phase == "root" {
        let recs = results[0];
        let root = run.levels[0][0];
        root.rows = parse_rows(recs);
        run.levels[0][0] = root;
        run.total = total_of(recs);
        if (run.single || run.one) && root.rows.len() == 0 {
            run.reads = [];
            run.out = #{ status: 404, body: body_of(not_found()) };
            return run;
        }
        // A page past the end: one more read for the total.
        if !run.single && !run.one && run.plan.count && recs.len() == 0 && run.root_args.offset != "0" && run.root_args.offset != "" {
            let a = run.root_args;
            a.limit = "1"; a.offset = "0";
            run.phase = "count";
            run.reads = [a];
            return run;
        }
        return next_level(run);
    }
    if run.phase == "count" {
        run.total = total_of(results[0]);
        return next_level(run);
    }
    // phase "level": the reads of the newest level's specs.
    let lv = run.levels.len() - 1;
    let groups = run.levels[lv];
    for i in 0..run.pending.len() {
        let rows = parse_rows(results[i]);
        for gi in run.pending[i] {
            let g = groups[gi];
            let mine = [];
            for r in rows {
                let k = link_key(r, g.link.child);
                if k != () && k in g.ids { mine.push(r); }
            }
            g.rows = mine;
            groups[gi] = g;
        }
    }
    run.levels[lv] = groups;
    next_level(run)
}

// Plans the next level's reads from the newest level's rows, or finishes.
fn next_level(run) {
    let lv = run.levels.len() - 1;
    let groups = run.levels[lv];
    let next = [];
    // The version every draft & publish row below the root is read in (a write's answer has no
    // rel_status: its status).
    let status = if run.plan.rel_status != () { run.plan.rel_status } else { run.plan.status };
    for gi in 0..groups.len() {
        let g = groups[gi];
        if g.rows.len() == 0 { continue; }
        for s in child_specs(g) {
            let ids = #{};
            let pcols = col_list(s.link.parent);
            let parts = pcols.map(|c| #{});
            for r in g.rows {
                let k = link_key(r, s.link.parent);
                if k == () { continue; }
                ids[k] = true;
                for i in 0..pcols.len() { parts[i][r[pcols[i]].to_string()] = true; }
            }
            s.parent = gi;
            s.ids = ids;
            s.parts = parts;
            s.rows = [];
            s.status = if s.kind == "doc" && content::has_draft_and_publish(s.table) { status } else { () };
            next.push(s);
        }
    }
    if next.len() == 0 || lv >= 12 {
        run.reads = [];
        run.out = assemble(run);
        return run;
    }
    // One read per table, unless a spec filters or sorts its own rows.
    let reads = [];
    let pending = [];
    let by_table = #{};
    for i in 0..next.len() {
        let s = next[i];
        if s.ids.keys().len() == 0 { continue; }
        // One `in` per key column (a superset when there are two; resume keeps the exact pairs).
        let ccols = col_list(s.link.child);
        let parts = [];
        for ci in 0..ccols.len() { parts.push(["cmp", ccols[ci], "in", s.parts[ci].keys()]); }
        if s.sub.where != () { parts.push(s.sub.where); }
        if s.status != () { parts.push(["cmp", "published_at", "null", s.status == "draft"]); }
        if s.version == true { parts.push(["cmp", "is_list_row", "eq", if status == "draft" { "true" } else { "false" }]); }
        let node = if parts.len() == 1 { parts[0] } else { ["and", parts] };
        let own = s.sub.where != () || s.sub.order != ();
        let order = if s.sub.order != () { s.sub.order } else { s.order };
        let key = if own { s.table + "#" + i } else if s.order != () { s.table + "|" + json_text(s.order) } else { s.table };
        if key in by_table {
            let j = by_table[key];
            reads[j].nodes.push(node);
            pending[j].push(i);
        } else {
            by_table[key] = reads.len();
            reads.push(#{ table: s.table, nodes: [node], order: order });
            pending.push([i]);
        }
    }
    run.levels.push(next);
    run.pending = pending;
    run.phase = "level";
    run.reads = reads.map(|r| {
        let positional = content::is_component(r.table) || r.table == "block" || r.table == "product_image";
        let order = if r.order != () { r.order } else if positional { [["position", "asc"], ["id", "asc"]] } else { [["id", "asc"]] };
        read_args(r.table, if r.nodes.len() == 1 { r.nodes[0] } else { ["or", r.nodes] }, (), (), order, (), (), false)
    });
    if run.reads.len() == 0 {
        // Every spec had no parent keys: nothing more to read.
        run.reads = [];
        run.out = assemble(run);
    }
    run
}

// ---------------------------------------------------------------- shaping

fn json_value(text) {
    if text == () || type_of(text) != "string" { return text; }
    let v = ();
    try { v = parse_json(`{"v":${text}}`).v; } catch { v = text; }
    v
}

// A Blocks field as Strapi sends it. An image block's `image` is the file object as Strapi's
// Blocks editor stores it: without the media library's `id`, `documentId`, `focalPoint` and
// `publishedAt`. Ours keep `id` in the stored block, because the admin finds a block's file by it
// (file_usage_flat, the save check in lib/content.rhai), so the API leaves those keys out here.
fn blocks_value(text) {
    let v = json_value(text);
    if type_of(v) != "array" { return v; }
    let out = [];
    for b in v {
        if type_of(b) == "map" && b["type"] == "image" && type_of(b["image"]) == "map" {
            let img = b["image"];
            for k in ["id", "documentId", "focalPoint", "publishedAt"] { img.remove(k); }
            b["image"] = img;
        }
        out.push(b);
    }
    out
}

// How a group's rows are shaped, worked out once per group: the columns to send as
// [column, Strapi name, parse as JSON], the populated relations' empty values, the zone uid.
fn shape_plan(g) {
    let t = g.table;
    let fields = if g.sub == () { () } else { g.sub.fields };
    let p = #{ kind: g.kind, fields: fields, cols: [], empty: [], uid: () };
    if g.kind == "file" || g.kind == "block" || g.kind == "media_link" || g.kind == "rel_link" { return p; }
    let list = if content::is_type(t) { content::fields(t) } else { content::component_fields(t) };
    for f in list {
        if f.kind == "media" || f.kind == "relation" { continue; }
        if fields != () && !fields.contains(f.name) { continue; }
        p.cols.push([f.name, api_name(t, f.name), if f.kind == "blocks" || f.kind == "json" { f.kind } else { "" }]);
    }
    if g.kind == "doc" {
        for c in ["created_at", "updated_at", "published_at"] {
            if fields == () || fields.contains(c) { p.cols.push([c, api_name(t, c), ""]); }
        }
        if content::is_localized(t) && (fields == () || fields.contains("locale")) { p.cols.push(["locale", "locale", ""]); }
    }
    if g.kind == "zone_comp" { p.uid = component_uid(t); }
    // A populated relation starts as null / []; its read (when the row has keys) fills it.
    if g.tree != () {
        for name in g.tree.keys() {
            let a = g.tree[name].attr;
            if a.kind == "relation" { p.empty.push([name, a.multiple]); }
        }
    }
    p
}

// Strapi's file object of a `file` row (lib/media.rhai strapi_file: full public addresses),
// narrowed to `fields` (Strapi names; id and documentId always) when given.
fn file_doc(row, fields) {
    let f = media::strapi_file(row);
    if fields == () { return f; }
    let out = #{ id: f.id, documentId: f.documentId };
    for k in fields { out[k] = f[k]; }
    out
}

// One row as Strapi sends it, before its populated attributes.
fn shape(p, row) {
    if p.kind == "file" { return file_doc(row, p.fields); }
    let out = if p.kind == "doc" { #{ id: row.id, documentId: row.document_id } } else { #{ id: doc_id(row.id) } };
    for c in p.cols {
        out[c[1]] = if c[2] == "blocks" { blocks_value(row[c[0]]) }
                    else if c[2] == "json" { json_value(row[c[0]]) }
                    else { row[c[0]] };
    }
    if p.uid != () { out.__component = p.uid; }
    for e in p.empty { out[e[0]] = if e[1] { [] } else { () }; }
    out
}

// Builds the answer bottom-up: each level's docs, then their parents'.
fn assemble(run) {
    let levels = run.levels;
    let docs = [];          // docs[level][group] = [doc per row]
    for lv in 0..levels.len() { docs.push([]); }
    let lv = levels.len() - 1;
    while lv >= 0 {
        let groups = levels[lv];
        let built = [];
        // Children of this level's groups: by parent group, the child group indexes.
        let kids = #{};
        if lv + 1 < levels.len() {
            let cg = levels[lv + 1];
            for ci in 0..cg.len() {
                let k = cg[ci].parent.to_string();
                if k in kids { kids[k].push(ci); } else { kids[k] = [ci]; }
            }
        }
        for gi in 0..groups.len() {
            let g = groups[gi];
            let mine = kids[gi.to_string()];
            // Child docs by link key, per child group.
            let by = [];
            if mine != () {
                for ci in mine {
                    let c = levels[lv + 1][ci];
                    let m = #{};
                    let cd = docs[lv + 1][ci];
                    for ri in 0..c.rows.len() {
                        let ks = link_key(c.rows[ri], c.link.child);
                        if ks == () { continue; }
                        let item = #{ doc: cd[ri], locale: c.rows[ri].locale, rank: ri };
                        if ks in m { m[ks].push(item); } else { m[ks] = [item]; }
                    }
                    by.push(#{ spec: c, map: m });
                }
            }
            let out = [];
            let sp = shape_plan(g);
            // A link row's target sorted by the populate's own `sort`: its rank in the target read.
            let ranked = g.kind == "rel_link" && g.target.sub.order != ();
            for row in g.rows {
                if g.kind == "block" || g.kind == "media_link" || g.kind == "rel_link" {
                    // A zone item is its component's row; an image of a list is its file; a link
                    // is its target entry (none when the target isn't read: not published, filtered).
                    let found = ();
                    for b in by {
                        let pk = link_key(row, b.spec.link.parent);
                        let hit = if pk == () { () } else { b.map[pk] };
                        if hit != () && hit.len() > 0 {
                            found = hit[0].doc;
                            if ranked && found != () { found.__rank = hit[0].rank; }
                        }
                    }
                    out.push(found);
                    continue;
                }
                let d = shape(sp, row);
                for b in by {
                    let pk = link_key(row, b.spec.link.parent);
                    let hit = if pk == () { () } else { b.map[pk] };
                    let items = [];
                    if hit != () {
                        for h in hit {
                            if b.spec.localizations == true && h.locale == row.locale { continue; }
                            if h.doc != () { items.push(h.doc); }
                        }
                    }
                    if b.spec.kind == "rel_link" && b.spec.target.sub.order != () {
                        items.sort(|x, y| x.__rank - y.__rank);
                        items = items.map(|x| { x.remove("__rank"); x });
                    }
                    d[b.spec.name] = if b.spec.single { if items.len() > 0 { items[0] } else { () } } else { items };
                }
                // Populated attributes with no child group at all (no keys to read): empty.
                if g.tree != () {
                    for name in g.tree.keys() {
                        if name in d { continue; }
                        let s = g.tree[name];
                        let a = s.attr;
                        if a.kind == "component" || (a.kind == "media" && !a.multiple) { d[name] = (); }
                        else if a.kind != "relation" { d[name] = []; }
                    }
                }
                out.push(d);
            }
            built.push(out);
        }
        docs[lv] = built;
        lv -= 1;
    }
    let data = docs[0][0];
    if run.single || run.one { return #{ status: 200, body: #{ data: data[0], meta: #{} } }; }
    #{ status: 200, body: #{ data: data, meta: #{ pagination: pagination_meta(run.plan, run.total) } } }
}

fn pagination_meta(plan, total) {
    let pg = plan.paging;
    if pg.mode == "offset" {
        if !plan.count { return #{ start: pg.start, limit: pg.limit }; }
        return #{ start: pg.start, limit: pg.limit, total: total };
    }
    if !plan.count { return #{ page: pg.page, pageSize: pg.size }; }
    let pages = if total == 0 { 0 } else { (total + pg.size - 1) / pg.size };
    #{ page: pg.page, pageSize: pg.size, pageCount: pages, total: total }
}

// ---------------------------------------------------------------- the entry points

// GET /api/{plural} and GET /api/{plural}/{documentId}. `ctx`: #{ token, now, public_drafts,
// default_locale }. Returns a run; `run.out` set means done.
fn start(op, args, bearer, ctx) {
    let r = route(args.plural);
    let done = |status, e| #{ reads: [], out: #{ status: status, body: body_of(e) } };
    if r == () { return done.call(404, not_found()); }
    let t = r.table;
    let who = caller(ctx.token, bearer, ctx.now);
    if who.error != () { return done.call(401, who.error); }
    // A route the type doesn't have (findOne on a single type) is 404 before the rights.
    if op == "find_one" && r.single { return done.call(404, not_found()); }
    if !allowed(who, t, op) { return done.call(403, forbidden()); }
    let p = plan(t, args, #{ default_locale: ctx.default_locale, public_drafts: ctx.public_drafts, caller: who });
    if p.error != () { return done.call(p.error.status, p.error); }
    let run = find_start(t, r.single, p, if op == "find_one" { args.documentId.to_string() } else { () });
    run.caller = who;
    run
}

// POST, PUT and DELETE: the route and the caller's right, before any read or write.
// Returns #{ out } (refused) or #{ table, single, caller }.
fn write_gate(op, args, bearer, token, now) {
    let done = |status, e| #{ out: #{ status: status, body: body_of(e) } };
    let r = route(args.plural);
    if r == () { return done.call(404, not_found()); }
    // Collections take a documentId on PUT and DELETE, single types none; POST is collections only.
    let has_id = args.documentId != () && args.documentId != "";
    if op == "create" && r.single { return done.call(404, not_found()); }
    if op != "create" && r.single == has_id { return done.call(404, not_found()); }
    let who = caller(token, bearer, now);
    if who.error != () { return done.call(401, who.error); }
    if !allowed(who, r.table, op) { return done.call(403, forbidden()); }
    #{ table: r.table, single: r.single, caller: who }
}

// `data` of a write as columns (writes.md, round 3: scalar fields only), or #{ error }.
// Unknown keys and system attributes are 400 Invalid key; components, zones, relations and
// media are 400 too, with details.reason (ours) until contrapi writes them.
fn input(t, data) {
    if data == () || type_of(data) != "map" {
        return #{ error: error_of(400, "ValidationError", "Missing \"data\" payload in the request body", #{}) };
    }
    let a = attrs(t);
    let rec = #{};
    for k in data.keys() {
        let x = a[k];
        if x == () {
            return #{ error: error_of(400, "ValidationError", `Invalid key ${k}`, #{ key: k, path: k, source: "body" }) };
        }
        let v = data[k];
        if x.kind == "scalar" {
            rec[x.column] = v;
        } else if x.kind == "blocks" || x.kind == "json" {
            rec[x.column] = if v == () || type_of(v) == "string" { v } else { json_text(v) };
        } else {
            return #{ error: error_of(400, "ValidationError", `Invalid key ${k}`,
                #{ key: k, path: k, source: "body", reason: "not supported by contrapi yet" }) };
        }
    }
    #{ record: rec }
}

// A hook's or the publish check's refusal, as Strapi's 400 body (the text without Rhai's
// "Runtime error:" prefix and position).
fn refusal_body(e) {
    let m = if type_of(e) == "map" && e.message != () { e.message } else { e.to_string() };
    let s = m.to_string();
    if s.starts_with("Runtime error: ") { s = s.sub_string(15); }
    for marker in [" (line ", " (hook_refused"] {
        let i = s.index_of(marker);
        if i > 0 { s = s.sub_string(0, i); }
    }
    body_of(error_of(400, "ValidationError", s, #{}))
}

// The locale a write goes to: the `locale` parameter, else the default; () on types without.
fn write_locale(t, args, default_locale) {
    if !content::is_localized(t) { return (); }
    if args.locale != () && args.locale != "" && args.locale != "*" { args.locale.to_string() } else { default_locale }
}

// The checks and writes of POST (`op` "create") and PUT ("update") (writes.md), for the caller's
// token (write_gate has checked the route and the create/update right). Answers
// #{ out: #{ status, body } } when refused before anything is written, else
// #{ document_id, locale, status } of the version to answer with. A publish problem found after
// the draft's write throws, so the caller's atomic block rolls the draft back too.
// Publishing (`status=published` on a draft & publish type) needs its own right (full-access, or
// "<type>.publish" on a custom token) and, as publish_entries, the entry in its workflow's
// required review stage (chunk 12); both are checked before any write.
// `h`: content::walk_tables(), content::review_tables(), history_version.
fn write_entry(h, t, op, single, args, caller, now, days, default_locale) {
    let refuse = |status, e| #{ out: #{ status: status, body: body_of(e) } };
    let inp = input(t, args.data);
    if inp.error != () { return refuse.call(400, inp.error); }
    let locale = write_locale(t, args, default_locale);
    let dp = content::has_draft_and_publish(t);
    let publish = args.status == "published" && dp;
    if publish && !allowed(caller, t, "publish") { return refuse.call(403, forbidden()); }
    // The document: the path's, a single type's own (any locale), or a new one.
    let doc = ();
    let row = ();
    if op == "update" {
        if single {
            let any = h[t].limit(1).first();
            doc = if any == () { () } else { any.document_id };
        } else {
            doc = args.documentId;
        }
        if doc != () {
            row = if dp { content::draft_row(h[t], t, doc, locale) } else { content::version_query(h[t], t, doc, locale).first() };
            if row == () && !single && h[t].where("document_id", doc).count() == 0 {
                return refuse.call(404, not_found());
            }
        }
    }
    if publish {
        // Chunk 12: publish only from the workflow's required stage (a new entry is in the first).
        let st = content::review_state(h, t, if doc == () { "" } else { doc }, locale);
        if !st.ready_to_publish {
            return refuse.call(400, error_of(400, "ValidationError",
                `This entry must be in the "${st.required_stage.name}" stage before it is published`, #{}));
        }
    }
    let id = ();
    if row == () {
        let rec = inp.record;
        rec.locale = locale;
        if doc != () { rec.document_id = doc; }
        id = h[t].insert(rec);
    } else {
        id = row.id;
        if inp.record.keys().len() > 0 { h[t].patch(id, inp.record); }
    }
    let draft = h[t].get(id);
    if publish {
        let p = content::publish_problem(h, t, draft);
        if p != () { throw p; }
        content::publish_draft(h, t, draft, (), #{ author: (), days: days, now: now, restored_from: () });
    }
    #{ document_id: draft.document_id, locale: locale, status: if publish { "published" } else { "draft" } }
}

// What a write answers: the document read back as GET /api/{plural}/{documentId} would (its
// status: published after `status=published`, else the draft), as a run of reads.
fn answer_start(t, document_id, locale, status, caller) {
    let p = #{ type: t, single: false, locale: locale, where: (), order: [["id", "asc"]], select: (),
               populate: #{}, preset: false, count: false, paging: #{ mode: "page", page: 1, size: 1 },
               status: if content::has_draft_and_publish(t) { status } else { () } };
    let run = find_start(t, false, p, document_id);
    run.caller = caller;
    run
}

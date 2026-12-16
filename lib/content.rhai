// Content types the Content Manager edits, what each one supports, and who may change entries.
// One list, so an action that takes a type from a client can't reach any other table.

fn types() {
    ["article", "blog_page", "category", "faq", "global", "logo",
     "page", "plan", "product_page", "product", "redirection", "testimonial"]
}

// Types whose entries exist once per locale. logo and redirection keep locale NULL.
fn localized() {
    ["article", "blog_page", "category", "faq", "global",
     "page", "plan", "product_page", "product", "testimonial"]
}

fn is_type(t) { types().contains(t) }
fn is_localized(t) { localized().contains(t) }

// Who may change (delete; edit in chunk 02) which entries, as Strapi's default roles do:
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

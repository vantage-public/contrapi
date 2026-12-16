// Content types the Content Manager edits, and what each one supports.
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

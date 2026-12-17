// Releases (chunk 14): the rules of the `release` and `release_action` tables (their hooks call
// these), readiness worked out when read (nothing stored that a draft save would have to
// refresh), the run order, and the words the run and the screens use. Publishing itself is
// lib/content.rhai's (publish_draft, unpublish_version, publish_problem, stage_problem), the same
// functions publish_entries and unpublish_entries use. Helpers can't call table(): `h` is a map
// of table handles (release_tables() plus what each function names).
// Spec: agents/chunks/14-releases/notes/ (model.md, release-run.md, entries.md, rights.md)

import "content" as content;

// The tables a release action body reads: every content and component table, the review tables
// (the stage required to publish, chunk 12), history (chunk 13) and the two release tables.
fn release_tables() {
    content::walk_tables() + content::review_tables() + ["history_version", "release", "release_action"]
}

// A release holds at most this many entries (Q8): one run publishes them all in one transaction.
fn max_entries() { 100 }

fn states() { ["planned", "done", "partial", "failed"] }
fn modes() { ["all_or_nothing", "allow_partial"] }

// ---------------------------------------------------------------- release rows

// The `normalise` hook of `release`: stamps (as on the content tables) and a trimmed name.
fn normalise(record, stored, op, session, now) {
    let user_id = if session != () { session.user_id } else { () };
    if record.name != () {
        let n = record.name.to_string();
        n.trim();
        record.name = n;
    }
    if op == "insert" {
        if record.state == () { record.state = "planned"; }
        if record.release_mode == () { record.release_mode = "all_or_nothing"; }
        if record.epoch == () { record.epoch = 0; }
        if record.created_at == () { record.created_at = now; }
        if user_id != () && record.created_by_id == () { record.created_by_id = user_id; }
        record.updated_at = now;
        if user_id != () { record.updated_by_id = user_id; }
        return record;
    }
    record.updated_at = now;
    if user_id != () { record.updated_by_id = user_id; }
    record
}

// Columns a frozen release may still have written: the stamps (and nothing else).
fn stamp_columns() { ["updated_at", "updated_by_id", "created_at", "created_by_id"] }

// The `validate` hook of `release`: the refusal, or (). `h`: `release`.
fn validate(h, record, stored, op, session) {
    let desktop = content::is_desktop(session);
    let name = if record.name == () { "" } else { record.name.to_string() };
    if name == "" { return "Give the release a name"; }
    if name.len() > 255 { return "A release name can have at most 255 characters"; }
    if !states().contains(record.state) { return "Unknown release state"; }
    if !modes().contains(record.release_mode) { return "Pick a release mode"; }
    // Frozen once run: no change but the stamps. The desktop admin passes this state lock (06 Q4,
    // agents/README.md: the desktop is never restricted).
    if op != "insert" && stored.state != "planned" && !desktop {
        for k in record.keys() {
            if stamp_columns().contains(k) || k == "id" { continue; }
            if !same_value(record[k], stored[k]) { return "This release has already run and can't be changed"; }
        }
    }
    // A new release starts planned; only the run (or the desktop) freezes it.
    if op == "insert" && record.state != "planned" && !desktop { return "A new release starts planned"; }
    // The name is unique among planned releases (a frozen one may share it).
    if record.state == "planned" {
        for r in h.release.where("name", name).where("state", "planned").list() {
            if op == "insert" || !content::same_id(r.id, stored.id) {
                return `A planned release is already called "${name}"`;
            }
        }
    }
    ()
}

fn same_value(a, b) {
    if a == () || b == () { return a == () && b == (); }
    a.to_string() == b.to_string()
}

// The `before_delete` hook of `release`: a frozen release stays as a record, except on the desktop.
fn delete_refusal(row, session) {
    if row.state != "planned" && !content::is_desktop(session) { return "This release has already run and stays as a record"; }
    ()
}

// ---------------------------------------------------------------- release entries

fn action_types() { ["publish", "unpublish"] }

// The `validate` hook of `release_action`: the refusal, or (). `h`: `release`, `release_action`,
// `locale`.
fn action_validate(h, record, stored, op, session) {
    let desktop = content::is_desktop(session);
    if !action_types().contains(record.type) { return "Pick Publish or Unpublish"; }
    let t = record.entry_type;
    if !content::is_type(t) { return "Unknown content type"; }
    if !content::has_draft_and_publish(t) { return content::type_name(t) + " has no draft & publish"; }
    if record.document_id == () || record.document_id == "" { return "Pick the entry"; }
    if content::is_localized(t) {
        if record.locale == () || record.locale == "" { return "Name the entry's locale"; }
        if !content::is_locale(h, record.locale) { return content::unknown_locale(record.locale); }
    } else if record.locale != () && record.locale != "" {
        return content::type_name(t) + " has no locales";
    }
    let rel = h.release.get(record.release_id);
    if rel == () { return "This release no longer exists"; }
    if op != "insert" {
        if !content::same_id(record.release_id, stored.release_id) || record.entry_type != stored.entry_type
            || record.document_id != stored.document_id || record.locale != stored.locale {
            return "An entry of a release can't move; remove it and add it again";
        }
    }
    // Planned releases only; the run writes the outcomes while the release is still planned, and
    // the desktop admin passes (a state lock).
    if rel.state != "planned" && !desktop { return "This release has already run"; }
    if op == "insert" {
        let q = h.release_action.where("release_id", record.release_id).where("entry_type", t)
            .where("document_id", record.document_id);
        q = if record.locale == () { q.where("locale", "is", null()) } else { q.where("locale", record.locale) };
        if q.count() > 0 { return "This entry is already in the release"; }
        if h.release_action.where("release_id", record.release_id).count() >= max_entries() {
            return `A release holds at most ${max_entries()} entries`;
        }
    }
    ()
}

// `release_action`'s before_delete: only while the release is planned (desktop passes).
fn action_delete_refusal(h, row, session) {
    if content::is_desktop(session) { return (); }
    let rel = h.release.get(row.release_id);
    if rel != () && rel.state != "planned" { return "This release has already run"; }
    ()
}

// ---------------------------------------------------------------- readiness, read-time

// One entry's readiness: #{ ready, problem, gone, draft }. A publish is ready when its draft
// breaks no rule as published (content::publish_problem) and, off the desktop, is in its
// workflow's required stage (chunk 12); an unpublish is always ready; an entry deleted since is
// "This entry no longer exists". `h`: release_tables().
fn entry_state(h, a, desktop) {
    let t = a.entry_type;
    if !content::is_type(t) { return #{ ready: false, problem: "Unknown content type", gone: true, draft: () }; }
    let draft = content::draft_row(h[t], t, a.document_id, a.locale);
    if draft == () { return #{ ready: false, problem: "This entry no longer exists", gone: true, draft: () }; }
    if a.type == "unpublish" { return #{ ready: true, problem: (), gone: false, draft: draft }; }
    if !desktop {
        let stage = content::stage_problem(h, t, draft);
        if stage != () { return #{ ready: false, problem: content::capitalised(stage), gone: false, draft: draft }; }
    }
    // ready_problem: publish_problem without re-parsing rich text and JSON, which the hooks
    // checked on every save and check again on the publish write (a run that hits one records it).
    let p = content::ready_problem(h, t, draft);
    #{ ready: p == (), problem: p, gone: false, draft: draft }
}

// Strapi's rule: empty without entries; "Require every entry to be ready" is blocked by any
// entry not ready, "Release all ready entries" only when none is ready.
fn readiness(mode, total, ready) {
    if total == 0 { return "empty"; }
    if mode == "allow_partial" { if ready == 0 { "blocked" } else { "ready" } }
    else if ready < total { "blocked" } else { "ready" }
}

// The actions of a release in run order: content types in content::types() order, publishes
// before unpublishes within a type, then in the order added (id). Relation-dependency order
// arrives with chunk 03 (paused): no relation can make the order matter yet.
fn run_order(actions) {
    let order = content::types();
    let keyed = actions.map(|a| {
        let ti = order.index_of(a.entry_type);
        #{ k: ti * 2 + (if a.type == "publish" { 0 } else { 1 }), id: a.id, a: a }
    });
    keyed.sort(|x, y| if x.k != y.k { x.k - y.k } else { as_int(x.id) - as_int(y.id) });
    keyed.map(|x| x.a)
}
fn as_int(v) { if type_of(v) == "string" { parse_int(v) } else { v } }

// "Launch (English (en)): Description is required": an entry's problem named for a whole-release
// refusal (as check_publish / pair_problem name one of several entries).
fn entry_problem(h, a, title, problem) {
    let label = if title == () || title == "" { "Untitled" } else { title };
    if a.locale != () { label += " (" + content::locale_name(h, a.locale) + ")"; }
    label + ": " + problem
}

// The language rule refusal for an entry of a release, or (): the same rights and words as
// publishing by hand (09: may_publish_locale).
fn locale_refusal(h, session, locale) {
    if content::may_publish_locale(session, locale) { return (); }
    if locale == () { "You may not publish entries" } else { "You may not publish entries in " + content::locale_name(h, locale) }
}

// A thrown error as the sentence a person reads: the message without Vantage's "(refused by …)"
// tail and without a Rhai position.
fn error_text(e) {
    let s = if type_of(e) == "map" && e.message != () { e.message.to_string() } else { e.to_string() };
    for tail in [" (refused by", " (hook_refused:", " (forbidden:"] {
        let i = s.index_of(tail);
        if i > 0 { s = s.sub_string(0, i); }
    }
    let j = s.index_of(" (line ");
    if j > 0 { s = s.sub_string(0, j); }
    for head in ["Runtime error: ", "write failed: "] {
        if s.starts_with(head) { s = s.sub_string(head.len()); }
    }
    s
}

// The run's answer, in Strapi's words.
fn run_message(state, released, total, skipped, first_error) {
    if state == "done" { return "Release was published successfully."; }
    if state == "partial" { return `Released ${released} of ${total} entries, ${skipped} skipped`; }
    if first_error == () { "Nothing was released" } else { "Nothing was released: " + first_error }
}

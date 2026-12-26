// tests/admin_probe.mjs <api-url> [--signed-out-only]
// The `admin` API as the web admin uses it, against tests/seed.sql: refusals before sign-in, a
// refused wrong password, a real sign-in, the seeded list counts, the edit view's writes and
// refusals (chunk 02), component writes and refusals (chunk 04), dynamic-zone writes and
// refusals (chunk 05), publish / unpublish / discard and their refusals (chunk 06), locales,
// translations and their refusals (chunk 07), sign-out ending the token.
// The admin to sign in as comes from the environment (CI_ADMIN_EMAIL, CI_ADMIN_PASSWORD), never
// from the command line. --signed-out-only runs the checks that need no password (a local run
// against the desktop's API); without it a missing password fails the probe.
import { connect, abort, check, ok, refused, equal, done, rows, signOutAndCheck } from "./probe.mjs";

const api = process.argv[2] ?? abort("usage: node tests/admin_probe.mjs <api-url> [--signed-out-only]");
const signedOutOnly = process.argv.includes("--signed-out-only");
const email = process.env.CI_ADMIN_EMAIL;
const password = process.env.CI_ADMIN_PASSWORD;
// A throwaway author with the same password (chunk 06: authors may not publish). Chunk 09: the
// other throwaway people (tests/probe_people.sql) share its domain: ci-<role>@….
const authorEmail = process.env.CI_AUTHOR_EMAIL;
if (!signedOutOnly && (!email || !password || !authorEmail)) abort("CI_ADMIN_EMAIL, CI_ADMIN_PASSWORD and CI_AUTHOR_EMAIL must be set");

// Seeded list counts (tests/seed.sql): rows the list shows (`is_list_row`: the draft row on
// draft & publish types, every row on the others) per entity and locale; `null` for the types
// without locales (logo, redirection). Checked against the seed in SQL. list-view.md names
// article en 3, testimonial fr 0, category en 9.
// Chunk 12: a review stage's id by its name (the seeded Default workflow), read as a client does.
async function stageId(c, name) {
  const all = rows(await c.send({ t: "open_table", table: "review_stages", limit: 100 }));
  return Number(all.find((s) => s.name === name)?.id ?? 0);
}

const LISTS = [
  ["articles", "en", 3], ["articles", "fr", 3],
  ["categories", "en", 9], ["categories", "fr", 9],
  ["faqs", "en", 7], ["faqs", "fr", 7],
  ["logos", null, 16],
  ["pages", "en", 4], ["pages", "fr", 4],
  ["plans", "en", 4], ["plans", "fr", 4],
  ["products", "en", 5], ["products", "fr", 5],
  ["redirections", null, 2],
  ["testimonials", "en", 7], ["testimonials", "fr", 0],
  ["blog_page", "en", 1], ["blog_page", "fr", 1],
  ["product_page", "en", 1], ["product_page", "fr", 1],
  ["global", "en", 1], ["global", "fr", 1],
];

// The API's description: up, and no password column anywhere in it.
const schemaRes = await fetch(`${api}/v1/schema`).catch(() => abort(`can't reach ${api}/v1/schema`));
const schema = await schemaRes.text();
check("GET /v1/schema answers", schemaRes.ok, `HTTP ${schemaRes.status}`);
// (Only sign_in's own `password` param may mention one; no table may.)
const tables = (() => { try { return JSON.parse(schema).tables ?? []; } catch { return []; } })();
// Chunk 04's component tables, one entity each; chunk 05's blocks and the 24 tables inside them.
const BLOCKS = ["hero_blocks", "cta_blocks", "features_blocks", "faq_blocks", "brands_blocks", "pricing_blocks",
  "launches_blocks", "how_it_works_blocks", "testimonials_blocks", "related_articles_blocks", "related_products_blocks",
  "form_section_blocks"];
const COMPONENTS = ["seos", "navbars", "footers", "links", "buttons", "perks", "people", "blocks", ...BLOCKS,
  "globe_cards", "ray_cards", "graph_cards", "social_media_cards", "steps", "launches", "forms", "sections",
  "social_icon_links", "form_inputs", "graph_top_items", "ray_items", "product_images"];
// Chunk 03: the eight link tables (article.categories and the seven relations inside components),
// one entity each, shaped like the component entities (03-relations/notes/storage.md "API").
const LINKS = ["article_categories", "social_media_card_logos", "brands_logos", "faq_block_faqs", "pricing_plans",
  "related_articles_articles", "related_products_products", "testimonials_testimonials"];
equal("the schema lists the 12 content entities, the 32 component tables, the 8 link tables and the menu's waiting counts",
  tables.map((t) => t.name).sort(),
  [...LISTS.map(([t]) => t).filter((t, i, a) => a.indexOf(t) === i), ...COMPONENTS, ...LINKS, "waiting_by_type",
    "locales", "translation_todo", "entry_queue", "review_stages", "review_workflow_types", "history_versions",
    "releases", "release_actions", "entry_releases", "files", "folders", "file_usages"].sort());
const actionNames = (() => { try { return (JSON.parse(schema).actions ?? []).map((a) => a.name).sort(); } catch { return []; } })();
// Chunk 09: me, record_actions (who may do what, per record) and check_delete. No action about
// people (roles, languages, sessions) is served: they are managed on the desktop. Chunk 03:
// count_draft_relations (the publish dialog's "related to N draft entries").
equal("the schema's actions", actionNames,
  ["add_to_release", "assign_entry", "assignee_options", "check_delete", "check_publish", "check_release", "check_uid", "clone_entry", "confirm_upload", "count_draft_relations", "create_entry", "create_folder", "create_translation", "delete_entries",
    "delete_media", "delete_release", "describe_fields", "discard_draft", "generate_uid", "mark_translated", "me", "media_settings", "move_media", "move_stage", "preview_entry", "publish_entries", "record_actions", "release_from_skipped",
    "release_publish", "release_readiness", "release_rights", "remove_from_release", "restore_version", "review_options", "save_filled_translation", "save_release",
    "set_release_action_type", "sign_in", "sign_out", "snapshot_version", "start_upload", "translation_diff", "unpublish_entries", "version_preview"]);
// Chunk 08: files are read and their details written; their addresses, uploads, deletes and
// moves go through the media actions. No bucket table is served (the address is data).
const fileCols = tables.find((t) => t.name === "files")?.columns ?? [];
equal("files: only the details are writable", fileCols.filter((c) => c.writable).map((c) => c.name).sort(),
  ["alternative_text", "caption", "folder_id", "name"]);
check("no bucket or tool table is served", !tables.some((t) => ["media_staged", "media_original", "public_file", "media_probe", "media_render"].includes(t.name)),
  "an object-store or tool table is an entity");
check("files carry their address as data (url, formats), no key of a private object",
  fileCols.some((c) => c.name === "url") && fileCols.some((c) => c.name === "formats") && !fileCols.some((c) => ["original_key", "staged_key", "pending", "key"].includes(c.name)),
  JSON.stringify(fileCols.map((c) => c.name)));
// Chunk 14: releases are read-only for clients; every write goes through the release actions.
check("releases, their entries and entry_releases are read-only",
  ["releases", "release_actions", "entry_releases"].every((n) => tables.find((t) => t.name === n)?.read_only === true),
  JSON.stringify(["releases", "release_actions", "entry_releases"].map((n) => tables.find((t) => t.name === n)?.read_only)));
// Chunk 13: versions are read-only for clients and never carry their snapshot (`data`);
// record_history_baseline and purge_expired_history are desktop only (not in the list above).
const historyTable = tables.find((t) => t.name === "history_versions");
check("history versions are read-only and served without their snapshot",
  historyTable?.read_only === true && !(historyTable?.columns ?? []).some((c) => c.name === "data"),
  JSON.stringify({ read_only: historyTable?.read_only, columns: (historyTable?.columns ?? []).map((c) => c.name) }));
// Chunk 12: the review configuration is read-only for clients, and an entry's stage row isn't
// served at all (only move_stage and assign_entry change it).
check("review stages and workflow types are read-only, entry_review isn't served",
  tables.find((t) => t.name === "review_stages")?.read_only === true && tables.find((t) => t.name === "review_workflow_types")?.read_only === true
    && !tables.some((t) => t.name === "entry_review" || t.name === "review_log" || t.name === "review_stage_role"),
  "a review table is writable or served");
// Chunk 07: locales are read-only for clients (the desktop manages them) and the translation
// records aren't served at all.
check("locales are read-only, translation records aren't served",
  tables.find((t) => t.name === "locales")?.read_only === true && tables.find((t) => t.name === "translation_todo")?.read_only === true
    && !tables.some((t) => t.name === "translation"),
  "a locale column is writable, or `translation` is served");
// Saves are updates of the editable fields only (chunk 02): no column outside the form is writable.
const articleCols = tables.find((t) => t.name === "articles")?.columns ?? [];
equal("articles: the writable columns are the form's fields",
  articleCols.filter((c) => c.writable).map((c) => c.name).sort(), ["content", "description", "image_id", "slug", "title"]);
const perkCols = tables.find((t) => t.name === "perks")?.columns ?? [];
equal("perks: the writable columns are its field, its parent columns and its position",
  perkCols.filter((c) => c.writable).map((c) => c.name).sort(), ["plan_additional_perks_id", "plan_perks_id", "position", "product_id", "text"]);
equal("plans: the component fields are has_many relations",
  (tables.find((t) => t.name === "plans")?.has_many ?? []).map((h) => [h.name, h.table, h.foreign_key]),
  [["translations", "plans", null], ["locale_versions", "plans", null], ["cta", "buttons", "plan_id"], ["perks", "perks", "plan_perks_id"], ["additional_perks", "perks", "plan_additional_perks_id"]]);
// Column names only: an input's `type` enum (chunk 05's form_inputs) lists "password" as a value.
const columnNames = tables.flatMap((t) => (t.columns ?? []).map((c) => c.name));
check("no table in the schema has a password column", !columnNames.some((n) => /password/i.test(n)) && !schema.includes("password_hash"), "a password column is exposed");
// Chunk 06: the flag publish_entries holds while it rewrites a published row is never served.
check("no table in the schema has the publishing flag", !columnNames.includes("publishing"), "`publishing` is exposed");

// Signed out.
const anon = await connect(api);
equal("a hello without a token is welcomed as anonymous", [anon.hello.t, anon.hello.anonymous], ["welcome", true]);
for (const table of ["articles", "global"]) {
  refused(`open ${table} before sign-in (must be refused: sign in first)`, await anon.send({ t: "open_table", table }), /sign in first/);
}
refused("sign_out before sign-in (must be refused)", await anon.invoke("sign_out"), /sign in first/);
refused("delete_entries before sign-in (must be refused)",
  await anon.invoke("delete_entries", { type: "article", document_ids: ["zz-nothing"], all_locales: true }), /sign in first/);
refused("open waiting_by_type before sign-in (must be refused)", await anon.send({ t: "open_table", table: "waiting_by_type" }), /sign in first/);
refused("sign_in with an unknown email (must be refused)",
  await anon.invoke("sign_in", { email: `zz-nobody-${Date.now().toString(36)}@contrapi.invalid`, password: "not-the-password-1" }),
  /Wrong email or password/);
if (email) {
  refused("sign_in with a wrong password (must be refused)",
    await anon.invoke("sign_in", { email, password: `${password ?? ""}-wrong` }), /Wrong email or password/);
}
const forged = await connect(api, "zz-forged-token-0000000000000000");
check("a made-up token is not signed in", forged.hello.t !== "welcome" || forged.hello.anonymous === true, JSON.stringify(forged.hello));
forged.close();

if (signedOutOnly) {
  console.log("SKIP the signed-in checks (--signed-out-only)");
  anon.close();
  done();
} else {
  // Signed in.
  const signIn = await anon.invoke("sign_in", { email, password });
  ok("sign_in with the right password", signIn);
  anon.close();
  const token = signIn.result?.token;
  if (typeof token !== "string" || token.length < 16) abort("sign_in returned no token");

  const s = await connect(api, token);
  equal("the token signs in (welcome, not anonymous)", [s.hello.t, s.hello.anonymous], ["welcome", false]);
  check("the principal is the CI admin", typeof s.hello.principal === "string" && s.hello.principal !== "anonymous", JSON.stringify(s.hello.principal));

  for (const [table, locale, expected] of LISTS) {
    const where = [["is_list_row", "eq", true], ...(locale ? [["locale", "eq", locale]] : [])];
    const reply = await s.send({ t: "open_table", table, where, limit: 100 });
    const label = `${table}${locale ? ` ${locale}` : ""}`;
    ok(`open ${label}`, reply);
    equal(`${label} lists ${expected} rows`, reply.total ?? rows(reply).length, expected);
  }

  const articles = await s.send({ t: "open_table", table: "articles", where: [["locale", "eq", "en"], ["is_list_row", "eq", true]], limit: 100 });
  equal("articles en: titles and statuses", rows(articles).map((r) => [r.title.slice(0, 14), r.status]).sort(), [
    ["(Draft) 5 Reas", "draft"], ["Case Study: Ho", "published"], ["Not a Guide to", "published"],
  ]);
  check("no article row carries a password field", rows(articles).every((r) => !Object.keys(r).some((k) => /password/i.test(k))), "a password field came back");

  // Chunk 02: clients update the editable fields of a draft; inserts and deletes go through
  // actions. Each refusal below changes no data.
  refused("an insert into articles (must be refused: create_entry makes entries)",
    await s.send({ t: "flash", table: "articles", patch: { title: "zz-check" } }));
  const draft = rows(articles).find((r) => r.status === "draft");
  refused("a write of published_at (must be refused: not writable)",
    await s.send({ t: "flash", table: "articles", rid: String(draft.id), patch: { published_at: "2026-01-01T00:00:00Z" } }), /writable/);
  refused("a delete of an article row (must be refused: delete_entries deletes entries)",
    await s.send({ t: "delete", table: "articles", rid: String(draft.id) }));
  const published = await s.send({ t: "open_table", table: "articles", where: [["locale", "eq", "en"], ["is_list_row", "eq", false]], limit: 100 });
  const pubRow = rows(published)[0];
  refused("a save of a published row (must be refused by the hook)",
    await s.send({ t: "flash", table: "articles", rid: String(pubRow.id), patch: { title: "zz-check" } }), /published version can't be edited/);
  refused("a save of a slug with a space (must be refused by the hook)",
    await s.send({ t: "flash", table: "articles", rid: String(draft.id), patch: { slug: "zz bad slug" } }), /Slug can only contain/);
  const reread = async (r) => rows(await s.send({ t: "open_table", table: "articles",
    where: [["document_id", "eq", r.document_id], ["locale", "eq", "en"], ["is_list_row", "eq", r.published_at === null]], limit: 10 }))
    .map((x) => [x.title, x.slug, x.updated_at]);
  equal("the refused saves changed nothing (draft)", await reread(draft), [[draft.title, draft.slug, draft.updated_at]]);
  equal("the refused saves changed nothing (published row)", await reread(pubRow), [[pubRow.title, pubRow.slug, pubRow.updated_at]]);
  refused("create_entry on a table that isn't a content type (must be refused)",
    await s.invoke("create_entry", { type: "admin_user", values: { name: "zz" } }), /Unknown content type/);
  refused("create_entry setting published_at (must be refused)",
    await s.invoke("create_entry", { type: "article", locale: "en", values: { title: "zz-check", published_at: "2026-01-01T00:00:00Z" } }), /Unknown field `published_at`/);
  refused("create_entry with a 256-character title (must be refused by the hook)",
    await s.invoke("create_entry", { type: "article", locale: "en", values: { title: "x".repeat(256) } }), /at most 255 characters/);
  refused("clone_entry of an entry that doesn't exist (must be refused)",
    await s.invoke("clone_entry", { type: "article", document_id: "zz-nothing", locale: "en" }), /no longer exists/);
  const fieldsRun = await s.invoke("describe_fields", { type: "article" });
  ok("describe_fields article", fieldsRun);
  equal("article fields and which are required",
    (fieldsRun.result?.fields ?? []).map((f) => [f.name, f.kind, f.required]),
    [["title", "string", false], ["description", "text", true], ["slug", "uid", false], ["content", "blocks", false],
      ["image_id", "media", false], ["dynamic_zone", "dynamic_zone", false], ["seo", "component", false],
      ["categories", "relation", false]]);  // chunk 03: article.categories, a link component list
  const gen = await s.invoke("generate_uid", { type: "article", field: "slug", locale: "en", values: { title: "Case Study: How AstroContent Launched" } });
  equal("generate_uid slugifies a title", gen.result?.value, "case-study-how-astro-content-launched");
  const taken = await s.invoke("check_uid", { type: "article", field: "slug", locale: "en", value: draft.slug });
  equal("check_uid: a draft's slug is taken for other entries", taken.result?.available, false);
  // Chunk 11: preview_entry reads the site's address on the server (off until one is set).
  const preview = await s.invoke("preview_entry", { type: "article", document_id: draft.document_id, locale: "en" });
  check("preview_entry answers on the server", ["off", "ready"].includes(preview.result?.state), JSON.stringify(preview.result ?? preview.error ?? preview));

  // A throwaway entry, created, saved, duplicated and deleted again.
  const stamp = `zz-probe-${Date.now().toString(36)}`;
  const created = await s.invoke("create_entry", { type: "article", locale: "fr", values: { title: `${stamp} Title`, slug: stamp } });
  ok("create_entry a throwaway French article", created);
  const docId = created.result?.document_id;
  check("its document id is 24 lowercase characters", /^[a-z][a-z0-9]{23}$/.test(docId ?? ""), docId);
  const saved = await s.send({ t: "flash", table: "articles", rid: String(created.result?.id), patch: { title: `${stamp} Saved` } });
  ok("save its title (an update of one field)", saved);
  const clone = await s.invoke("clone_entry", { type: "article", document_id: docId, locale: "fr" });
  ok("duplicate it", clone);
  equal("the copy's slug is the next free one", clone.result?.renamed, { slug: `${stamp}-1` });
  const mine = await s.send({ t: "open_table", table: "articles", where: [["document_id", "eq", docId]], limit: 10 });
  equal("the saved row: the new title, stamped by the signed-in admin",
    rows(mine).map((r) => [r.title, r.published_at, typeof r.updated_by_id === "string", typeof r["updated_by.name"] === "string"]),
    [[`${stamp} Saved`, null, true, true]]);
  const cleanup = await s.invoke("delete_entries", { type: "article", document_ids: [docId, clone.result?.document_id].filter(Boolean), all_locales: true });
  ok("delete the throwaway entry and its copy", cleanup);
  equal("both are gone", cleanup.result?.documents, 2);

  // Chunk 04: components are saved as record writes the tables' hooks judge. First the
  // refusals, each changing no data, against the seed's Starter Shuttle (4 perks, a CTA).
  const list = async (table, where) => rows(await s.send({ t: "open_table", table, where, limit: 100 }));
  const byPos = (rs) => [...rs].sort((a, b) => a.position - b.position);
  const plansEn = await list("plans", [["locale", "eq", "en"], ["is_list_row", "eq", true]]);
  const starter = plansEn.find((r) => r.name === "Starter Shuttle");
  check("the seed's English Starter Shuttle draft", Boolean(starter), JSON.stringify(plansEn.map((r) => r.name)));
  const sid = Number(starter?.id);
  const starterPub = (await list("plans", [["document_id", "eq", starter?.document_id ?? "zz"], ["locale", "eq", "en"], ["is_list_row", "eq", false]]))[0];
  const perksBefore = byPos(await list("perks", [["plan_perks_id", "eq", sid]]));
  equal("Starter's perks, in order", perksBefore.map((r) => [r.position, r.text]), [
    [1, "Launch up to 1,000 content items"], [2, "Basic Mission Control Dashboard"], [3, "Standard Delivery"], [4, "Basic analytics"],
  ]);
  const ctaBefore = await list("buttons", [["plan_id", "eq", sid]]);
  equal("Starter's CTA", ctaBefore.map((r) => [r.text, r.variant]), [["Get Started", "primary"]]);
  refused("a perk with no parent (must be refused by the hook)",
    await s.send({ t: "flash", table: "perks", patch: { text: "zz-check" } }), /must belong to exactly one entry or component/);
  refused("a perk added to the published row (must be refused by the hook)",
    await s.send({ t: "flash", table: "perks", patch: { text: "zz-check", plan_perks_id: Number(starterPub?.id) } }), /published version can't be edited/);
  refused("a perk moved to the additional perks (must be refused by the hook)",
    await s.send({ t: "flash", table: "perks", rid: String(perksBefore[0]?.id), patch: { plan_perks_id: null, plan_additional_perks_id: sid } }), /can't move/);
  refused("a second CTA (must be refused by the hook)",
    await s.send({ t: "flash", table: "buttons", patch: { text: "zz-check", plan_id: sid } }), /CTA is already there/);
  refused("a CTA target outside the four values (must be refused by the hook)",
    await s.send({ t: "flash", table: "buttons", rid: String(ctaBefore[0]?.id), patch: { target: "_new" } }), /Target must be one of/);
  const blogEn = (await list("blog_page", [["locale", "eq", "en"]]))[0];
  const blogSeo = (await list("seos", [["blog_page_id", "eq", Number(blogEn?.id)]]))[0];
  refused("a 61-character SEO meta title on /blog (must be refused by the hook)",
    await s.send({ t: "flash", table: "seos", rid: String(blogSeo?.id), patch: { meta_title: "x".repeat(61) } }), /at most 60 characters/);
  equal("the refused component writes changed nothing (perks)",
    byPos(await list("perks", [["plan_perks_id", "eq", sid]])).map((r) => [r.id, r.position, r.text, r.updated_at]),
    perksBefore.map((r) => [r.id, r.position, r.text, r.updated_at]));
  equal("the refused component writes changed nothing (CTA, /blog SEO)",
    [(await list("buttons", [["plan_id", "eq", sid]])).map((r) => [r.id, r.target]), (await list("seos", [["blog_page_id", "eq", Number(blogEn?.id)]])).map((r) => r.meta_title)],
    [ctaBefore.map((r) => [r.id, r.target]), [blogSeo?.meta_title]]);
  const planFields = await s.invoke("describe_fields", { type: "plan" });
  equal("describe_fields plan ends with its component fields",
    (planFields.result?.fields ?? []).filter((f) => f.kind === "component").map((f) => [f.name, f.component, f.single, f.entity, f.column]),
    [["cta", "button", true, "buttons", "plan_id"], ["perks", "perk", false, "perks", "plan_perks_id"], ["additional_perks", "perk", false, "perks", "plan_additional_perks_id"]]);

  // A throwaway plan with a CTA and two perks: added, reordered, duplicated, then deleted with
  // its copy; their components go with them.
  const planStamp = `zz-probe-${Date.now().toString(36)}`;
  const plan = await s.invoke("create_entry", { type: "plan", locale: "fr", values: { name: planStamp } });
  ok("create_entry a throwaway French plan", plan);
  const pid = Number(plan.result?.id);
  const p1 = await s.send({ t: "flash", table: "perks", patch: { text: `${planStamp} one`, plan_perks_id: pid } });
  ok("add a perk (an insert naming its parent)", p1);
  const p2 = await s.send({ t: "flash", table: "perks", patch: { text: `${planStamp} two`, plan_perks_id: pid } });
  ok("add a second perk", p2);
  ok("add a CTA", await s.send({ t: "flash", table: "buttons", patch: { text: `${planStamp} go`, url: "/go", plan_id: pid } }));
  let ours = byPos(await list("perks", [["plan_perks_id", "eq", pid]]));
  equal("the perks are numbered in the order added", ours.map((r) => [r.position, r.text]), [[1, `${planStamp} one`], [2, `${planStamp} two`]]);
  check("a new perk's id is server-minted text", ours.every((r) => /^perk:[0-9a-f-]+$/.test(String(r.id))), JSON.stringify(ours.map((r) => r.id)));
  equal("the new CTA's variant defaults to primary", (await list("buttons", [["plan_id", "eq", pid]])).map((r) => r.variant), ["primary"]);
  ok("reorder: the second perk to the top", await s.send({ t: "flash", table: "perks", rid: String(ours[1].id), patch: { position: 1 } }));
  ok("reorder: the first perk second", await s.send({ t: "flash", table: "perks", rid: String(ours[0].id), patch: { position: 2 } }));
  ours = byPos(await list("perks", [["plan_perks_id", "in", [pid]]]));
  equal("the new order", ours.map((r) => r.text), [`${planStamp} two`, `${planStamp} one`]);
  const planCopy = await s.invoke("clone_entry", { type: "plan", document_id: plan.result?.document_id ?? "zz", locale: "fr" });
  ok("duplicate the throwaway plan", planCopy);
  equal("the copy carries the CTA and both perks", planCopy.result?.components, 3);
  equal("the copy's perks keep the order",
    byPos(await list("perks", [["plan_perks_id", "eq", Number(planCopy.result?.id)]])).map((r) => r.text), [`${planStamp} two`, `${planStamp} one`]);
  const planGone = await s.invoke("delete_entries", { type: "plan", document_ids: [plan.result?.document_id, planCopy.result?.document_id].filter(Boolean), all_locales: true });
  ok("delete the throwaway plan and its copy", planGone);
  equal("both plans and their 6 component rows are gone", [planGone.result?.documents, planGone.result?.components], [2, 6]);
  equal("no perk or CTA is left behind",
    [(await list("perks", [["plan_perks_id", "in", [pid, Number(planCopy.result?.id)]]])).length, (await list("buttons", [["plan_id", "in", [pid, Number(planCopy.result?.id)]]])).length], [0, 0]);

  // Chunk 05: dynamic zones. A zone is its owner's blocks (one record each, ordered by
  // position across component types); a block's content is one row of its component's entity.
  // First the refusals, each changing no data, against the seed's English homepage draft.
  const pagesEn = await list("pages", [["locale", "eq", "en"], ["is_list_row", "eq", true]]);
  const home = pagesEn.find((r) => r.slug === "homepage");
  check("the seed's English homepage draft", Boolean(home), JSON.stringify(pagesEn.map((r) => r.slug)));
  const hid = Number(home?.id);
  const homePub = (await list("pages", [["document_id", "eq", home?.document_id ?? "zz"], ["locale", "eq", "en"], ["is_list_row", "eq", false]]))[0];
  const zoneBefore = byPos(await list("blocks", [["page_id", "eq", hid]]));
  equal("the homepage's zone, in order", zoneBefore.map((r) => [r.position, r.component]), [
    [1, "hero_block"], [2, "features_block"], [3, "testimonials_block"], [4, "how_it_works_block"],
    [5, "brands_block"], [6, "pricing_block"], [7, "launches_block"], [8, "cta_block"],
  ]);
  const heroBlock = zoneBefore[0];
  const heroRows = await list("hero_blocks", [["block_id", "in", zoneBefore.map((b) => b.id)]]);
  equal("one batch read finds the hero's content row", heroRows.map((r) => r.block_id), [heroBlock?.id]);
  const article = rows(articles).find((r) => r.status === "draft");
  refused("a Hero in an article's zone (must be refused by the hook)",
    await s.send({ t: "flash", table: "blocks", patch: { article_id: Number(article?.id), component: "hero_block" } }), /Hero isn't one of this dynamic zone's components/);
  refused("a block without a component (must be refused by the hook)",
    await s.send({ t: "flash", table: "blocks", patch: { page_id: hid } }), /Pick one component/);
  refused("a block added to the published homepage (must be refused by the hook)",
    await s.send({ t: "flash", table: "blocks", patch: { page_id: Number(homePub?.id), component: "faq_block" } }), /published version can't be edited/);
  refused("a block's component changed (must be refused by the hook)",
    await s.send({ t: "flash", table: "blocks", rid: String(heroBlock?.id), patch: { component: "cta_block" } }), /component can't change/);
  refused("a block moved to another entry (must be refused by the hook)",
    await s.send({ t: "flash", table: "blocks", rid: String(heroBlock?.id), patch: { page_id: null, article_id: Number(article?.id) } }), /can't move/);
  refused("a CTA row inside the Hero block (must be refused by the hook)",
    await s.send({ t: "flash", table: "cta_blocks", patch: { block_id: heroBlock?.id, heading: "zz-check" } }), /This block holds a Hero, not a CTA/);
  refused("a second Hero row in the Hero block (must be refused by the hook)",
    await s.send({ t: "flash", table: "hero_blocks", patch: { block_id: heroBlock?.id, heading: "zz-check" } }), /Hero is already there/);
  refused("the Hero block deleted before its content (must be refused by the hook)",
    await s.send({ t: "delete", table: "blocks", rid: String(heroBlock?.id) }), /Remove its hero first/);
  equal("the refused zone writes changed nothing",
    byPos(await list("blocks", [["page_id", "eq", hid]])).map((r) => [r.id, r.position, r.component, r.updated_at]),
    zoneBefore.map((r) => [r.id, r.position, r.component, r.updated_at]));
  equal("…nor the hero's content", (await list("hero_blocks", [["block_id", "eq", heroBlock?.id]])).map((r) => [r.id, r.heading, r.updated_at]),
    heroRows.map((r) => [r.id, r.heading, r.updated_at]));
  const zoneOf = async (type) => (await s.invoke("describe_fields", { type })).result?.fields?.find((f) => f.kind === "dynamic_zone");
  const pageZone = await zoneOf("page");
  equal("describe_fields page: the zone and its ten components, in Strapi's order",
    [pageZone?.entity, pageZone?.column, (pageZone?.components ?? []).map((c) => c.key)],
    ["blocks", "page_id", ["hero_block", "features_block", "testimonials_block", "how_it_works_block", "brands_block",
      "pricing_block", "launches_block", "cta_block", "form_section_block", "faq_block"]]);
  equal("describe_fields article: two components, with readable names",
    ((await zoneOf("article"))?.components ?? []).map((c) => [c.key, c.label, c.entity]),
    [["related_articles_block", "Related articles", "related_articles_blocks"], ["cta_block", "CTA", "cta_blocks"]]);

  // A throwaway page: blocks added, filled, reordered across types, one deleted with its tree,
  // the page duplicated, then both deleted with their zones.
  const pageStamp = `zz-probe-${Date.now().toString(36)}`;
  const page = await s.invoke("create_entry", { type: "page", locale: "fr", values: { slug: pageStamp } });
  ok("create_entry a throwaway French page", page);
  const tid = Number(page.result?.id);
  const addBlock = async (component, position) => {
    const r = await s.send({ t: "flash", table: "blocks", patch: { page_id: tid, component, position } });
    ok(`add a ${component} block`, r);
    return r;
  };
  await addBlock("hero_block", 1);
  await addBlock("faq_block", 2);
  await addBlock("cta_block", 3);
  let zone = byPos(await list("blocks", [["page_id", "eq", tid]]));
  equal("the new zone", zone.map((r) => [r.position, r.component]), [[1, "hero_block"], [2, "faq_block"], [3, "cta_block"]]);
  check("a new block's id is server-minted text", zone.every((r) => /^block:[0-9a-f-]+$/.test(String(r.id))), JSON.stringify(zone.map((r) => r.id)));
  const [zHero, zFaq, zCta] = zone;
  ok("fill the hero", await s.send({ t: "flash", table: "hero_blocks", patch: { block_id: zHero.id, heading: `${pageStamp} hero` } }));
  ok("fill the FAQ", await s.send({ t: "flash", table: "faq_blocks", patch: { block_id: zFaq.id, heading: `${pageStamp} faq` } }));
  ok("fill the CTA", await s.send({ t: "flash", table: "cta_blocks", patch: { block_id: zCta.id, heading: `${pageStamp} cta` } }));
  const heroRow = (await list("hero_blocks", [["block_id", "eq", zHero.id]]))[0];
  ok("a button inside the hero", await s.send({ t: "flash", table: "buttons", patch: { hero_block_id: heroRow?.id, text: `${pageStamp} go`, url: "/go" } }));
  ok("reorder: the CTA to the top", await s.send({ t: "flash", table: "blocks", rid: String(zCta.id), patch: { position: 1 } }));
  ok("reorder: the hero second", await s.send({ t: "flash", table: "blocks", rid: String(zHero.id), patch: { position: 2 } }));
  ok("reorder: the FAQ third", await s.send({ t: "flash", table: "blocks", rid: String(zFaq.id), patch: { position: 3 } }));
  // Each reread uses a filter of its own (eq, then in, then two values): a filter the connection
  // has already opened answers from that open list, which may not have the write yet.
  zone = byPos(await list("blocks", [["page_id", "in", [tid]]]));
  equal("the new order, across types", zone.map((r) => r.component), ["cta_block", "hero_block", "faq_block"]);
  const faqRow = (await list("faq_blocks", [["block_id", "eq", zFaq.id]]))[0];
  ok("delete the FAQ's content first", await s.send({ t: "delete", table: "faq_blocks", rid: String(faqRow?.id) }));
  ok("then its block", await s.send({ t: "delete", table: "blocks", rid: String(zFaq.id) }));
  equal("two blocks left", byPos(await list("blocks", [["page_id", "in", [tid, -1]]])).map((r) => r.component), ["cta_block", "hero_block"]);
  const pageCopy = await s.invoke("clone_entry", { type: "page", document_id: page.result?.document_id ?? "zz", locale: "fr" });
  ok("duplicate the throwaway page", pageCopy);
  equal("the copy carries 2 blocks, their 2 contents and the hero's button", pageCopy.result?.components, 5);
  equal("the copy's zone keeps the order",
    byPos(await list("blocks", [["page_id", "eq", Number(pageCopy.result?.id)]])).map((r) => r.component), ["cta_block", "hero_block"]);
  const pageGone = await s.invoke("delete_entries", { type: "page", document_ids: [page.result?.document_id, pageCopy.result?.document_id].filter(Boolean), all_locales: true });
  ok("delete the throwaway page and its copy", pageGone);
  equal("both pages and their 10 zone rows are gone", [pageGone.result?.documents, pageGone.result?.components], [2, 10]);
  equal("no block is left behind",
    (await list("blocks", [["page_id", "in", [tid, Number(pageCopy.result?.id)]]])).length, 0);
  equal("no block content or button is left behind",
    [(await list("hero_blocks", [["block_id", "in", [zHero.id]]])).length, (await list("buttons", [["hero_block_id", "in", [heroRow?.id ?? "zz"]]])).length], [0, 0]);

  // Chunk 06: draft & publish. Refusals first (no data changes), then a round trip on a
  // throwaway plan that is deleted again. A second connection with the same token: a connection
  // may hold at most 64 open collections, and every read above opened one.
  const p = await connect(api, token);
  const plist = async (table, where) => rows(await p.send({ t: "open_table", table, where, limit: 100 }));
  refused("a client write of the publishing flag on a draft (must be refused: not a column clients see)",
    await p.send({ t: "flash", table: "articles", rid: String(draft.id), patch: { publishing: true } }));
  refused("a client write of the publishing flag on the published row (must be refused)",
    await p.send({ t: "flash", table: "articles", rid: String(pubRow.id), patch: { publishing: true, title: "zz-check" } }));
  refused("publish_entries on a type without draft & publish (must be refused)",
    await p.invoke("publish_entries", { type: "category", document_ids: ["zz-nothing"], locale: "en" }), /has no draft & publish/);
  refused("publish_entries on an entry that doesn't exist (must be refused)",
    await p.invoke("publish_entries", { type: "plan", document_ids: ["zz-nothing"], locale: "en" }), /no longer exists/);
  // A throwaway article without a description (required once published, not on a draft).
  const bare = await p.invoke("create_entry", { type: "article", locale: "fr", values: { title: `zz-probe-${Date.now().toString(36)} bare` } });
  ok("create_entry a throwaway French article without a description", bare);
  // Chunk 12: Articles publish only from "Reviewed"; that refusal comes before the field rules.
  refused("publish_entries of it before Reviewed (must be refused by the stage)",
    await p.invoke("publish_entries", { type: "article", document_ids: [bare.result?.document_id ?? "zz"], locale: "fr" }), /must be in the "Reviewed" stage/);
  ok("move_stage it to Reviewed (a Super Admin may)",
    await p.invoke("move_stage", { type: "article", document_id: bare.result?.document_id ?? "zz", locale: "fr", stage_id: await stageId(p, "Reviewed") }));
  refused("publish_entries of it (must be refused by the rules)",
    await p.invoke("publish_entries", { type: "article", document_ids: [bare.result?.document_id ?? "zz"], locale: "fr" }), /Description is required/);
  equal("the refused publish wrote nothing (still a draft only)",
    (await plist("articles", [["document_id", "eq", bare.result?.document_id ?? "zz"]])).map((r) => r.published_at), [null]);
  ok("delete the throwaway article", await p.invoke("delete_entries", { type: "article", document_ids: [bare.result?.document_id ?? "zz"], all_locales: true }));
  const anon2 = await connect(api);
  const authorIn = await anon2.invoke("sign_in", { email: authorEmail, password });
  anon2.close();
  ok("sign_in as the throwaway author", authorIn);
  const a = await connect(api, authorIn.result?.token);
  refused("publish_entries as an author (must be refused)",
    await a.invoke("publish_entries", { type: "plan", document_ids: [starter?.document_id ?? "zz"], locale: "en" }), /You may not publish entries/);
  refused("unpublish_entries as an author (must be refused)",
    await a.invoke("unpublish_entries", { type: "plan", document_ids: [starter?.document_id ?? "zz"], locale: "en" }), /You may not unpublish entries/);
  // sign_out ends the session and the server may close the socket before the run's last frame
  // arrives: a reply or that close both pass, and the token must then be refused.
  await signOutAndCheck("sign_out the author", api, a, authorIn.result?.token);
  equal("Starter is still published after the refusals", (await plist("plans", [["document_id", "eq", starter?.document_id ?? "zz"], ["locale", "in", ["en"]]])).length, 2);

  const pubStamp = `zz-probe-${Date.now().toString(36)}`;
  const pp = await p.invoke("create_entry", { type: "plan", locale: "fr", values: { name: pubStamp } });
  ok("create_entry a throwaway French plan to publish", pp);
  const ppDoc = pp.result?.document_id ?? "zz";
  const ppId = Number(pp.result?.id);
  ok("give it a perk", await p.send({ t: "flash", table: "perks", patch: { text: `${pubStamp} perk`, plan_perks_id: ppId } }));
  // Each read uses a filter of its own (see above): one more value in the `in` list each time.
  let reads = 0;
  const ppRows = async () => plist("plans", [["document_id", "in", [ppDoc, ...Array.from({ length: ++reads }, (_, i) => `zz-${i}`)]]]);
  const checked = await p.invoke("check_publish", { type: "plan", document_ids: [ppDoc], locale: "fr" });
  equal("check_publish: ready, nothing written", [checked.result?.entries?.map((e) => [e.title, e.problem]), (await ppRows()).length], [[[pubStamp, null]], 1]);
  const pubbed = await p.invoke("publish_entries", { type: "plan", document_ids: [ppDoc], locale: "fr" });
  ok("publish_entries the throwaway plan", pubbed);
  equal("one published, its perk copied", [pubbed.result?.published, pubbed.result?.components], [1, 1]);
  let both = await ppRows();
  const ppPub = both.find((r) => r.published_at !== null);
  equal("a draft and a published row; the draft reads Published, by the CI admin",
    [both.length, both.find((r) => r.published_at === null)?.status, typeof both.find((r) => r.published_at === null)?.published_by_name], [2, "published", "string"]);
  equal("the published row has its own copy of the perk", (await plist("perks", [["plan_perks_id", "eq", Number(ppPub?.id)]])).map((r) => r.text), [`${pubStamp} perk`]);
  const draftPerk = (await plist("perks", [["plan_perks_id", "in", [ppId]]]))[0];
  ok("rename the draft's perk", await p.send({ t: "flash", table: "perks", rid: String(draftPerk?.id), patch: { text: `${pubStamp} changed` } }));
  equal("a perk change turns the draft Modified", (await ppRows()).find((r) => r.published_at === null)?.status, "modified");
  ok("discard_draft", await p.invoke("discard_draft", { type: "plan", document_id: ppDoc, locale: "fr" }));
  both = await ppRows();
  equal("discard: the draft keeps its id, reads Published, and has the published perk back",
    [both.find((r) => r.published_at === null)?.id, both.find((r) => r.published_at === null)?.status,
      (await plist("perks", [["plan_perks_id", "in", [ppId, -1]]])).map((r) => r.text)],
    [String(ppId), "published", [`${pubStamp} perk`]]);
  const repub = await p.invoke("publish_entries", { type: "plan", document_ids: [ppDoc], locale: "fr" });
  ok("republish", repub);
  equal("republishing updates the same published row", (await ppRows()).find((r) => r.published_at !== null)?.id, ppPub?.id);
  const unpub = await p.invoke("unpublish_entries", { type: "plan", document_ids: [ppDoc], locale: "fr" });
  ok("unpublish_entries", unpub);
  equal("unpublished: one row and its perk gone, the draft stays", [unpub.result?.unpublished, unpub.result?.components, (await ppRows()).map((r) => r.status)], [1, 1, ["draft"]]);
  refused("unpublish again (must be refused: nothing published)",
    await p.invoke("unpublish_entries", { type: "plan", document_ids: [ppDoc], locale: "fr" }), /aren't published/);
  const ppGone = await p.invoke("delete_entries", { type: "plan", document_ids: [ppDoc], all_locales: true });
  ok("delete the throwaway plan", ppGone);
  equal("its draft and perk are gone", [ppGone.result?.deleted, ppGone.result?.components], [1, 1]);
  p.close();

  // Chunk 07: translations. Refusals first (each changes no data), then a round trip on a
  // throwaway plan: created in English with a perk, a French version created, filled in from
  // English, marked translated, outdated by an English edit, both locales published and
  // unpublished at once, then deleted with every locale. A connection of its own (64 open
  // collections per connection).
  const tr = await connect(api, token);
  let trReads = 0;
  // Each read a filter of its own (one more made-up value of a filtered column): an
  // already-open filter answers from its open list, which may not have the last write yet.
  const tlist = async (table, where, vary = "document_id", num = false) => rows(await tr.send({ t: "open_table", table,
    where: [...where, [vary, "not_in", [num ? -(++trReads) : `zz-${++trReads}`]]], limit: 100 }));
  const localesNow = async () => rows(await tr.send({ t: "open_table", table: "locales", limit: 100 }))
    .map((r) => [r.code, r.name, r.is_default]).sort((x, y) => Number(y[2]) - Number(x[2]));
  equal("the configured locales, the default first", await localesNow(), [["en", "English (en)", true], ["fr", "French (fr)", false]]);
  const todoFr = async () => (await tlist("translation_todo", [["locale", "eq", "fr"]])).map((r) => [r.id, r.state]).sort();
  const todoBefore = await todoFr();
  check("the worklist has a row per English entry and French", todoBefore.length > 30, String(todoBefore.length));
  const orbitLike = rows(articles).find((r) => r.status === "published");
  const testimonialEn = (await tlist("testimonials", [["locale", "eq", "en"], ["is_list_row", "eq", true]]))[0];
  refused("create_translation in a locale that isn't configured (must be refused)",
    await tr.invoke("create_translation", { type: "article", document_id: orbitLike?.document_id ?? "zz", locale: "de" }), /Unknown locale `de`/);
  refused("create_translation of a version that exists (must be refused)",
    await tr.invoke("create_translation", { type: "article", document_id: orbitLike?.document_id ?? "zz", locale: "fr" }), /already exists in French \(fr\)/);
  refused("create_translation of a logo (must be refused: logos have no locales)",
    await tr.invoke("create_translation", { type: "logo", document_id: "zz-nothing", locale: "fr" }), /logo isn't translated/);
  refused("create_translation filled in from the locale being created (must be refused)",
    await tr.invoke("create_translation", { type: "testimonial", document_id: testimonialEn?.document_id ?? "zz", locale: "fr", from_locale: "fr" }), /Pick another locale/);
  refused("save_filled_translation over a version that doesn't exist (must be refused)",
    await tr.invoke("save_filled_translation", { type: "testimonial", document_id: testimonialEn?.document_id ?? "zz", locale: "fr", from_locale: "en", values: {} }), /no French \(fr\) version yet/);
  refused("publish_entries in a locale that isn't configured (must be refused)",
    await tr.invoke("publish_entries", { type: "article", document_ids: [orbitLike?.document_id ?? "zz"], locales: ["en", "de"] }), /Unknown locale `de`/);
  refused("publish_entries with both locale and locales (must be refused)",
    await tr.invoke("publish_entries", { type: "article", document_ids: [orbitLike?.document_id ?? "zz"], locale: "en", locales: ["fr"] }), /either locale or locales/);
  refused("mark_translated on the source locale (must be refused)",
    await tr.invoke("mark_translated", { type: "article", document_id: orbitLike?.document_id ?? "zz", locale: "en" }), /English \(en\) is the source/);
  refused("translation_diff in a locale that isn't configured (must be refused)",
    await tr.invoke("translation_diff", { type: "article", document_id: orbitLike?.document_id ?? "zz", locale: "de" }), /Unknown locale `de`/);
  for (const action of ["delete_locale", "add_locale"]) {
    refused(`${action} over the API (must be refused: locales are managed on the desktop)`,
      await tr.invoke(action, { code: "fr", name: "zz" }));
  }
  refused("a client write of a locale (must be refused: read-only)",
    await tr.send({ t: "flash", table: "locales", rid: "fr", patch: { name: "zz-check" } }));
  refused("a client write of a draft's locale (must be refused: not writable)",
    await tr.send({ t: "flash", table: "articles", rid: String(draft.id), patch: { locale: "de" } }));
  equal("the refusals changed nothing (locales, the worklist)",
    [await localesNow(), await todoFr()], [[["en", "English (en)", true], ["fr", "French (fr)", false]], todoBefore]);

  const trStamp = `zz-probe-${Date.now().toString(36)}`;
  const tp = await tr.invoke("create_entry", { type: "plan", locale: "en", values: { name: trStamp, price: 10 } });
  ok("create_entry a throwaway English plan to translate", tp);
  const tpDoc = tp.result?.document_id ?? "zz";
  ok("give it a perk", await tr.send({ t: "flash", table: "perks", patch: { text: `${trStamp} perk`, plan_perks_id: Number(tp.result?.id) } }));
  const todoOf = async () => (await tlist("translation_todo", [["document_id", "eq", tpDoc]])).map((r) => [r.locale, r.state]);
  equal("the worklist: French missing", await todoOf(), [["fr", "missing"]]);
  const tfr = await tr.invoke("create_translation", { type: "plan", document_id: tpDoc, locale: "fr" });
  ok("create_translation: the French version, empty", tfr);
  equal("…copied nothing", tfr.result?.components, 0);
  equal("the worklist: French not translated yet", await todoOf(), [["fr", "not_translated"]]);
  const filled = await tr.invoke("save_filled_translation", { type: "plan", document_id: tpDoc, locale: "fr", from_locale: "en",
    filled_at: new Date().toISOString(), values: { name: `${trStamp} fr` } });
  ok("save_filled_translation from English", filled);
  equal("the fill copied the perk on the server, the source unchanged since the fill", [filled.result?.components, filled.result?.source_changed], [1, false]);
  equal("the French draft: the edited name, the copied perk",
    [(await tlist("plans", [["document_id", "eq", tpDoc], ["locale", "eq", "fr"]])).map((r) => [r.name, r.price]),
      (await tlist("perks", [["plan_perks_id", "eq", Number(tfr.result?.id)]], "plan_perks_id", true)).map((r) => r.text)],
    [[[`${trStamp} fr`, 10]], [`${trStamp} perk`]]);
  ok("mark_translated", await tr.invoke("mark_translated", { type: "plan", document_id: tpDoc, locale: "fr" }));
  equal("the worklist: French up to date", await todoOf(), [["fr", "up_to_date"]]);
  const enPerk = (await tlist("perks", [["plan_perks_id", "eq", Number(tp.result?.id)]], "plan_perks_id", true))[0];
  ok("rename the English perk", await tr.send({ t: "flash", table: "perks", rid: String(enPerk?.id), patch: { text: `${trStamp} renamed` } }));
  equal("the worklist: French outdated", await todoOf(), [["fr", "outdated"]]);
  const diff = await tr.invoke("translation_diff", { type: "plan", document_id: tpDoc, locale: "fr" });
  ok("translation_diff", diff);
  equal("the diff names the perk, with its old and new text",
    [diff.result?.state, diff.result?.changed, diff.result?.fields?.find((f) => f.path === "perks[0].text")?.source_then],
    ["outdated", ["perks[0].text"], `${trStamp} perk`]);
  const both2 = await tr.invoke("publish_entries", { type: "plan", document_ids: [tpDoc], locales: ["en", "fr"] });
  ok("publish_entries both locales at once", both2);
  equal("two published, a perk each", [both2.result?.published, both2.result?.components], [2, 2]);
  const unboth = await tr.invoke("unpublish_entries", { type: "plan", document_ids: [tpDoc], locales: ["en", "fr"] });
  ok("unpublish_entries both locales at once", unboth);
  equal("both unpublished, the drafts stay", [unboth.result?.unpublished,
    (await tlist("plans", [["document_id", "eq", tpDoc]])).map((r) => [r.locale, r.status]).sort()], [2, [["en", "draft"], ["fr", "draft"]]]);
  const tpGone = await tr.invoke("delete_entries", { type: "plan", document_ids: [tpDoc], all_locales: true });
  ok("delete the throwaway plan in every locale", tpGone);
  equal("its rows, perks and worklist row are gone", [tpGone.result?.deleted, tpGone.result?.components, await todoOf()], [2, 2, []]);
  tr.close();

  // The menu's dots: a row per type, locale and creator with something waiting (chunk 09); the
  // seed has one draft article, in English, Arthur Author's.
  const waiting = await s.send({ t: "open_table", table: "waiting_by_type", limit: 100 });
  ok("open waiting_by_type", waiting);
  const waitingBy = {};
  for (const r of rows(waiting)) waitingBy[`${r.type}:${r.locale ?? ""}`] = (waitingBy[`${r.type}:${r.locale ?? ""}`] ?? 0) + r.waiting;
  equal("waiting entries per type and locale (the seed's one English draft article)", waitingBy, { "article:en": 1 });
  equal("…created by the seed's author", rows(waiting).map((r) => r.created_by_id), ["usr_author"]);

  await rolesProbe(token);
  await historyProbe(token);
  await releasesProbe(token);
  await mediaProbe(token);

  // delete_entries: its refusals only, so the seeded data stays as it is (the deletes
  // themselves are covered by tests/scenarios/delete-entries.yaml).
  refused("delete_entries on a table that isn't a content type (must be refused)",
    await s.invoke("delete_entries", { type: "admin_user", document_ids: ["zz-nothing"], all_locales: true }), /Unknown content type/);
  refused("delete_entries on an entry that doesn't exist (must be refused, nothing deleted)",
    await s.invoke("delete_entries", { type: "article", document_ids: ["zz-nothing"], locale: "en" }), /no longer exist/);

  await signOutAndCheck("sign_out", api, s, token);
  done();
}

/*
 * Chunk 09: what each role may and may not do over the API, as the throwaway people of
 * tests/probe_people.sql (same password; emails ci-<role>@…, from CI_AUTHOR_EMAIL's domain):
 * author, editor, reviewer, translator (fr), writer (author + translator fr), and someone with no
 * role. The CI admin makes a throwaway article in English and French (nobody else's), each person
 * tries it, and every refusal is checked to have changed nothing; the article and anything a
 * person made go at the end. Spec: agents/chunks/09-editorial-roles/notes/.
 */
async function rolesProbe(adminToken) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const emailOf = (role) => authorEmail.replace(/^ci-author@/, `ci-${role}@`);
  // sign_in is rate limited (2 per second): space the sign-ins out.
  async function as(role) {
    await sleep(700);
    const anonC = await connect(api);
    const r = await anonC.invoke("sign_in", { email: emailOf(role), password });
    anonC.close();
    ok(`sign_in as the throwaway ${role}`, r);
    const c = await connect(api, r.result?.token);
    let n = 0;
    // Each read with a filter of its own, so an open list never answers with old rows.
    c.list = async (table, where) => rows(await c.send({ t: "open_table", table, where: [...where, ["document_id", "not_in", [`zz-${role}-${++n}`]]], limit: 100 }));
    c.roles = r.result?.roles;
    c.locales = r.result?.locales;
    return c;
  }
  const admin = await connect(api, adminToken);
  let an = 0;
  const adminList = async (table, where) => rows(await admin.send({ t: "open_table", table, where: [...where, ["document_id", "not_in", [`zz-admin-${++an}`]]], limit: 100 }));
  const stamp = `zz-probe-roles-${Date.now().toString(36)}`;
  const made = await admin.invoke("create_entry", { type: "article", locale: "en", values: { title: stamp, description: "Probe" } });
  ok("the CI admin creates a throwaway English article (roles)", made);
  const doc = made.result?.document_id ?? "zz";
  ok("…and its French version", await admin.invoke("create_translation", { type: "article", document_id: doc, locale: "fr", from_locale: "en" }));
  const versions = async () => (await adminList("articles", [["document_id", "eq", doc]]))
    .map((r) => [r.locale, r.published_at === null ? "draft" : "published", r.title, r.description]).sort((a, b) => String(a).localeCompare(String(b)));
  const start = await versions();
  equal("two drafts, English and French", start.map((v) => [v[0], v[1]]), [["en", "draft"], ["fr", "draft"]]);
  const rowOf = async (c, locale) => (await c.list("articles", [["document_id", "eq", doc], ["locale", "eq", locale], ["is_list_row", "eq", true]]))[0];
  const enId = String((await rowOf({ list: adminList }, "en"))?.id ?? "zz");
  const frId = String((await rowOf({ list: adminList }, "fr"))?.id ?? "zz");
  const actionsOf = async (c) => (await c.invoke("record_actions", { type: "article", ids: [enId, frId] })).result?.actions ?? {};
  const patch = (c, id, values) => c.send({ t: "flash", table: "articles", rid: id, patch: values });
  const unchanged = async (label) => equal(`${label}: the article is unchanged`, await versions(), start);
  // Chunk 12: the throwaway article's review state per locale (the CI admin reads every one), and
  // that a refusal left it as it was. Articles are in the Default workflow, Reviewed required.
  const [TODO, PROGRESS, READY, REVIEWED] = [await stageId(admin, "To do"), await stageId(admin, "In progress"),
    await stageId(admin, "Ready to review"), await stageId(admin, "Reviewed")];
  check("the Default workflow's four stages are served", TODO && PROGRESS && READY && REVIEWED, JSON.stringify([TODO, PROGRESS, READY, REVIEWED]));
  const reviewOf = async (locale) => {
    const r = (await admin.invoke("review_options", { type: "article", document_id: doc, locale })).result ?? {};
    return [r.stage_name ?? null, r.assignee_name ?? null];
  };
  const reviewIs = async (label, locale, expected) => equal(`${label}: the ${locale} review state`, await reviewOf(locale), expected);
  const move = (c, locale, stage_id) => c.invoke("move_stage", { type: "article", document_id: doc, locale, stage_id });
  await reviewIs("a new entry is in the first stage", "en", ["To do", null]);

  // Author: reads only their own entries; changes and deletes their own; doesn't publish.
  const au = await as("author");
  equal("the author's roles and languages (sign_in)", [au.roles, au.locales], [["author"], []]);
  equal("the author doesn't see the CI admin's article", (await au.list("articles", [["document_id", "eq", doc]])).length, 0);
  equal("…nor any action on it", await actionsOf(au), {});
  refused("the author's write of the CI admin's article (must be refused)", await patch(au, enId, { title: `${stamp} by author` }));
  refused("the author's publish of it (must be refused)", await au.invoke("publish_entries", { type: "article", document_ids: [doc], locale: "en" }), /You may not publish entries in English \(en\)/);
  refused("the author's delete of it in all languages (must be refused: no version is theirs)",
    await au.invoke("delete_entries", { type: "article", document_ids: [doc], all_locales: true, confirm_others: true }), /You may only delete your own entries/);
  await unchanged("after the author's refusals");
  // Chunk 12: the author can't reach the CI admin's article to move or assign it.
  refused("the author's move_stage of it (must be refused: not theirs)", await move(au, "en", PROGRESS), /An entry to move no longer exists/);
  refused("the author's assign_entry of it (must be refused)",
    await au.invoke("assign_entry", { type: "article", document_id: doc, locale: "en", assignee_id: "usr_ci_author" }), /no longer exists/);
  await reviewIs("after the author's refusals", "en", ["To do", null]);
  const own = await au.invoke("create_entry", { type: "article", locale: "en", values: { title: `${stamp} author's` } });
  ok("the author creates an article of their own", own);
  const ownActions = (await au.invoke("record_actions", { type: "article", ids: [String(own.result?.id)] })).result?.actions?.[String(own.result?.id)];
  equal("…which they may edit, translate, duplicate and delete, not publish", ownActions, ["save_entry", "discard_draft", "create_translation", "clone_entry", "delete_entries"]);
  ok("…and edit", await patch(au, String(own.result?.id), { description: "Mine" }));
  // Chunk 12: their own entry goes To do → In progress → Ready to review, then out of their hands.
  const ownMove = (stage_id) => au.invoke("move_stage", { type: "article", document_id: own.result?.document_id ?? "zz", locale: "en", stage_id });
  refused("the author's move of their own entry straight to Reviewed (must be refused)", await ownMove(REVIEWED), /You may not move entries to "Reviewed"/);
  ok("…to In progress", await ownMove(PROGRESS));
  ok("…to Ready to review", await ownMove(READY));
  refused("…back to In progress (must be refused: out of their hands)", await ownMove(PROGRESS), /You may not move entries out of "Ready to review"/);
  const ownOpts = (await au.invoke("review_options", { type: "article", document_id: own.result?.document_id ?? "zz", locale: "en" })).result;
  equal("…and the panel offers no move, saying why", [ownOpts?.stage_name, ownOpts?.allowed_stage_ids, ownOpts?.hint, ownOpts?.may_assign],
    ["Ready to review", [], 'You may not move entries out of "Ready to review"', false]);
  // The staff list: an author must name an entry, and gets names only where they may not assign.
  refused("the author's assignee_options without an entry (must be refused: the staff list)",
    await au.invoke("assignee_options", { search: "ci " }), /Name an entry/);
  const ownPeople = (await au.invoke("assignee_options", { type: "article", document_id: own.result?.document_id ?? "zz", locale: "en", search: "ci " })).result?.people ?? [];
  check("…on their own entry, out of their hands: names only, no ids, roles or languages",
    ownPeople.length > 0 && ownPeople.every((p) => Object.keys(p).join() === "name"), JSON.stringify(ownPeople));
  ok("…and delete", await au.invoke("delete_entries", { type: "article", document_ids: [own.result?.document_id ?? "zz"], all_locales: true }));
  au.close();

  // Editor: everything on content.
  const ed = await as("editor");
  equal("the editor may do everything with both versions", await actionsOf(ed), {
    [enId]: ["save_entry", "publish_entries", "unpublish_entries", "discard_draft", "create_translation", "clone_entry", "delete_entries"],
    [frId]: ["save_entry", "publish_entries", "unpublish_entries", "discard_draft", "create_translation", "clone_entry", "delete_entries"],
  });
  ok("the editor edits the English draft", await patch(ed, enId, { description: "Edited by the editor" }));
  start[0][3] = "Edited by the editor";
  // Chunk 12: an editor moves to any stage and assigns; an assignee must be able to open the entry.
  ok("the editor moves the English version to Ready to review", await move(ed, "en", READY));
  await reviewIs("after the editor's move", "en", ["Ready to review", null]);
  refused("the editor's assign of the English version to the throwaway author (must be refused: can't open it)",
    await ed.invoke("assign_entry", { type: "article", document_id: doc, locale: "en", assignee_id: "usr_ci_author" }), /can't open this entry/);
  ok("the editor assigns it to the throwaway reviewer",
    await ed.invoke("assign_entry", { type: "article", document_id: doc, locale: "en", assignee_id: "usr_ci_reviewer" }));
  await reviewIs("after the editor's assignment", "en", ["Ready to review", "CI Reviewer"]);
  const people = ((await ed.invoke("assignee_options", { type: "article", document_id: doc, locale: "en", search: "ci " })).result?.people ?? []).map((p) => p.id);
  check("the assignee picker offers the reviewer, not the author who can't open it",
    people.includes("usr_ci_reviewer") && !people.includes("usr_ci_author") && !people.includes("usr_ci_norole"), JSON.stringify(people));
  const anyone = ((await ed.invoke("assignee_options", { search: "ci " })).result?.people ?? []).map((p) => p.id);
  check("an editor lists people without an entry (the list's Assignee filter)", anyone.includes("usr_ci_author") && anyone.includes("usr_ci_reviewer"), JSON.stringify(anyone));
  ed.close();

  // Reviewer: reads all, publishes and unpublishes, changes nothing.
  const rv = await as("reviewer");
  equal("the reviewer may only publish and unpublish", await actionsOf(rv), {
    [enId]: ["publish_entries", "unpublish_entries"], [frId]: ["publish_entries", "unpublish_entries"],
  });
  refused("the reviewer's write (must be refused)", await patch(rv, enId, { title: `${stamp} by reviewer` }), /Reviewers publish entries; they don't change them/);
  refused("the reviewer's create_entry (must be refused)", await rv.invoke("create_entry", { type: "article", locale: "en", values: { title: `${stamp} reviewer` } }), /You may not create entries/);
  refused("the reviewer's delete (must be refused)", await rv.invoke("delete_entries", { type: "article", document_ids: [doc], all_locales: true }), /You may not delete entries/);
  refused("the reviewer's discard (must be refused)", await rv.invoke("discard_draft", { type: "article", document_id: doc, locale: "en" }), /You may not change entries in English \(en\)/);
  await unchanged("after the reviewer's refusals");
  // Chunk 12: publishing waits for Reviewed; a reviewer moves stages (but never to To do).
  refused("the reviewer's publish before Reviewed (must be refused by the stage)",
    await rv.invoke("publish_entries", { type: "article", document_ids: [doc], locale: "en" }), /must be in the "Reviewed" stage before it is published/);
  const checkedStage = (await rv.invoke("check_publish", { type: "article", document_ids: [doc], locale: "en" })).result?.entries?.[0];
  equal("…check_publish names the stage", [checkedStage?.problem, checkedStage?.stage_name], ['Not in "Reviewed" yet', "Ready to review"]);
  await unchanged("after the refused publish");
  refused("the reviewer's move to To do (must be refused)", await move(rv, "en", TODO), /You may not move entries to "To do"/);
  await reviewIs("after the reviewer's refused move", "en", ["Ready to review", "CI Reviewer"]);
  ok("the reviewer moves it to Reviewed", await move(rv, "en", REVIEWED));
  await reviewIs("after the reviewer's move", "en", ["Reviewed", "CI Reviewer"]);
  ok("the reviewer publishes the English version", await rv.invoke("publish_entries", { type: "article", document_ids: [doc], locale: "en" }));
  ok("…and unpublishes it", await rv.invoke("unpublish_entries", { type: "article", document_ids: [doc], locale: "en" }));
  await unchanged("after the reviewer's publish and unpublish");
  await reviewIs("publishing kept the stage (Q1)", "en", ["Reviewed", "CI Reviewer"]);
  rv.close();

  // Translator (fr): reads all; edits, publishes and unpublishes French; no new entries, no deletes.
  const tr = await as("translator");
  equal("the translator's roles and languages (sign_in)", [tr.roles, tr.locales], [["translator"], ["fr"]]);
  equal("the translator may change and publish French only", await actionsOf(tr), {
    [enId]: ["create_translation"], [frId]: ["save_entry", "publish_entries", "unpublish_entries", "discard_draft", "create_translation"],
  });
  refused("the translator's write of English (must be refused)", await patch(tr, enId, { title: `${stamp} by translator` }), /You may not change entries in en/);
  refused("the translator's publish of English (must be refused)", await tr.invoke("publish_entries", { type: "article", document_ids: [doc], locales: ["en", "fr"] }), /You may not publish entries in English \(en\)/);
  refused("the translator's create_entry (must be refused)", await tr.invoke("create_entry", { type: "article", locale: "fr", values: { title: `${stamp} fr` } }), /You may not create entries/);
  refused("the translator's delete of French (must be refused)", await tr.invoke("delete_entries", { type: "article", document_ids: [doc], locale: "fr" }), /You may not delete entries/);
  await unchanged("after the translator's refusals");
  ok("the translator edits the French draft", await patch(tr, frId, { description: "Traduit" }));
  start[1][3] = "Traduit";
  // Chunk 12: stage moves follow the translator's languages (Q5) and the stage roles (Q4).
  refused("the translator's move of the English version (must be refused: not their language)",
    await move(tr, "en", READY), /You may not change the review stage of entries in English \(en\)/);
  refused("the translator's publish of French before Reviewed (must be refused by the stage)",
    await tr.invoke("publish_entries", { type: "article", document_ids: [doc], locale: "fr" }), /must be in the "Reviewed" stage/);
  ok("the translator moves French to In progress", await move(tr, "fr", PROGRESS));
  ok("…and to Ready to review", await move(tr, "fr", READY));
  refused("…not on to Reviewed (must be refused)", await move(tr, "fr", REVIEWED), /You may not move entries out of "Ready to review"/);
  await reviewIs("after the translator's moves", "fr", ["Ready to review", null]);
  await reviewIs("the English version stays", "en", ["Reviewed", "CI Reviewer"]);
  await unchanged("after the translator's stage moves");
  ok("the CI admin moves French to Reviewed (Super Admin: any stage)", await move(admin, "fr", REVIEWED));
  ok("…publishes it", await tr.invoke("publish_entries", { type: "article", document_ids: [doc], locale: "fr" }));
  ok("…and unpublishes it", await tr.invoke("unpublish_entries", { type: "article", document_ids: [doc], locale: "fr" }));
  await unchanged("after the translator's edit, publish and unpublish");
  tr.close();

  // Author + translator (fr): the union of both.
  const wr = await as("writer");
  equal("the writer's roles and languages (sign_in)", [wr.roles, wr.locales], [["author", "translator"], ["fr"]]);
  equal("the writer may change French, and duplicate", await actionsOf(wr), {
    [enId]: ["create_translation", "clone_entry"], [frId]: ["save_entry", "publish_entries", "unpublish_entries", "discard_draft", "create_translation", "clone_entry"],
  });
  refused("the writer's write of the CI admin's English (must be refused)", await patch(wr, enId, { title: `${stamp} by writer` }),
    /You may only change your own entries, or entries in your languages/);
  refused("the writer's publish of English (must be refused)", await wr.invoke("publish_entries", { type: "article", document_ids: [doc], locale: "en" }), /You may not publish entries in English \(en\)/);
  await unchanged("after the writer's refusals");
  ok("the writer edits the French draft", await patch(wr, frId, { description: "Retraduit" }));
  start[1][3] = "Retraduit";
  await unchanged("after the writer's edit");
  // Chunk 12: only editors and reviewers move entries out of Reviewed.
  refused("the writer's move of French out of Reviewed (must be refused)", await move(wr, "fr", PROGRESS), /You may not move entries out of "Reviewed"/);
  await reviewIs("after the writer's refused move", "fr", ["Reviewed", null]);
  wr.close();

  // No role: reads nothing, does nothing.
  const nr = await as("norole");
  equal("no role: no roles, no languages", [nr.roles, nr.locales], [[], []]);
  equal("…sees no article", (await nr.list("articles", [["is_list_row", "eq", true]])).length, 0);
  refused("…creates nothing (must be refused)", await nr.invoke("create_entry", { type: "article", locale: "en", values: { title: `${stamp} none` } }), /You may not create entries/);
  refused("…moves no stage (must be refused)", await move(nr, "en", TODO), /no longer exists/);
  nr.close();

  await unchanged("at the end");
  await reviewIs("at the end", "en", ["Reviewed", "CI Reviewer"]);
  const gone = await admin.invoke("delete_entries", { type: "article", document_ids: [doc], all_locales: true });
  ok("the CI admin deletes the throwaway article in every locale", gone);
  equal("…both versions (published rows were unpublished)", gone.result?.deleted, 2);
  refused("…and its review state is gone with it", await admin.invoke("review_options", { type: "article", document_id: doc, locale: "en" }), /no longer exists/);
  admin.close();
}

/*
 * Chunk 13: content history over the API, on a throwaway plan the CI admin makes and deletes
 * again: the creating action's version, a Save's snapshot (merged into it: same person within
 * 10 s), idempotent snapshots, publish's version, a later save's version naming what changed,
 * the preview, refusals by a reviewer and an author (each changing nothing), a restore round trip
 * and the current version's refusal; client writes to versions refused; deleting the plan gives
 * its last version an expiry date. Spec: agents/chunks/13-content-history/notes/
 */
async function historyProbe(adminToken) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const emailOf = (role) => authorEmail.replace(/^ci-author@/, `ci-${role}@`);
  const c = await connect(api, adminToken);
  let n = 0;
  // Each read with a filter of its own, so an open list never answers with old rows.
  const list = async (conn, table, where) => rows(await conn.send({ t: "open_table", table, where: [...where, ["document_id", "not_in", [`zz-h-${++n}`]]], limit: 100 }));
  const stamp = `zz-probe-history-${Date.now().toString(36)}`;
  const made = await c.invoke("create_entry", { type: "plan", locale: "en", values: { name: stamp } });
  ok("create_entry a throwaway plan (history)", made);
  const doc = made.result?.document_id ?? "zz";
  const planId = String(made.result?.id ?? "zz");
  const versionsAs = async (conn) => (await list(conn, "history_versions", [["entry_type", "eq", "plan"], ["document_id", "eq", doc], ["locale", "eq", "en"]]))
    .sort((a, b) => String(b.taken_at).localeCompare(String(a.taken_at)));
  const versions = () => versionsAs(c);
  const nameNow = async () => (await list(c, "plans", [["document_id", "eq", doc], ["is_list_row", "eq", true]]))[0]?.name;
  let vs = await versions();
  equal("the creating action recorded the first version", vs.map((v) => [v.event, v.status, v.author_name !== null]), [["created", "draft", true]]);
  check("…served without its snapshot", vs[0] && !("data" in vs[0]), JSON.stringify(Object.keys(vs[0] ?? {})));

  // A Save in the web: the row and a perk written, then snapshot_version.
  ok("save: rename the plan", await c.send({ t: "flash", table: "plans", rid: planId, patch: { name: `${stamp} v2` } }));
  ok("save: add a perk", await c.send({ t: "flash", table: "perks", patch: { text: `${stamp} perk`, plan_perks_id: Number(planId) } }));
  const snap = await c.invoke("snapshot_version", { type: "plan", document_id: doc, locale: "en" });
  ok("snapshot_version after the save", snap);
  equal("…merged into the creating version (same person, within 10 s)", [snap.result?.created, snap.result?.replaced, (await versions()).map((v) => v.event)], [true, true, ["created"]]);
  const again = await c.invoke("snapshot_version", { type: "plan", document_id: doc, locale: "en" });
  equal("snapshot_version again writes nothing (idempotent)", [again.result?.created, (await versions()).length], [false, 1]);
  ok("publish_entries the plan", await c.invoke("publish_entries", { type: "plan", document_ids: [doc], locale: "en" }));
  vs = await versions();
  equal("publish recorded a version of its own", vs.map((v) => [v.event, v.status]), [["published", "published"], ["created", "draft"]]);
  equal("…and a snapshot right after it writes nothing", (await c.invoke("snapshot_version", { type: "plan", document_id: doc, locale: "en" })).result?.created, false);
  ok("save: rename the plan again", await c.send({ t: "flash", table: "plans", rid: planId, patch: { name: `${stamp} v3` } }));
  const saved = await c.invoke("snapshot_version", { type: "plan", document_id: doc, locale: "en" });
  equal("a save after a publish is a version of its own (a publish is never replaced)", [saved.result?.created, saved.result?.replaced], [true, false]);
  vs = await versions();
  equal("…a \"saved\" version naming what changed; older ones get an expiry date",
    [vs.map((v) => v.event), vs[0]?.status, vs[0]?.changed_fields, vs[0]?.expires_at, vs.slice(1).every((v) => v.expires_at !== null)],
    [["saved", "published", "created"], "modified", "Name", null, true]);
  const first = vs[2];
  const newest = vs[0];

  // The preview.
  const prev = await c.invoke("version_preview", { version_id: first?.id ?? "zz" });
  ok("version_preview of the first version", prev);
  const field = (r, path) => (r.result?.fields ?? []).find((f) => f.path === path);
  equal("…shows its values, not current", [field(prev, "name")?.value, field(prev, "perks[0].text")?.value, prev.result?.current, prev.result?.entry?.title],
    [`${stamp} v2`, `${stamp} perk`, false, `${stamp} v2`]);
  const cur = await c.invoke("version_preview", { version_id: newest?.id ?? "zz" });
  equal("the newest version's preview is current and marks the name changed", [cur.result?.current, field(cur, "name")?.changed], [true, true]);
  refused("version_preview of an unknown version (must be refused)", await c.invoke("version_preview", { version_id: "zz-nothing" }), /This version no longer exists/);

  // Refusals: a reviewer and an author; each changes nothing.
  async function as(role) {
    await sleep(700);
    const anonC = await connect(api);
    const r = await anonC.invoke("sign_in", { email: emailOf(role), password });
    anonC.close();
    ok(`sign_in as the throwaway ${role} (history)`, r);
    return connect(api, r.result?.token);
  }
  const rv = await as("reviewer");
  equal("the reviewer reads the plan's versions", (await versionsAs(rv)).length, 3);
  refused("the reviewer's restore (must be refused)", await rv.invoke("restore_version", { version_id: first?.id ?? "zz" }), /Reviewers publish entries; they don't change them/);
  refused("the reviewer's snapshot_version (must be refused)", await rv.invoke("snapshot_version", { type: "plan", document_id: doc, locale: "en" }), /You may not change entries in English \(en\)/);
  rv.close();
  const au = await as("author");
  equal("the author doesn't see the CI admin's plan's versions", (await versionsAs(au)).length, 0);
  refused("the author's restore of it (must be refused: not theirs)", await au.invoke("restore_version", { version_id: first?.id ?? "zz" }), /This version no longer exists/);
  // The author's own plan: a later save (over 10 s on, so not merged) and a restore, each
  // writing a version and stamping the one before it (an author's session is narrowed).
  const mine = await au.invoke("create_entry", { type: "plan", locale: "en", values: { name: `${stamp} author's` } });
  ok("the author creates a plan of their own (history)", mine);
  const mineDoc = mine.result?.document_id ?? "zz";
  const mineVersions = async () => (await list(au, "history_versions", [["entry_type", "eq", "plan"], ["document_id", "eq", mineDoc], ["locale", "eq", "en"]]))
    .sort((a, b) => String(b.taken_at).localeCompare(String(a.taken_at)));
  await sleep(10500);
  ok("…saves it again", await au.send({ t: "flash", table: "plans", rid: String(mine.result?.id ?? "zz"), patch: { name: `${stamp} author's v2` } }));
  const mineSnap = await au.invoke("snapshot_version", { type: "plan", document_id: mineDoc, locale: "en" });
  ok("…and the snapshot after it", mineSnap);
  let mv = await mineVersions();
  equal("…two versions, the older one stamped to expire", [mv.map((v) => v.event), mv[1]?.expires_at !== null], [["saved", "created"], true]);
  ok("…restores the first", await au.invoke("restore_version", { version_id: mv[1]?.id ?? "zz" }));
  mv = await mineVersions();
  equal("…a restored version on top", [mv.map((v) => v.event), mv[0]?.author_name], [["restored", "saved", "created"], "CI Author"]);
  ok("…and deletes it", await au.invoke("delete_entries", { type: "plan", document_ids: [mineDoc], all_locales: true }));
  au.close();
  equal("the refusals changed nothing", [(await versions()).map((v) => v.id), await nameNow()], [vs.map((v) => v.id), `${stamp} v3`]);
  refused("a client insert into history_versions (must be refused)",
    await c.send({ t: "flash", table: "history_versions", patch: { entry_type: "plan", document_id: doc, locale: "en", event: "saved" } }));
  refused("a client write of a version's expiry (must be refused)",
    await c.send({ t: "flash", table: "history_versions", rid: String(first?.id ?? "zz"), patch: { expires_at: null } }));

  // Restore round trip.
  const restored = await c.invoke("restore_version", { version_id: first?.id ?? "zz" });
  ok("restore_version of the first version", restored);
  vs = await versions();
  equal("…brings back its name and perk on the draft, and records a \"restored\" version (Modified)",
    [restored.result?.components, await nameNow(), rows(await c.send({ t: "open_table", table: "perks", where: [["plan_perks_id", "in", [Number(planId), -7]]], limit: 100 })).map((r) => r.text),
      vs[0]?.event, vs[0]?.restored_from, vs[0]?.status, vs.length],
    [1, `${stamp} v2`, [`${stamp} perk`], "restored", first?.id, "modified", 4]);
  refused("restoring the current version (must be refused)", await c.invoke("restore_version", { version_id: vs[0]?.id ?? "zz" }), /This is already the current version/);

  // Cleanup: the plan goes; its versions stay until they expire (only the desktop purges them).
  const gone = await c.invoke("delete_entries", { type: "plan", document_ids: [doc], all_locales: true });
  ok("delete the throwaway plan (history)", gone);
  vs = await versions();
  check("…every version of it now has an expiry date", vs.length === 4 && vs.every((v) => v.expires_at !== null), JSON.stringify(vs.map((v) => v.expires_at)));
  c.close();
}

/*
 * Chunk 14: releases over the API, on throwaway entries the CI admin makes: a plan (ready) and an
 * article (blocked: the seeded workflow's "Reviewed" stage, and no description). A blocked
 * release is refused with the entry's reason and writes nothing; role refusals (author, French
 * translator), each changing nothing; the release goes out all or nothing (done, the plan
 * published with its history version, the outcomes recorded) and can't run twice or change; a
 * "Release all ready entries" release goes out partial, and "Create release from skipped" copies
 * what it skipped; deleting an entry removes it from planned releases only. Clean-up: the
 * throwaway entries and planned releases go; the releases that ran stay as records (only the
 * desktop deletes those). Spec: agents/chunks/14-releases/notes/
 */
async function releasesProbe(adminToken) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const emailOf = (role) => authorEmail.replace(/^ci-author@/, `ci-${role}@`);
  const c = await connect(api, adminToken);
  let n = 0;
  // Each read with a filter of its own, so an open list never answers with old rows.
  // (on a column the entity filters by and no row leaves empty)
  const fresh = { releases: "state", release_actions: "type", entry_releases: "entry_type" };
  const list = async (conn, table, where) => rows(await conn.send({ t: "open_table", table,
    where: [...where, [fresh[table] ?? "document_id", "not_in", [`zz-r-${++n}`]]], limit: 100 }));
  const stamp = `zz-probe-rel-${Date.now().toString(36)}`;
  const plan = await c.invoke("create_entry", { type: "plan", locale: "en", values: { name: `${stamp} plan` } });
  ok("create_entry a throwaway plan (releases)", plan);
  const planDoc = plan.result?.document_id ?? "zz";
  const plan2 = await c.invoke("create_entry", { type: "plan", locale: "en", values: { name: `${stamp} plan 2` } });
  ok("…and a second one", plan2);
  const plan2Doc = plan2.result?.document_id ?? "zz";
  const art = await c.invoke("create_entry", { type: "article", locale: "en", values: { title: `${stamp} article`, slug: stamp } });
  ok("…and a throwaway article (no description, in To do)", art);
  const artDoc = art.result?.document_id ?? "zz";
  const releaseRow = async (id) => (await list(c, "releases", [["state", "in", ["planned", "done", "partial", "failed"]]])).find((r) => String(r.id) === String(id));
  const entriesOf = async (id) => list(c, "release_actions", [["release_id", "eq", Number(id)]]);

  // A planned release, filled through the actions only.
  const made = await c.invoke("save_release", { name: `${stamp} R1`, release_mode: "all_or_nothing" });
  ok("save_release a throwaway release", made);
  const r1 = made.result?.id;
  refused("a second planned release with the same name (must be refused)",
    await c.invoke("save_release", { name: `${stamp} R1`, release_mode: "all_or_nothing" }), /A planned release is already called/);
  refused("a client write to releases (must be refused)", await c.send({ t: "flash", table: "releases", rid: String(r1), patch: { state: "done" } }));
  refused("a client insert into release_actions (must be refused)",
    await c.send({ t: "flash", table: "release_actions", patch: { release_id: r1, type: "publish", entry_type: "plan", document_id: planDoc, locale: "en" } }));
  equal("add_to_release the plan", (await c.invoke("add_to_release", { release_id: r1, type: "plan", document_ids: [planDoc], locale: "en", action_type: "publish" })).result,
    { added: 1, already_in_release: 0, total: 1 });
  equal("…again: counted as already in the release", (await c.invoke("add_to_release", { release_id: r1, type: "plan", document_ids: [planDoc], locale: "en", action_type: "publish" })).result,
    { added: 0, already_in_release: 1, total: 1 });
  ok("add_to_release the article", await c.invoke("add_to_release", { release_id: r1, type: "article", document_ids: [artDoc], locale: "en", action_type: "publish" }));
  refused("add_to_release a type without draft & publish (must be refused)",
    await c.invoke("add_to_release", { release_id: r1, type: "category", document_ids: ["zz"], locale: "en", action_type: "publish" }), /has no draft & publish/);
  const er = await list(c, "entry_releases", [["entry_type", "eq", "plan"], ["document_id", "eq", planDoc]]);
  equal("entry_releases names the plan's planned release", er.map((r) => [r.release_name, r.type, r.locale]), [[`${stamp} R1`, "publish", "en"]]);

  // Blocked: refused with the article's reason, nothing written.
  const checked = (await c.invoke("check_release", { release_id: r1 })).result;
  equal("check_release: blocked by the article (its stage first)", [checked?.readiness, checked?.ready, checked?.total, checked?.entries?.find((e) => !e.ready)?.problem],
    ["blocked", 1, 2, 'Not in "Reviewed" yet']);
  const readiness = (await c.invoke("release_readiness", { release_ids: [r1] })).result?.releases?.[0];
  equal("release_readiness agrees", [readiness?.readiness, readiness?.ready, readiness?.total], ["blocked", 1, 2]);
  refused("release_publish of the blocked release (must be refused with the entry's reason)",
    await c.invoke("release_publish", { release_id: r1 }), new RegExp(`${stamp} article \\(English \\(en\\)\\): Not in "Reviewed" yet`));
  equal("…nothing was written: still planned, no outcomes, the plan not published",
    [(await releaseRow(r1))?.state, (await entriesOf(r1)).map((a) => a.outcome),
      (await list(c, "plans", [["document_id", "eq", planDoc], ["is_list_row", "eq", false]])).length],
    ["planned", [null, null], 0]);

  // Roles: an author manages nothing and sees no release; a French translator can't run English.
  async function as(role) {
    await sleep(700);
    const anonC = await connect(api);
    const r = await anonC.invoke("sign_in", { email: emailOf(role), password });
    anonC.close();
    ok(`sign_in as the throwaway ${role} (releases)`, r);
    return connect(api, r.result?.token);
  }
  const au = await as("author");
  equal("the author lists no release", (await list(au, "releases", [["state", "eq", "planned"]])).length, 0);
  refused("the author's save_release (must be refused)", await au.invoke("save_release", { name: `${stamp} author's` }), /You may not manage releases/);
  refused("the author's add_to_release (must be refused)",
    await au.invoke("add_to_release", { release_id: r1, type: "plan", document_ids: [plan2Doc], locale: "en", action_type: "publish" }), /You may not publish entries/);
  refused("the author's release_publish (must be refused)", await au.invoke("release_publish", { release_id: r1 }), /You may not publish entries/);
  au.close();
  const tr = await as("translator");
  equal("the French translator reads the release", (await list(tr, "releases", [["state", "eq", "planned"]])).some((r) => String(r.id) === String(r1)), true);
  refused("the translator's release_publish of English entries (must be refused)",
    await tr.invoke("release_publish", { release_id: r1 }), /You may not publish entries in English \(en\)/);
  refused("the translator's add_to_release in English (must be refused)",
    await tr.invoke("add_to_release", { release_id: r1, type: "plan", document_ids: [plan2Doc], locale: "en", action_type: "publish" }), /You may not publish entries in English \(en\)/);
  refused("the translator's removal of an English entry (must be refused)",
    await tr.invoke("remove_from_release", { action_id: Number((await entriesOf(r1))[0]?.id ?? 0) }), /You may not publish entries in English \(en\)/);
  tr.close();
  equal("the refusals changed nothing", [(await releaseRow(r1))?.state, (await entriesOf(r1)).length], ["planned", 2]);

  // All or nothing: without the article the release is ready and goes out whole.
  const artEntry = (await entriesOf(r1)).find((a) => a.entry_type === "article");
  ok("remove_from_release the article", await c.invoke("remove_from_release", { action_id: Number(artEntry?.id ?? 0) }));
  const run = await c.invoke("release_publish", { release_id: r1 });
  ok("release_publish the ready release", run);
  equal("…done: one published, nothing skipped", [run.result?.state, run.result?.published, run.result?.skipped, run.result?.message],
    ["done", 1, 0, "Release was published successfully."]);
  const after = await releaseRow(r1);
  equal("…frozen as done with its totals", [after?.state, after?.published_count, after?.skipped_count, after?.released_at !== null], ["done", 1, 0, true]);
  equal("…the entry's outcome is recorded", (await entriesOf(r1)).map((a) => a.outcome), ["published"]);
  equal("…the plan is published", (await list(c, "plans", [["document_id", "eq", planDoc], ["is_list_row", "eq", false]])).length, 1);
  equal("…with a history version of the publish (chunk 13)",
    (await list(c, "history_versions", [["entry_type", "eq", "plan"], ["document_id", "eq", planDoc]])).map((v) => v.event).includes("published"), true);
  refused("release_publish again (must be refused)", await c.invoke("release_publish", { release_id: r1 }), /This release has already run/);
  refused("a rename of the release that ran (must be refused)", await c.invoke("save_release", { id: r1, name: `${stamp} R1 again` }), /has already run and can't be changed/);
  refused("add_to_release to the release that ran (must be refused)",
    await c.invoke("add_to_release", { release_id: r1, type: "plan", document_ids: [plan2Doc], locale: "en", action_type: "publish" }), /This release has already run/);
  refused("delete_release of the release that ran (must be refused)", await c.invoke("delete_release", { release_id: r1 }), /stays as a record/);

  // Release all ready entries: the plan goes out, the article is skipped with its reason.
  const r2 = (await c.invoke("save_release", { name: `${stamp} R2`, release_mode: "allow_partial" })).result?.id;
  ok("add the second plan and the article to an allow-partial release",
    await c.invoke("add_to_release", { release_id: r2, type: "plan", document_ids: [plan2Doc], locale: "en", action_type: "publish" }));
  ok("…", await c.invoke("add_to_release", { release_id: r2, type: "article", document_ids: [artDoc], locale: "en", action_type: "publish" }));
  const partial = await c.invoke("release_publish", { release_id: r2 });
  equal("release_publish: partial, one released, one skipped", [partial.result?.state, partial.result?.published, partial.result?.skipped], ["partial", 1, 1]);
  equal("…the article skipped with its reason",
    (await entriesOf(r2)).map((a) => [a.entry_type, a.outcome, a.reason]).sort(), [["article", "skipped_invalid", 'Not in "Reviewed" yet'], ["plan", "published", null]]);
  const copy = await c.invoke("release_from_skipped", { release_id: r2 });
  ok("release_from_skipped", copy);
  equal("…a new planned release with the skipped article", [(await releaseRow(copy.result?.id))?.state, (await entriesOf(copy.result?.id)).map((a) => a.entry_type)],
    ["planned", ["article"]]);

  // An entry deleted: it leaves the planned release; the releases that ran keep their record.
  ok("delete the throwaway article", await c.invoke("delete_entries", { type: "article", document_ids: [artDoc], all_locales: true }));
  equal("…it left the planned release", (await entriesOf(copy.result?.id)).length, 0);
  equal("…the release that ran still names it", (await entriesOf(r2)).filter((a) => a.entry_type === "article").map((a) => a.outcome), ["skipped_invalid"]);

  // Clean-up: the planned release and the plans go (unpublished first by delete_entries).
  ok("delete_release the empty planned release", await c.invoke("delete_release", { release_id: copy.result?.id }));
  ok("delete the throwaway plans", await c.invoke("delete_entries", { type: "plan", document_ids: [planDoc, plan2Doc], all_locales: true }));
  c.close();
}

// Chunk 08: the Media Library's rows and refusals that need no bucket (CI has none, Q11): the
// seeded files and folders read, a used file can't be deleted, a client can't write an address,
// the folder and upload rules refuse, a reviewer uploads nothing, an author changes only their
// own files. Every write made here is undone. Spec: agents/chunks/08-media-library/notes/access.md
async function mediaProbe(token) {
  const s = await connect(api, token);
  let n = 0;
  // A filter of its own per read (see historyProbe): one more value in the `not_in` list each time.
  const list = async (conn, table, where = []) => rows(await conn.send({ t: "open_table", table, where: [...where, ["name", "not_in", [`zz-m-${++n}`]]], limit: 200 }));
  const files = await list(s, "files");
  check("the seeded files are served (43 from LaunchPad, maybe more uploaded since)", files.length >= 43, String(files.length));
  equal("the seeded folders in Home", (await list(s, "folders", [["parent_key", "eq", 0]])).map((r) => r.name).sort(), ["logos", "meta-images", "users"]);
  const launchpad = files.find((r) => r.name === "LaunchPad.jpg");
  check("LaunchPad.jpg is used (by SEO components)", (launchpad?.use_count ?? 0) > 0, JSON.stringify(launchpad?.use_count));
  check("its uses are listed", rows(await s.send({ t: "open_table", table: "file_usages", where: [["file_id", "eq", Number(launchpad?.id)]], limit: 50 })).length > 0, "no usage rows");
  refused("delete_media of a used file (must be refused, nothing deleted)",
    await s.invoke("delete_media", { file_ids: [Number(launchpad?.id)], folder_ids: [] }), /is used in/);
  refused("a client write of a file's address (must be refused: not writable)",
    await s.send({ t: "flash", table: "files", rid: String(launchpad?.id), patch: { url: "https://example.invalid/x.jpg" } }), /./);
  refused("a file name with a slash (must be refused by the hook)",
    await s.send({ t: "flash", table: "files", rid: String(launchpad?.id), patch: { name: "a/b.jpg" } }), /invalid characters/);
  refused("create_folder with a taken name (must be refused)", await s.invoke("create_folder", { name: "logos" }), /already exists here/);
  refused("create_folder with a slash (must be refused)", await s.invoke("create_folder", { name: "a/b" }), /can't contain/);
  refused("start_upload of an empty file (must be refused)", await s.invoke("start_upload", { name: "zz.png", content_type: "image/png", size: 0 }), /The file is empty/);
  refused("start_upload over the size limit (must be refused)", await s.invoke("start_upload", { name: "zz.mp4", content_type: "video/mp4", size: 900000000 }), /is larger than/);
  ok("media_settings", await s.invoke("media_settings", {}));
  const stamp = `zz-probe-${Date.now().toString(36)}`;
  const made = await s.invoke("create_folder", { name: stamp });
  ok("create_folder a throwaway folder", made);
  const fid = Number(made.result?.id);
  const logos = (await list(s, "folders", [["parent_key", "eq", 0]])).find((r) => r.name === "logos");
  ok("move it into logos", await s.invoke("move_media", { file_ids: [], folder_ids: [fid], to_folder_id: Number(logos?.id) }));
  ok("delete the throwaway folder", await s.invoke("delete_media", { file_ids: [], folder_ids: [fid] }));
  s.close();

  const emailOf = (role) => authorEmail.replace(/^ci-author@/, `ci-${role}@`);
  for (const role of ["reviewer", "author"]) {
    const anon = await connect(api);
    const signIn = await anon.invoke("sign_in", { email: role === "author" ? authorEmail : emailOf(role), password });
    anon.close();
    ok(`sign_in as the ${role}`, signIn);
    const c = await connect(api, signIn.result?.token);
    const someone = (await list(c, "files", [["name", "eq", "LaunchPad.jpg"]]))[0];
    check(`the ${role} reads files uploaded by others (Q5)`, Boolean(someone), "LaunchPad.jpg not visible");
    refused(`the ${role} can't change another person's file`,
      await c.send({ t: "flash", table: "files", rid: String(someone?.id), patch: { alternative_text: "zz" } }), /./);
    if (role === "reviewer") {
      refused("the reviewer can't upload", await c.invoke("start_upload", { name: "zz.png", content_type: "image/png", size: 10 }), /isn't allowed/);
      refused("the reviewer can't create folders", await c.invoke("create_folder", { name: `${stamp}-r` }), /isn't allowed/);
    } else {
      const f = await c.invoke("create_folder", { name: `${stamp}-a` });
      ok("the author creates a folder", f);
      refused("the author can't delete another person's file", await c.invoke("delete_media", { file_ids: [Number(someone?.id)], folder_ids: [] }), /only its uploader or an editor/);
      ok("the author deletes their own folder", await c.invoke("delete_media", { file_ids: [], folder_ids: [Number(f.result?.id)] }));
    }
    await signOutAndCheck(`sign_out the ${role}`, api, c, signIn.result?.token);
  }
}

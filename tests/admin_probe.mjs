// tests/admin_probe.mjs <api-url> [--signed-out-only]
// The `admin` API as the web admin uses it, against tests/seed.sql: refusals before sign-in, a
// refused wrong password, a real sign-in, the seeded list counts, the edit view's writes and
// refusals (chunk 02), component writes and refusals (chunk 04), sign-out ending the token.
// The admin to sign in as comes from the environment (CI_ADMIN_EMAIL, CI_ADMIN_PASSWORD), never
// from the command line. --signed-out-only runs the checks that need no password (a local run
// against the desktop's API); without it a missing password fails the probe.
import { connect, abort, check, ok, refused, equal, done, rows } from "./probe.mjs";

const api = process.argv[2] ?? abort("usage: node tests/admin_probe.mjs <api-url> [--signed-out-only]");
const signedOutOnly = process.argv.includes("--signed-out-only");
const email = process.env.CI_ADMIN_EMAIL;
const password = process.env.CI_ADMIN_PASSWORD;
if (!signedOutOnly && (!email || !password)) abort("CI_ADMIN_EMAIL and CI_ADMIN_PASSWORD must be set");

// Seeded list counts (tests/seed.sql): rows the list shows (`is_list_row`: the draft row on
// draft & publish types, every row on the others) per entity and locale; `null` for the types
// without locales (logo, redirection). Checked against the seed in SQL. list-view.md names
// article en 3, testimonial fr 0, category en 9.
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
// Chunk 04's component tables, one entity each.
const COMPONENTS = ["seos", "navbars", "footers", "links", "buttons", "perks", "people"];
equal("the schema lists the 12 content entities, the 7 component tables and the menu's waiting counts",
  tables.map((t) => t.name).sort(),
  [...LISTS.map(([t]) => t).filter((t, i, a) => a.indexOf(t) === i), ...COMPONENTS, "waiting_by_type"].sort());
const actionNames = (() => { try { return (JSON.parse(schema).actions ?? []).map((a) => a.name).sort(); } catch { return []; } })();
equal("the schema's actions", actionNames,
  ["check_uid", "clone_entry", "create_entry", "delete_entries", "describe_fields", "generate_uid", "sign_in", "sign_out"]);
// Saves are updates of the editable fields only (chunk 02): no column outside the form is writable.
const articleCols = tables.find((t) => t.name === "articles")?.columns ?? [];
equal("articles: the writable columns are the form's fields",
  articleCols.filter((c) => c.writable).map((c) => c.name).sort(), ["content", "description", "slug", "title"]);
const perkCols = tables.find((t) => t.name === "perks")?.columns ?? [];
equal("perks: the writable columns are its field, its parent columns and its position",
  perkCols.filter((c) => c.writable).map((c) => c.name).sort(), ["plan_additional_perks_id", "plan_perks_id", "position", "product_id", "text"]);
equal("plans: the component fields are has_many relations",
  (tables.find((t) => t.name === "plans")?.has_many ?? []).map((h) => [h.name, h.table, h.foreign_key]),
  [["translations", "plans", null], ["cta", "buttons", "plan_id"], ["perks", "perks", "plan_perks_id"], ["additional_perks", "perks", "plan_additional_perks_id"]]);
check("no table in the schema has a password column", !/password/i.test(JSON.stringify(tables)) && !schema.includes("password_hash"), "a password column is exposed");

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
    [["title", "string", false], ["description", "text", true], ["slug", "uid", false], ["content", "blocks", false], ["seo", "component", false]]);
  const gen = await s.invoke("generate_uid", { type: "article", field: "slug", locale: "en", values: { title: "Case Study: How AstroContent Launched" } });
  equal("generate_uid slugifies a title", gen.result?.value, "case-study-how-astro-content-launched");
  const taken = await s.invoke("check_uid", { type: "article", field: "slug", locale: "en", value: draft.slug });
  equal("check_uid: a draft's slug is taken for other entries", taken.result?.available, false);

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

  // The menu's dots: one row per type and locale (en, fr; none for logo and redirection);
  // the seed has one draft article, in English.
  const waiting = await s.send({ t: "open_table", table: "waiting_by_type", limit: 100 });
  ok("open waiting_by_type", waiting);
  const expected = {};
  for (const [table, locale] of LISTS) {
    const type = { articles: "article", categories: "category", faqs: "faq", logos: "logo", pages: "page", plans: "plan",
      products: "product", redirections: "redirection", testimonials: "testimonial" }[table] ?? table;
    expected[`${type}:${locale ?? ""}`] = type === "article" && locale === "en" ? 1 : 0;
  }
  equal("waiting entries per type and locale (the seed's one English draft article)",
    Object.fromEntries(rows(waiting).map((r) => [`${r.type}:${r.locale ?? ""}`, r.waiting])), expected);

  // delete_entries: its refusals only, so the seeded data stays as it is (the deletes
  // themselves are covered by tests/scenarios/delete-entries.yaml).
  refused("delete_entries on a table that isn't a content type (must be refused)",
    await s.invoke("delete_entries", { type: "admin_user", document_ids: ["zz-nothing"], all_locales: true }), /Unknown content type/);
  refused("delete_entries on an entry that doesn't exist (must be refused, nothing deleted)",
    await s.invoke("delete_entries", { type: "article", document_ids: ["zz-nothing"], locale: "en" }), /no longer exist/);

  ok("sign_out", await s.invoke("sign_out"));
  s.close();
  const after = await connect(api, token);
  check("the token is refused after sign_out", after.hello.t !== "welcome" || after.hello.anonymous === true, JSON.stringify(after.hello));
  after.close();
  done();
}

// tests/admin_probe.mjs <api-url> [--signed-out-only]
// The `admin` API as the web admin uses it, against tests/seed.sql: refusals before sign-in, a
// refused wrong password, a real sign-in, the seeded list counts, sign-out ending the token.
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
equal("the schema lists the 12 content entities and the menu's waiting counts",
  tables.map((t) => t.name).sort(),
  [...LISTS.map(([t]) => t).filter((t, i, a) => a.indexOf(t) === i), "waiting_by_type"].sort());
const actionNames = (() => { try { return (JSON.parse(schema).actions ?? []).map((a) => a.name).sort(); } catch { return []; } })();
equal("the schema's actions", actionNames, ["delete_entries", "sign_in", "sign_out"]);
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

  refused("a write to the read-only articles (must be refused)",
    await s.send({ t: "flash", table: "articles", patch: { title: "zz-check" } }));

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

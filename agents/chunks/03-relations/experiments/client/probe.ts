// Chunk 03 generated-key trial: plan -> product through @vantage-ui/client against the running
// admin API, signed in as Edna (editor, demo password docs/demo-accounts.md).
//   node probe.ts http://127.0.0.1:<port>
import { createVantage } from "@vantage-ui/client";
import { schema, type Schema } from "./vantage.gen.ts";

const base = process.argv[2];
let token: string | undefined;
const db = createVantage<Schema>({ schema, url: base.replace(/^http/, "ws") + "/v1/ws", token: () => token });
await db.ready;
const signIn = await db.run.sign_in.start({ email: "editor@contrapi.local", password: "contrapi-demo-2026" }).done;
if (!signIn.ok) throw new Error("sign-in: " + signIn.error.message);
token = (signIn.value as { token: string }).token;
await db.reconnect();

const out: string[] = [];
const v = (b: boolean | null) => (b ? "draft" : "pub");

// Every plan: its product name, and the product row the reference loads (same locale and version?).
const plans = await db.plans.where({ locale: ["en", "fr"] }).window(0, 50).whenLoaded();
if (plans.error) out.push(`plans window refused: ${plans.error}`);
let mismatches = 0;
for (const p of plans.items) {
  if (!p) continue;
  const prod = await p.product;
  const same = prod && prod.locale === p.locale && prod.is_list_row === p.is_list_row && prod.document_id === p.product_document_id;
  if (!same) mismatches++;
  out.push(`plan ${p.id} ${p.locale} ${v(p.is_list_row)} product.name=${p["product.name"]} -> product row ${prod?.id} ${prod?.locale} ${v(prod?.is_list_row ?? null)}${same ? "" : "  MISMATCH"}`);
}
out.push(`plans read: ${plans.items.length}, mismatches: ${mismatches}`);

// Every product: plans_count and the plans collection through the relation.
const products = await db.products.where({ locale: ["en", "fr"] }).window(0, 50).whenLoaded();
if (products.error) out.push(`products window refused: ${products.error}`);
for (const pr of products.items) {
  if (!pr) continue;
  const list = await pr.plans.load();
  const ids = list.map((x) => `${x.id}${x.is_list_row === pr.is_list_row && x.locale === pr.locale ? "" : "!"}`);
  out.push(`product ${pr.id} ${pr.locale} ${v(pr.is_list_row)} plans_count=${pr.plans_count} plans=[${ids.join(",")}]`);
}

// Linking from the plan side: set product_document_id on a draft, read it, put it back.
const draft = await db.plans.ref("2").load();
if (draft) {
  const was = draft.product_document_id;
  const r1 = await draft.patch({ product_document_id: "qa8nr6db29sixxeh0c9vwmyl" });
  const now = await db.plans.ref("2").load();
  out.push(`patch plan 2 -> Payload: ok=${r1.ok} ${r1.ok ? "" : r1.error.message} reads ${now?.["product.name"]}`);
  const r2 = await draft.patch({ product_document_id: was });
  out.push(`patch back: ok=${r2.ok}`);
  const r3 = await draft.patch({ is_list_row: false } as never);
  out.push(`patch is_list_row: ok=${r3.ok} ${r3.ok ? "" : r3.error.message}`);
}

// The known gap: inserting a plan through the relation (product.plans).
const mission = await db.products.ref("4").load();
if (mission) {
  try {
    const c = await (mission.plans as unknown as { create(v: object): Promise<{ ok: boolean; error?: { message: string } }> }).create({ name: "Via relation" });
    out.push(`create through product.plans: ok=${c.ok} ${c.ok ? "" : c.error?.message}`);
  } catch (e) {
    out.push(`create through product.plans threw: ${(e as Error).message}`);
  }
}

console.log(out.join("\n"));
await db.run.sign_out.start({}).done;
process.exit(0);

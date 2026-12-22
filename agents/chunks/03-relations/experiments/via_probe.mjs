// Experiment 1 (wire): open articles through `versions` (2-pair keys) and `translations` (1 pair), signed out.
const url = (process.argv[2] ?? "").replace(/^http/, "ws") + "/v1/ws";
const ws = new WebSocket(url);
let next = 1; const pending = new Map();
ws.onmessage = (m) => { const f = JSON.parse(m.data); if (f.id && pending.has(f.id) && f.t !== "members") { pending.get(f.id)(f); pending.delete(f.id); } };
const send = (frame) => new Promise((r) => { const id = next++; pending.set(id, r); ws.send(JSON.stringify({ ...frame, id })); setTimeout(() => r({ t: "timeout" }), 10000); });
await new Promise((r) => (ws.onopen = r));
console.log(JSON.stringify(await send({ t: "hello", protocol: 1 })).slice(0, 300));
for (const ref of ["translations", "versions"]) {
  const reply = await send({ t: "open_table", table: "articles", via: { table: "articles", id: process.argv[3] ?? "4", ref }, limit: 10 });
  console.log(ref, JSON.stringify({ t: reply.t, kind: reply.kind, message: reply.message, ids: reply.ids, recs: (reply.records ?? []).map((r) => [r.id, r.locale, r.document_id]) }));
}
ws.close();

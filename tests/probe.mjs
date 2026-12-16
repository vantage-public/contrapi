// tests/probe.mjs - what the probes share: a connection to the API over the raw WebSocket
// protocol (node 22+, no packages), and the checks that decide the probe's exit code. A probe
// that can't reach the server fails at once: a socket error, a close while a reply is pending,
// or a reply (or a run's end) that takes over 5 s exits 1 before any later check runs.
import { isDeepStrictEqual } from "node:util";

const REPLY_WAIT_MS = 5000;
let checks = 0, failed = 0;

export function abort(why) {
  console.log(`FAIL: ${why}`);
  process.exit(1);
}

// Opens /v1/ws and sends `hello` (with `token` when given). Resolves with the connection and the
// server's answer to `hello` (`welcome`, or the `error` a refused token gets); the caller checks it.
export function connect(apiUrl, token) {
  const url = apiUrl.replace(/^http/, "ws") + "/v1/ws";
  return new Promise((resolve) => {
    const ws = new WebSocket(url);
    const pending = new Map(), runs = new Map(), pushed = [];
    let id = 0, closing = false;
    const send = (frame) => new Promise((res) => {
      frame.id = ++id;
      const timer = setTimeout(() => abort(`no reply to ${frame.t} ${frame.table ?? frame.action ?? ""} in ${REPLY_WAIT_MS / 1000} s`), REPLY_WAIT_MS);
      pending.set(frame.id, (reply) => { clearTimeout(timer); res(reply); });
      ws.send(JSON.stringify(frame));
    });
    // Runs an action to its end: resolves with the last `run` frame (status done / failed / …),
    // or with the `error` an invoke the server refused outright gets.
    const invoke = (action, args = {}) => new Promise((res) => {
      const run = `probe-${action}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const timer = setTimeout(() => abort(`run of ${action} did not end in ${REPLY_WAIT_MS / 1000} s`), REPLY_WAIT_MS);
      const finish = (f) => { clearTimeout(timer); runs.delete(run); res(f); };
      runs.set(run, (f) => { if (f.status && f.status !== "running" && f.status !== "started") finish(f); });
      send({ t: "invoke", run, action, args }).then((reply) => { if (reply.t !== "result") finish(reply); });
    });
    ws.onmessage = (m) => {
      const f = JSON.parse(m.data);
      if (f.id && pending.has(f.id)) { pending.get(f.id)(f); pending.delete(f.id); }
      else if (f.t === "run" && runs.has(f.run)) runs.get(f.run)(f);
      else pushed.push(f);
    };
    ws.onerror = () => abort(`can't reach ${url}`);
    ws.onclose = () => { if (!closing && (pending.size || runs.size)) abort(`${url} closed the connection`); };
    ws.onopen = async () => {
      const hello = await send({ t: "hello", protocol: 1, ...(token ? { token } : {}) });
      resolve({ hello, send, invoke, pushed, close: () => { closing = true; ws.close(); } });
    };
  });
}

export function check(label, pass, detail) {
  checks++;
  if (!pass) failed++;
  console.log(`${pass ? "ok  " : "FAIL"} ${label}${pass ? "" : `: ${detail}`}`);
}

const outcome = (r) => `${r.t}${r.status ? ` ${r.status}` : ""}${r.message ? ` (${r.message})` : ""}${r.error?.message ? ` (${r.error.message})` : ""}`;

// A reply or a run's end that is not a refusal or a failure.
export function ok(label, reply) {
  const bad = ["rejected", "error", "timeout"].includes(reply.t) || (reply.t === "run" && reply.status !== "done");
  check(label, !bad, outcome(reply));
}

// A refusal: a `rejected` write, an `error` reply, or a run that failed; `match` tests its message.
export function refused(label, reply, match) {
  const message = reply.message ?? reply.error?.message ?? "";
  const isRefusal = reply.t === "rejected" || reply.t === "error" || (reply.t === "run" && reply.status === "failed");
  check(label, isRefusal && (!match || match.test(message)), outcome(reply));
}

export function equal(label, actual, expected) {
  check(label, isDeepStrictEqual(actual, expected), `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

export function done() {
  console.log(`${checks} checks, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

// The records of an open_table / open_records reply as a list (`records` may be a map by id).
export const rows = (reply) => (Array.isArray(reply.records) ? reply.records : Object.values(reply.records ?? {}));

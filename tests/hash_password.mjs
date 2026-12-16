// tests/hash_password.mjs: prints an argon2id hash (PHC string) of $CI_ADMIN_PASSWORD, the
// format session.set_password and hash_password() write into admin_user.password_hash and
// session.check_password verifies. The checks job stores it for a throwaway CI admin.
// Node 24.7+ (crypto.argon2Sync). Reads the password from the environment, never argv.
import { argon2Sync, randomBytes } from "node:crypto";

const password = process.env.CI_ADMIN_PASSWORD;
if (!password) { console.error("CI_ADMIN_PASSWORD is not set"); process.exit(1); }
if (typeof argon2Sync !== "function") { console.error(`node ${process.version} has no crypto.argon2Sync (needs 24.7+)`); process.exit(1); }

// OWASP's argon2id minimum, the Rust argon2 crate's defaults: 19 MiB, 2 passes, 1 lane.
const m = 19456, t = 2, p = 1;
const salt = randomBytes(16);
const hash = argon2Sync("argon2id", { message: password, nonce: salt, parallelism: p, tagLength: 32, memory: m, passes: t });
const b64 = (b) => b.toString("base64").replace(/=+$/, "");
process.stdout.write(`$argon2id$v=19$m=${m},t=${t},p=${p}$${b64(salt)}$${b64(hash)}`);

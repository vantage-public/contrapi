-- Sets the demo password (contrapi-demo-2026, docs/demo-accounts.md) on the seeded people of a
-- database that already has them, without reloading the seed. Demo databases only.
UPDATE admin_user
SET password_hash = '$argon2id$v=19$m=19456,t=2,p=1$9dn1Ylwgie4PatpOM2PI2A$6hDLfGt3ONKarEj0yfm4VS1lcF4eg+KrwjSSaW1t50s'
WHERE email LIKE '%@contrapi.local';

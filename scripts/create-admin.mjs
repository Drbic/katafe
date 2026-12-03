// Založí uživatele administrace s náhodným dočasným heslem (při prvním přihlášení se musí změnit).
// Použití:  node --env-file=.env.local scripts/create-admin.mjs <uzivatelske-jmeno> "<Zobrazované jméno>" [admin|staff]
import { randomBytes, scrypt } from "node:crypto";
import pg from "pg";

const [usernameArg, displayName, roleArg = "admin"] = process.argv.slice(2);
if (!usernameArg || !displayName || !["admin", "staff"].includes(roleArg)) {
  console.error('Použití: node --env-file=.env.local scripts/create-admin.mjs <jmeno> "<Zobrazované jméno>" [admin|staff]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("Chybí DATABASE_URL (spusťte s --env-file=.env.local).");
  process.exit(1);
}

const N = 16384, R = 8, P = 1;
const hash = (password) =>
  new Promise((resolve, reject) => {
    const salt = randomBytes(16);
    scrypt(password, salt, 64, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(`scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`),
    );
  });

// Bez zaměnitelných znaků (0/O, 1/l/I), aby se heslo dalo opsat.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const bytes = randomBytes(16);
const temp = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("") + "7";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const username = usernameArg.toLowerCase();
  const res = await client.query(
    `insert into app_users (username, display_name, password_hash, role, must_change_password)
     values ($1, $2, $3, $4, true) returning id`,
    [username, displayName, await hash(temp), roleArg],
  );
  console.log(`Uživatel vytvořen (${roleArg}): ${username}  [${res.rows[0].id}]`);
  console.log(`Dočasné heslo (zobrazí se jen teď): ${temp}`);
  console.log("Při prvním přihlášení bude vyžadována změna hesla.");
} catch (err) {
  if (err.code === "23505") console.error(`Uživatel „${usernameArg}“ už existuje.`);
  else console.error(err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}

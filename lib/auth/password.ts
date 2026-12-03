import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Hesla se ukládají jako scrypt hash se solí: scrypt$N$r$p$sůl$hash (base64).
const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEYLEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await derive(password, Buffer.from(saltB64, "base64"), Number(n), Number(r), Number(p));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Pro vyrovnání času odpovědi, když uživatel neexistuje (aby šlo jen těžko hádat jména). */
export async function fakeVerify(): Promise<void> {
  await derive("x", Buffer.alloc(16), N, R, P);
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) return "Heslo musí mít alespoň 10 znaků.";
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return "Heslo musí obsahovat písmeno i číslici.";
  return null;
}

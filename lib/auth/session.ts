import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { query, queryOne } from "@/lib/db/pool";

// Přihlášení drží serverová session: v cookie je jen náhodný token, v databázi jeho otisk.
// Díky tomu jde přihlášení kdykoli zrušit (odhlášení, deaktivace uživatele) a obsluha za barem
// zůstane přihlášená 30 dní od posledního použití.
export const SESSION_COOKIE = "katafe_admin_session";
const SESSION_DAYS = 30;

export type Role = "admin" | "staff";
export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  mustChangePassword: boolean;
};

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  await query("delete from app_sessions where expires_at < now()");
  await query(
    `insert into app_sessions (user_id, token_hash, expires_at, user_agent)
     values ($1, $2, now() + make_interval(days => $3), $4)`,
    [userId, sha256(token), SESSION_DAYS, ua],
  );
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function readSession(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await queryOne<{
    session_id: string;
    last_seen_at: Date;
    id: string;
    username: string;
    display_name: string;
    role: Role;
    must_change_password: boolean;
  }>(
    `select s.id as session_id, s.last_seen_at, u.id, u.username, u.display_name, u.role, u.must_change_password
       from app_sessions s join app_users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and u.active`,
    [sha256(token)],
  );
  if (!row) return null;
  // Prodloužení platnosti při používání (zapisuje se nejvýš jednou za hodinu).
  if (Date.now() - new Date(row.last_seen_at).getTime() > 60 * 60 * 1000) {
    await query(
      "update app_sessions set last_seen_at = now(), expires_at = now() + make_interval(days => $2) where id = $1",
      [row.session_id, SESSION_DAYS],
    );
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    mustChangePassword: row.must_change_password,
  };
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await query("delete from app_sessions where token_hash = $1", [sha256(token)]);
  store.delete({ name: SESSION_COOKIE, path: "/" });
  // starší přihlášení měla cookie jen pro /admin
  store.delete({ name: SESSION_COOKIE, path: "/admin" });
}

/** Odhlásí všechna zařízení uživatele (po změně hesla / deaktivaci). */
export async function destroyUserSessions(userId: string, exceptCurrent = false): Promise<void> {
  if (exceptCurrent) {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    await query("delete from app_sessions where user_id = $1 and token_hash <> $2", [userId, token ? sha256(token) : ""]);
  } else {
    await query("delete from app_sessions where user_id = $1", [userId]);
  }
}

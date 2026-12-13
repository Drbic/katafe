import "server-only";
import { query, queryOne, isUnique } from "@/lib/db/pool";
import { fakeVerify, hashPassword, validatePasswordStrength, verifyPassword } from "@/lib/auth/password";
import type { Role } from "@/lib/auth/session";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

type UserRow = {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: Role;
  active: boolean;
  failed_attempts: number;
  locked_until: Date | null;
};

export type LoginResult = { ok: true; userId: string; role: Role } | { ok: false; error: string };

export async function verifyLogin(usernameRaw: string, password: string): Promise<LoginResult> {
  const username = usernameRaw.trim().toLowerCase();
  const generic = "Nesprávné jméno nebo heslo.";
  const user = await queryOne<UserRow>("select * from app_users where username = $1", [username]);
  if (!user || !user.active) {
    await fakeVerify();
    return { ok: false, error: generic };
  }
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    return { ok: false, error: `Účet je kvůli opakovaným chybám na ${LOCK_MINUTES} minut uzamčený. Zkuste to později.` };
  }
  if (!(await verifyPassword(password, user.password_hash))) {
    const attempts = user.failed_attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await query(
        "update app_users set failed_attempts = 0, locked_until = now() + make_interval(mins => $2) where id = $1",
        [user.id, LOCK_MINUTES],
      );
    } else {
      await query("update app_users set failed_attempts = $2 where id = $1", [user.id, attempts]);
    }
    return { ok: false, error: generic };
  }
  await query("update app_users set failed_attempts = 0, locked_until = null where id = $1", [user.id]);
  return { ok: true, userId: user.id, role: user.role };
}

export type UserDTO = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
};

export async function listUsers(): Promise<UserDTO[]> {
  const rows = await query<{
    id: string; username: string; display_name: string; role: Role; active: boolean; must_change_password: boolean; created_at: Date;
  }>("select id, username, display_name, role, active, must_change_password, created_at from app_users order by role, username");
  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    role: r.role,
    active: r.active,
    mustChangePassword: r.must_change_password,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export type CreateUserInput = { username: string; displayName: string; role: Role; password: string };

export async function createUser(input: CreateUserInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,40}$/.test(username)) return { ok: false, error: "Uživatelské jméno: 2–40 znaků, malá písmena, číslice, tečka, pomlčka." };
  if (!input.displayName.trim()) return { ok: false, error: "Vyplňte jméno." };
  if (input.role !== "admin" && input.role !== "staff") return { ok: false, error: "Neplatná role." };
  const weak = validatePasswordStrength(input.password);
  if (weak) return { ok: false, error: weak };
  try {
    await query(
      "insert into app_users (username, display_name, password_hash, role, must_change_password) values ($1, $2, $3, $4, true)",
      [username, input.displayName.trim(), await hashPassword(input.password), input.role],
    );
    return { ok: true };
  } catch (err) {
    if (isUnique(err)) return { ok: false, error: "Takové uživatelské jméno už existuje." };
    throw err;
  }
}

/** Zbývající aktivní admin: nikdo nesmí zablokovat posledního správce. */
export async function activeAdminCount(excludeId?: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    "select count(*)::int as n from app_users where role = 'admin' and active and ($1::uuid is null or id <> $1)",
    [excludeId ?? null],
  );
  return row?.n ?? 0;
}

export async function setUserActive(id: string, active: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!active) {
    const target = await queryOne<{ role: Role }>("select role from app_users where id = $1", [id]);
    if (target?.role === "admin" && (await activeAdminCount(id)) === 0) {
      return { ok: false, error: "Nelze deaktivovat posledního aktivního správce." };
    }
  }
  await query("update app_users set active = $2 where id = $1", [id, active]);
  if (!active) await query("delete from app_sessions where user_id = $1", [id]);
  return { ok: true };
}

export async function setUserRole(id: string, role: Role): Promise<{ ok: true } | { ok: false; error: string }> {
  if (role === "staff") {
    const target = await queryOne<{ role: Role }>("select role from app_users where id = $1", [id]);
    if (target?.role === "admin" && (await activeAdminCount(id)) === 0) {
      return { ok: false, error: "Nelze odebrat roli poslednímu aktivnímu správci." };
    }
  }
  await query("update app_users set role = $2 where id = $1", [id, role]);
  return { ok: true };
}

/** Správce nastaví dočasné heslo; uživatel si při dalším přihlášení musí zvolit vlastní. */
export async function resetPassword(id: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const weak = validatePasswordStrength(password);
  if (weak) return { ok: false, error: weak };
  await query(
    "update app_users set password_hash = $2, must_change_password = true, failed_attempts = 0, locked_until = null where id = $1",
    [id, await hashPassword(password)],
  );
  await query("delete from app_sessions where user_id = $1", [id]);
  return { ok: true };
}

export async function changeOwnPassword(
  id: string,
  current: string,
  next: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await queryOne<{ password_hash: string }>("select password_hash from app_users where id = $1", [id]);
  if (!user || !(await verifyPassword(current, user.password_hash))) return { ok: false, error: "Současné heslo nesouhlasí." };
  const weak = validatePasswordStrength(next);
  if (weak) return { ok: false, error: weak };
  if (current === next) return { ok: false, error: "Nové heslo musí být jiné než současné." };
  await query("update app_users set password_hash = $2, must_change_password = false where id = $1", [id, await hashPassword(next)]);
  return { ok: true };
}

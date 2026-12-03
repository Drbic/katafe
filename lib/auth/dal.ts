import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { readSession, type Role, type SessionUser } from "@/lib/auth/session";

export const getCurrentUser = cache(readSession);

/** Pro stránky: nepřihlášeného pošle na přihlášení, uživatele s dočasným heslem na změnu hesla. */
export async function requireUser(opts: { allowPasswordChange?: boolean } = {}): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  if (user.mustChangePassword && !opts.allowPasswordChange) redirect("/admin/profil");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/admin");
  return user;
}

/** Chyba oprávnění ve Server Actions; vrací se hostovi jako srozumitelná zpráva. */
export class AuthError extends Error {}

/** Pro Server Actions a route handlery: ověří přihlášení (a případně roli) a vrátí uživatele. */
export async function actionUser(role?: Role): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Přihlášení vypršelo, přihlaste se prosím znovu.");
  if (user.mustChangePassword) throw new AuthError("Nejdřív si změňte dočasné heslo.");
  if (role && user.role !== role) throw new AuthError("K této akci nemáte oprávnění.");
  return user;
}

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { readSession, type Role, type SessionUser } from "@/lib/auth/session";

export const getCurrentUser = cache(readSession);

/**
 * Část webu, kam stránka patří:
 * - "admin" = administrace jen pro správce (majitele); účet obsluhy se přesměruje do Provozu,
 * - "provoz" = tablet za barem; pustí obsluhu i správce.
 */
export type Area = "admin" | "provoz";

const LOGIN: Record<Area, string> = { admin: "/admin/login", provoz: "/provoz/login" };
const PASSWORD: Record<Area, string> = { admin: "/admin/profil", provoz: "/provoz/heslo" };

/** Pro stránky: nepřihlášeného pošle na přihlášení dané části, uživatele s dočasným heslem na změnu hesla. */
export async function requireUser(opts: { allowPasswordChange?: boolean; area?: Area } = {}): Promise<SessionUser> {
  const area = opts.area ?? "admin";
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN[area]);
  // Administrace je jen pro správce: obsluha (účet tabletu) se do ní nedostane ani zadáním adresy.
  if (area === "admin" && user.role !== "admin") redirect("/provoz");
  if (user.mustChangePassword && !opts.allowPasswordChange) redirect(PASSWORD[area]);
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  return requireUser({ area: "admin" });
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

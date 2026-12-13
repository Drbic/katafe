"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, destroySession, destroyUserSessions } from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/dal";
import { changeOwnPassword, verifyLogin } from "@/lib/data/users";

export type FormState = { error?: string; ok?: string } | undefined;

/** Ze které části webu formulář přišel ("admin" = administrace, "provoz" = tablet). */
const areaOf = (form?: FormData) => (form?.get("area") === "provoz" ? "provoz" : "admin");

function revalidateAll() {
  revalidatePath("/admin", "layout");
  revalidatePath("/provoz", "layout");
}

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const area = areaOf(form);
  const username = String(form.get("username") ?? "");
  const password = String(form.get("password") ?? "");
  if (!username.trim() || !password) return { error: "Vyplňte jméno i heslo." };
  if (password.length > 200 || username.length > 80) return { error: "Nesprávné jméno nebo heslo." };
  const result = await verifyLogin(username, password);
  if (!result.ok) return { error: result.error };
  // Do administrace se smí jen správce; účet provozovny (tablet) se tu vůbec nepřihlásí.
  if (area === "admin" && result.role !== "admin") {
    return { error: "Tento účet je jen pro Provoz na tabletu. Do administrace přístup nemá." };
  }
  await createSession(result.userId);
  redirect(area === "provoz" ? "/provoz" : "/admin");
}

export async function logoutAction(form?: FormData): Promise<void> {
  const area = areaOf(form);
  await destroySession();
  revalidateAll();
  redirect(area === "provoz" ? "/provoz/login" : "/admin/login");
}

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const again = String(form.get("again") ?? "");
  if (next !== again) return { error: "Nová hesla se neshodují." };
  const result = await changeOwnPassword(user.id, current, next);
  if (!result.ok) return { error: result.error };
  await destroyUserSessions(user.id, true);
  // Rozložení si pamatuje "zamčený" stav z dočasného hesla – bez tohoto by zůstalo bez menu.
  revalidateAll();
  if (user.mustChangePassword) redirect(user.role === "admin" ? "/admin" : "/provoz");
  return { ok: "Heslo je změněné. Na ostatních zařízeních jste odhlášeni." };
}

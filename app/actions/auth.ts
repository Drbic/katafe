"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, destroySession, destroyUserSessions } from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/dal";
import { changeOwnPassword, verifyLogin } from "@/lib/data/users";

export type FormState = { error?: string; ok?: string } | undefined;

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "");
  const password = String(form.get("password") ?? "");
  if (!username.trim() || !password) return { error: "Vyplňte jméno i heslo." };
  if (password.length > 200 || username.length > 80) return { error: "Nesprávné jméno nebo heslo." };
  const result = await verifyLogin(username, password);
  if (!result.ok) return { error: result.error };
  await createSession(result.userId);
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  revalidatePath("/admin", "layout");
  redirect("/admin/login");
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
  // Rozložení administrace si pamatuje "zamčený" stav z dočasného hesla – bez tohoto by zůstalo bez menu.
  revalidatePath("/admin", "layout");
  if (user.mustChangePassword) redirect("/admin");
  return { ok: "Heslo je změněné. Na ostatních zařízeních jste odhlášeni." };
}

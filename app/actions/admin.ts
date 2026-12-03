"use server";

import { revalidatePath } from "next/cache";
import { AuthError, actionUser } from "@/lib/auth/dal";
import { saveFloor, type FloorZone } from "@/lib/data/floor";
import {
  saveException,
  saveWeeklyHours,
  deleteException,
  type HoursException,
  type WeeklyDay,
} from "@/lib/data/hours";
import {
  deleteAnnouncement,
  saveAnnouncement,
  setAnnouncementActive,
  type AnnouncementInput,
} from "@/lib/data/announcements";
import {
  activeAdminCount,
  createUser,
  resetPassword,
  setUserActive,
  setUserRole,
  type CreateUserInput,
} from "@/lib/data/users";
import type { Role } from "@/lib/auth/session";

type Result = { ok: true } | { ok: false; error: string };

async function adminOnly(fn: (userId: string) => Promise<Result>, after?: () => void): Promise<Result> {
  try {
    const user = await actionUser("admin");
    const res = await fn(user.id);
    if (res.ok) after?.();
    return res;
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    console.error("[admin action]", err);
    return { ok: false, error: "Něco se nepovedlo. Zkuste to prosím znovu." };
  }
}

/** Změna vlastností webu (otevírací doba, oznámení, uzavírky) se musí hned projevit na veřejném webu. */
const refreshSite = () => {
  revalidatePath("/");
  revalidatePath("/admin", "layout");
};

// ---------- plán stolů ----------
export async function saveFloorAction(zones: FloorZone[]): Promise<Result> {
  return adminOnly(() => saveFloor(zones), () => revalidatePath("/admin", "layout"));
}

// ---------- otevírací doba ----------
export async function saveHoursAction(days: WeeklyDay[]): Promise<Result> {
  return adminOnly(() => saveWeeklyHours(days), refreshSite);
}
export async function saveExceptionAction(input: Omit<HoursException, "id">): Promise<Result> {
  return adminOnly(() => saveException(input), refreshSite);
}
export async function deleteExceptionAction(id: string): Promise<Result> {
  return adminOnly(async () => {
    await deleteException(id);
    return { ok: true };
  }, refreshSite);
}

// ---------- oznámení ----------
export async function saveAnnouncementAction(input: AnnouncementInput): Promise<Result> {
  return adminOnly((userId) => saveAnnouncement(input, userId), refreshSite);
}
export async function toggleAnnouncementAction(id: string, active: boolean): Promise<Result> {
  return adminOnly(async () => {
    await setAnnouncementActive(id, active);
    return { ok: true };
  }, refreshSite);
}
export async function deleteAnnouncementAction(id: string): Promise<Result> {
  return adminOnly(async () => {
    await deleteAnnouncement(id);
    return { ok: true };
  }, refreshSite);
}

// ---------- uživatelé ----------
const usersChanged = () => revalidatePath("/admin/uzivatele");

export async function createUserAction(input: CreateUserInput): Promise<Result> {
  return adminOnly(() => createUser(input), usersChanged);
}
export async function setUserActiveAction(id: string, active: boolean): Promise<Result> {
  return adminOnly(async (me) => {
    if (id === me && !active) return { ok: false, error: "Sami sebe deaktivovat nelze." };
    return setUserActive(id, active);
  }, usersChanged);
}
export async function setUserRoleAction(id: string, role: Role): Promise<Result> {
  return adminOnly(async (me) => {
    if (id === me && role !== "admin" && (await activeAdminCount(me)) === 0) {
      return { ok: false, error: "Jste jediný správce, roli si odebrat nemůžete." };
    }
    return setUserRole(id, role);
  }, usersChanged);
}
export async function resetPasswordAction(id: string, password: string): Promise<Result> {
  return adminOnly(() => resetPassword(id, password), usersChanged);
}

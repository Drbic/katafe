"use server";

import { revalidatePath } from "next/cache";
import { AuthError, actionUser } from "@/lib/auth/dal";
import { saveFloor, type FloorZone } from "@/lib/data/floor";
import { closeDays, deleteExceptionsByIds, saveSimpleHours, setHolidayClosed, type HoursGroup } from "@/lib/data/hours";
import {
  deleteAnnouncement,
  saveAnnouncement,
  setAnnouncementActive,
  type AnnouncementInput,
} from "@/lib/data/announcements";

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
export async function saveHoursAction(input: { weekdays: HoursGroup; weekend: HoursGroup }): Promise<Result> {
  return adminOnly(() => saveSimpleHours(input), refreshSite);
}

/** Mimořádné uzavření; vrací, kolik rezervací na ty dny už je (ty se nezrušují, řeší se v Provozu). */
export async function closeDaysAction(dates: string[], reason: string): Promise<{ ok: true; existing: number } | { ok: false; error: string }> {
  let existing = 0;
  const res = await adminOnly(async () => {
    const r = await closeDays(dates, reason);
    if (r.ok) existing = r.existing;
    return r.ok ? { ok: true } : r;
  }, refreshSite);
  return res.ok ? { ok: true, existing } : res;
}
export async function removeClosuresAction(ids: string[]): Promise<Result> {
  return adminOnly(async () => {
    await deleteExceptionsByIds(ids);
    return { ok: true };
  }, refreshSite);
}
export async function setHolidayAction(date: string, name: string, closed: boolean): Promise<Result> {
  return adminOnly(() => setHolidayClosed(date, name, closed), refreshSite);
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


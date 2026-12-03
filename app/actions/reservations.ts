"use server";

import { revalidatePath } from "next/cache";
import { AuthError, actionUser } from "@/lib/auth/dal";
import { getFloor, type FloorZone } from "@/lib/data/floor";
import { getExceptions, getWeeklyHours, resolveDay } from "@/lib/data/hours";
import {
  approveReservation,
  changeStatus,
  createReservation,
  deleteReservation,
  getDateMarks,
  getOccupancy,
  getReservation,
  reassignTables,
  rejectReservation,
  searchReservations,
  updateReservation,
  type Actor,
  type OccupancyEntry,
} from "@/lib/data/reservations";
import { isIsoDate } from "@/lib/time";
import type { ReservationDTO, ReservationInput, Status } from "@/lib/reservation-types";

type Fail = { ok: false; error: string };
type Ok<T> = { ok: true } & T;

async function guard<T>(fn: (actor: Actor) => Promise<Ok<T> | Fail>, role?: "admin"): Promise<Ok<T> | Fail> {
  try {
    const user = await actionUser(role);
    const result = await fn({ id: user.id, name: user.displayName, source: "admin" });
    if (result.ok) revalidatePath("/admin", "layout");
    return result;
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    console.error("[admin action]", err);
    return { ok: false, error: "Něco se nepovedlo. Zkuste to prosím znovu." };
  }
}

/** "Celý den" (-1) = do zavírání v daný den. */
async function resolveDuration(date: string, start: number, duration: number): Promise<number> {
  if (duration !== -1) return duration;
  if (!isIsoDate(date)) return 90;
  const [weekly, ex] = await Promise.all([getWeeklyHours(), getExceptions(date, date)]);
  const day = resolveDay(date, weekly, ex);
  const close = day.closed || day.blocks.length === 0 ? 1440 : day.blocks[day.blocks.length - 1].to;
  return Math.max(30, Math.min(1440, close) - start);
}

export async function saveReservationAction(id: string | null, input: ReservationInput) {
  return guard<{ id: string }>(async (actor) => {
    const duration = await resolveDuration(input.date, input.startMin, input.durationMin);
    const full = { ...input, durationMin: duration };
    if (!id) return createReservation(full, actor);
    const r = await updateReservation(id, full, actor);
    return r.ok ? { ok: true as const, id } : r;
  });
}

export type Selection = { tableIds: string[]; extraTable: boolean; extraZoneId: string | null };

export async function approveAction(id: string, sel: Selection, durationMin?: number) {
  return guard<{ reservation: ReservationDTO }>(async (actor) => {
    const current = await getReservation(id);
    const duration = durationMin !== undefined && current ? await resolveDuration(current.date, current.startMin, durationMin) : undefined;
    return approveReservation(id, { ...sel, durationMin: duration }, actor);
  });
}

export async function rejectAction(id: string, reason: string) {
  return guard<{ reservation: ReservationDTO }>((actor) => rejectReservation(id, reason, actor));
}

export async function statusAction(id: string, to: Status) {
  return guard<{ reservation: ReservationDTO }>((actor) => changeStatus(id, to, actor));
}

export async function reassignAction(id: string, sel: Selection) {
  return guard<object>((actor) => reassignTables(id, sel, actor));
}

export async function deleteReservationAction(id: string) {
  return guard<object>((actor) => deleteReservation(id, actor), "admin");
}

// ---------- čtení pro dialogy ----------
export type PickerData = { zones: FloorZone[]; occupancy: OccupancyEntry[] };

export async function pickerDataAction(date: string, excludeId?: string): Promise<Ok<PickerData> | Fail> {
  try {
    await actionUser();
    if (!isIsoDate(date)) return { ok: false, error: "Neplatné datum." };
    const [zones, occupancy] = await Promise.all([getFloor(), getOccupancy(date, excludeId)]);
    return { ok: true, zones, occupancy };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    console.error("[pickerData]", err);
    return { ok: false, error: "Plán stolů se nepodařilo načíst." };
  }
}

export async function searchAction(q: string): Promise<Ok<{ results: ReservationDTO[] }> | Fail> {
  try {
    await actionUser();
    return { ok: true, results: await searchReservations(q) };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Hledání se nepovedlo." };
  }
}

export async function marksAction(from: string, to: string): Promise<Ok<{ marks: { date: string; count: number }[] }> | Fail> {
  try {
    await actionUser();
    if (!isIsoDate(from) || !isIsoDate(to)) return { ok: false, error: "Neplatné datum." };
    return { ok: true, marks: await getDateMarks(from, to) };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Kalendář se nepodařilo načíst." };
  }
}

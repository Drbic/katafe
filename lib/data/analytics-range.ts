// Pomocné funkce pro rozsah dat v analytice (bez databáze, použitelné i v prohlížeči).
import { addDays as addDaysIso, parseIso } from "@/lib/time";

/** Nejdelší rozsah vlastního období ve dnech. */
export const MAX_DAYS = 366;

export const addDays = addDaysIso;

/** Počet dní od–do včetně obou konců. */
export function daysBetween(from: string, to: string): number {
  const a = parseIso(from);
  const b = parseIso(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000) + 1;
}

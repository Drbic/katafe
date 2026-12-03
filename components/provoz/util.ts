// Pomůcky pro obrazovku Provoz (kalendář stolů × časových slotů).
import type { ReservationDTO } from "@/lib/reservation-types";

/** Jeden řádek kalendáře = 30 minut. */
export const SLOT_MIN = 30;
/** Výška jednoho řádku (px). Dost velká na prst. */
export const ROW_PX = 56;
/** Rezervace se při přesunu a změně délky "přilepují" po čtvrthodinách (a nejkratší je 15 minut). */
export const SNAP_MIN = 15;
export const snapMin = (min: number) => Math.round(min / SNAP_MIN) * SNAP_MIN;

export type Axis = { from: number; to: number };

/**
 * Časová osa dne: od otevření do zavření, rozšířená o rezervace, které by mimo ni zasahovaly
 * (např. akce po zavíračce). Začíná na celé hodině, aby tmavší čáry sedly na celé hodiny.
 */
export function computeAxis(
  day: { closed: boolean; blocks: { from: number; to: number }[] },
  items: { startMin: number; endMin: number }[],
): Axis {
  let from = 8 * 60;
  let to = 22 * 60;
  if (!day.closed && day.blocks.length > 0) {
    from = Math.min(...day.blocks.map((b) => b.from));
    to = Math.max(...day.blocks.map((b) => b.to));
  }
  for (const r of items) {
    from = Math.min(from, r.startMin);
    to = Math.max(to, r.endMin);
  }
  from = Math.max(0, Math.floor(from / 60) * 60);
  to = Math.min(1440, Math.ceil(to / SLOT_MIN) * SLOT_MIN);
  if (to - from < 4 * SLOT_MIN) to = Math.min(1440, from + 4 * SLOT_MIN);
  return { from, to };
}

export const slotCount = (a: Axis) => Math.ceil((a.to - a.from) / SLOT_MIN);
export const yOf = (min: number, a: Axis) => ((min - a.from) / SLOT_MIN) * ROW_PX;

/** Hledání bez ohledu na diakritiku a velikost písmen; telefon se hledá podle číslic. */
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const digits = (s: string) => s.replace(/\D/g, "");

export function matchesQuery(r: Pick<ReservationDTO, "guestName" | "phone">, q: string): boolean {
  const text = q.trim();
  if (text.length < 2) return true;
  if (strip(r.guestName).includes(strip(text))) return true;
  const d = digits(text);
  return d.length >= 3 && digits(r.phone).includes(d);
}

export const personsLabel = (n: number) => `${n} ${n === 1 ? "osoba" : n >= 2 && n <= 4 ? "osoby" : "osob"}`;

export const HOLDS_TABLE = (status: string) => status === "confirmed" || status === "seated";

// ---------- neuložené změny (návrh) ----------
/** Navržená změna rezervace: nový čas a přesuny jejích stolů (původní stůl → nový stůl). */
export type Draft = { startMin: number; endMin: number; moves: Record<string, string> };
export type Drafts = Record<string, Draft>;

export function effectiveTableIds(r: ReservationDTO, d?: Draft): string[] {
  return r.tables.map((t) => d?.moves[t.id] ?? t.id);
}

export function isNoopDraft(r: ReservationDTO, d: Draft): boolean {
  return d.startMin === r.startMin && d.endMin === r.endMin && Object.entries(d.moves).every(([from, to]) => from === to);
}

// ---------- barvy podle části dne ----------
/** Část dne podle začátku rezervace: brunch (do 12:00), odpoledne (12–17), večer (od 17:00). */
export type Daypart = "brunch" | "day" | "evening";
export const daypartOf = (startMin: number): Daypart => (startMin < 12 * 60 ? "brunch" : startMin < 17 * 60 ? "day" : "evening");
export const DAYPART_LABEL: Record<Daypart, string> = { brunch: "Brunch (do 12:00)", day: "Odpoledne (12–17)", evening: "Večer (od 17:00)" };

// Typy a pomůcky rezervací sdílené serverem i klientskými komponentami administrace.
import { hhmm } from "@/lib/time";

export type Status = "pending" | "confirmed" | "seated" | "completed" | "cancelled" | "rejected" | "no_show";
export type Source = "web" | "admin";

export const STATUS_LABEL: Record<Status, string> = {
  pending: "Čeká na schválení",
  confirmed: "Schváleno",
  seated: "Usazeno",
  completed: "Dokončeno",
  cancelled: "Zrušeno",
  rejected: "Zamítnuto",
  no_show: "Nedorazil",
};

/** Stavy, ve kterých rezervace drží stůl. */
export const BLOCKING_STATUSES: Status[] = ["confirmed", "seated"];
/** Stavy, které se počítají do "dnešních rezervací". */
export const ACTIVE_STATUSES: Status[] = ["pending", "confirmed", "seated", "completed"];

export const SOURCE_LABEL: Record<Source, string> = { web: "Web", admin: "Administrace" };

export const EVENT_LABEL: Record<string, string> = {
  created: "Vytvořeno",
  approved: "Schváleno",
  rejected: "Zamítnuto",
  cancelled: "Zrušeno",
  updated: "Upraveno",
  table_changed: "Změna stolu",
  status_changed: "Změna stavu",
  seated: "Host usazen",
  completed: "Dokončeno",
  deleted: "Smazáno",
  no_show: "Nedorazil",
};

export type ReservationTable = { id: string; label: string; zoneId: string; zoneName: string; capacity: number };

export type ReservationDTO = {
  id: string;
  status: Status;
  guestName: string;
  phone: string;
  email: string;
  partySize: number;
  date: string;
  startMin: number;
  durationMin: number;
  endMin: number;
  guestNote: string;
  staffNote: string;
  source: Source;
  extraTable: boolean;
  extraZoneId: string | null;
  extraZoneName: string | null;
  rejectReason: string;
  createdAt: string;
  tables: ReservationTable[];
};

export type ReservationInput = {
  guestName: string;
  phone: string;
  email: string;
  partySize: number;
  date: string;
  startMin: number;
  durationMin: number;
  guestNote: string;
  staffNote: string;
  tableIds: string[];
  extraTable: boolean;
  extraZoneId: string | null;
};

/** Přechody stavů, které obsluha smí provést. */
export const TRANSITIONS: Record<Status, Status[]> = {
  pending: ["confirmed", "rejected", "cancelled"],
  // Usazování hostů se už nepoužívá; "nedorazil" jde vrátit zpět (omyl).
  confirmed: ["completed", "cancelled", "no_show"],
  seated: ["completed", "cancelled", "no_show"],
  completed: [],
  cancelled: [],
  rejected: [],
  no_show: ["confirmed"],
};

export const DURATION_OPTIONS: { value: number; label: string }[] = [
  { value: 30, label: "30 minut" },
  { value: 60, label: "1 hodina" },
  { value: 90, label: "1,5 hodiny" },
  { value: 120, label: "2 hodiny" },
  { value: 150, label: "2,5 hodiny" },
  { value: 180, label: "3 hodiny" },
  { value: 240, label: "4 hodiny" },
  { value: -1, label: "Celý den (do zavírání)" },
];
/** Výchozí délka rezervace vytvořené obsluhou (většina rezervací je na hodinu). */
export const DEFAULT_DURATION = 60;

export function durationLabel(min: number): string {
  if (min >= 60 && min % 60 === 0) return `${min / 60} h`;
  if (min > 60) return `${Math.floor(min / 60)} h ${min % 60} min`;
  return `${min} min`;
}

export const timeRange = (start: number, end: number) => `${hhmm(start)} – ${hhmm(end)}`;

// ---------- přídavný stůl ----------
const EXTRA_RE = /^\[PŘÍDAVNÝ STŮL - [^\]]*\][^\n]*\n?/;

export function extraMarker(zoneName: string): string {
  return `[PŘÍDAVNÝ STŮL - ${zoneName}] Nutno připravit stůl a židle`;
}

/** Do interní poznámky přidá (nebo odebere / aktualizuje) značku přídavného stolu na prvním řádku. */
export function withExtraMarker(staffNote: string, extra: boolean, zoneName: string | null): string {
  const rest = staffNote.replace(EXTRA_RE, "").trim();
  if (!extra || !zoneName) return rest;
  return rest ? `${extraMarker(zoneName)}\n${rest}` : extraMarker(zoneName);
}

/** Interní poznámka bez automatické značky (ta se zobrazuje jako samostatný štítek). */
export function staffNoteWithoutMarker(staffNote: string): string {
  return staffNote.replace(EXTRA_RE, "").trim();
}

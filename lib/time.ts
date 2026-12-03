// Časové pomůcky. Podnik je v Chrudimi, takže všechno (datum rezervace, "dnes", otevírací doba)
// se počítá v pásmu Europe/Prague bez ohledu na pásmo serveru nebo prohlížeče.
// Datum je vždy řetězec "YYYY-MM-DD", čas je počet minut od půlnoci (0–1440).

export const TZ = "Europe/Prague";

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partsOf(d: Date) {
  const out: Record<string, string> = {};
  for (const p of partsFormat.formatToParts(d)) out[p.type] = p.value;
  return out;
}

export type PragueNow = { date: string; minutes: number; weekday: number };

/** Aktuální datum, minuty od půlnoci a den v týdnu (1 = pondělí … 7 = neděle) v Praze. */
export function pragueNow(d: Date = new Date()): PragueNow {
  const p = partsOf(d);
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: weekdayOf(date) };
}

export function parseIso(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseIso(s);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function toIso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parseIso(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return toIso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** 1 = pondělí … 7 = neděle. */
export function weekdayOf(iso: string): number {
  const { y, m, d } = parseIso(iso);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = neděle
  return wd === 0 ? 7 : wd;
}

/** Pražský offset od UTC v minutách v daném okamžiku (zima 60, léto 120). */
function offsetMinutes(at: Date): number {
  const p = partsOf(at);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** Okamžik odpovídající pražskému datu a času (např. začátek rezervace). */
export function pragueToDate(iso: string, minutes: number): Date {
  const { y, m, d } = parseIso(iso);
  const guess = Date.UTC(y, m - 1, d) + minutes * 60000;
  let t = guess - offsetMinutes(new Date(guess)) * 60000;
  const second = offsetMinutes(new Date(t));
  t = guess - second * 60000;
  return new Date(t);
}

/** "9:00" */
export function hm(min: number): string {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

/** "09:00" (a 1440 jako "24:00") */
export function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** "09:00" nebo "9:00" → minuty. Neplatný vstup vrací null. */
export function parseHM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (mi > 59 || h > 24 || (h === 24 && mi !== 0)) return null;
  return h * 60 + mi;
}

export const WEEKDAYS_SHORT = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
export const WEEKDAYS_LONG = ["Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota", "Neděle"];

import "server-only";
import { announcementImageUrl } from "@/lib/announcement-image";
import { query, tx } from "@/lib/db/pool";
import {
  WEEKDAYS_SHORT,
  addDays,
  hm,
  isIsoDate,
  pragueNow,
  pragueToDate,
  weekdayOf,
} from "@/lib/time";

// ---------- typy ----------
export type WeeklyDay = {
  weekday: number; // 1 = pondělí … 7 = neděle
  closed: boolean;
  openMin: number | null;
  closeMin: number | null;
  open2Min: number | null;
  close2Min: number | null;
  note: string | null;
  webFromMin: number | null; // první a poslední čas pro online rezervaci
  webToMin: number | null;
};

export type HoursException = {
  id: string;
  date: string;
  closed: boolean;
  openMin: number | null;
  closeMin: number | null;
  note: string | null;
  /** "manual" = mimořádné uzavření, "holiday" = přepínač u státního svátku. */
  kind: "manual" | "holiday";
};

export type Block = { from: number; to: number };
export type DayInfo = {
  date: string;
  closed: boolean;
  blocks: Block[];
  note: string | null;
  isException: boolean;
  webFrom: number | null;
  webTo: number | null;
};

export type Closure = { date: string; from: number; to: number; reason: string };
/** maxEnd = kdy v ten den (v daném bloku otevírací doby) zavíráme – delší pobyt nabídnout nejde. */
export type PublicSlot = { min: number; blocked: string | null; maxEnd: number };
export type PublicDay = { date: string; closed: boolean; note: string | null; slots: PublicSlot[] };
export type PublicAnnouncement = { id: string; title: string; body: string | null; validTo: string; imageUrl: string | null };

export type PublicConfig = {
  /** false = databáze není dostupná, web běží na záložních hodnotách a rezervace nejdou odeslat. */
  ok: boolean;
  days: PublicDay[];
  hoursLines: string[];
  hoursHero: string;
  weekly: WeeklyDay[];
  announcements: PublicAnnouncement[];
};

export const SLOT_STEP = 30;
/** Nejmenší délka rezervace, která se musí vejít do otevírací doby (online rezervace). */
export const MIN_STAY = 60;

// Záložní hodnoty, kdyby databáze nebyla dostupná (shodují se s výchozím nastavením).
const FALLBACK_WEEKLY: WeeklyDay[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  closed: false,
  openMin: weekday >= 6 ? 480 : 540,
  closeMin: weekday >= 6 ? 1320 : 1200,
  open2Min: null,
  close2Min: null,
  note: null,
  webFromMin: 540,
  webToMin: 990,
}));

// ---------- načítání ----------
type WeeklyRow = {
  weekday: number; closed: boolean; open_min: number | null; close_min: number | null;
  open2_min: number | null; close2_min: number | null; note: string | null; web_from_min: number | null; web_to_min: number | null;
};

export async function getWeeklyHours(): Promise<WeeklyDay[]> {
  const rows = await query<WeeklyRow>("select * from opening_hours order by weekday");
  const byDay = new Map(rows.map((r) => [r.weekday, r]));
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const r = byDay.get(weekday);
    if (!r) return { ...FALLBACK_WEEKLY[weekday - 1], closed: true };
    return {
      weekday,
      closed: r.closed,
      openMin: r.open_min,
      closeMin: r.close_min,
      open2Min: r.open2_min,
      close2Min: r.close2_min,
      note: r.note,
      webFromMin: r.web_from_min,
      webToMin: r.web_to_min,
    };
  });
}

export async function getExceptions(from?: string, to?: string): Promise<HoursException[]> {
  const rows = await query<{
    id: string; ex_date: string; closed: boolean; open_min: number | null; close_min: number | null; note: string | null; kind: "manual" | "holiday";
  }>(
    "select * from hours_exceptions where ($1::date is null or ex_date >= $1) and ($2::date is null or ex_date <= $2) order by ex_date",
    [from ?? null, to ?? null],
  );
  return rows.map((r) => ({ id: r.id, date: r.ex_date, closed: r.closed, openMin: r.open_min, closeMin: r.close_min, note: r.note, kind: r.kind }));
}

// ---------- výpočet dne ----------
function clamp(n: number, lo: number, hi: number) {
  return Math.min(Math.max(n, lo), hi);
}

export function resolveDay(date: string, weekly: WeeklyDay[], exceptions: HoursException[]): DayInfo {
  const w = weekly.find((d) => d.weekday === weekdayOf(date)) ?? { ...FALLBACK_WEEKLY[0], closed: true };
  const ex = exceptions.find((e) => e.date === date);
  let blocks: Block[] = [];
  let closed: boolean;
  let note: string | null;
  if (ex) {
    closed = ex.closed;
    note = ex.note;
    if (!ex.closed && ex.openMin !== null && ex.closeMin !== null) blocks = [{ from: ex.openMin, to: ex.closeMin }];
  } else {
    closed = w.closed;
    note = w.note;
    if (!w.closed && w.openMin !== null && w.closeMin !== null) {
      blocks.push({ from: w.openMin, to: w.closeMin });
      if (w.open2Min !== null && w.close2Min !== null) blocks.push({ from: w.open2Min, to: w.close2Min });
    }
  }
  if (closed || blocks.length === 0) return { date, closed: true, blocks: [], note, isException: Boolean(ex), webFrom: null, webTo: null };
  const first = blocks[0].from;
  const last = blocks[blocks.length - 1].to;
  const webFrom = clamp(w.webFromMin ?? first, first, last);
  const webTo = clamp(w.webToMin ?? last - MIN_STAY, first, last - MIN_STAY);
  return { date, closed: false, blocks, note, isException: Boolean(ex), webFrom, webTo };
}

/** Časy, na které lze online rezervovat (bez výluk a bez ohledu na aktuální čas). */
export function bookableStarts(day: DayInfo): number[] {
  if (day.closed || day.webFrom === null || day.webTo === null) return [];
  const out: number[] = [];
  for (let t = day.webFrom; t <= day.webTo; t += SLOT_STEP) {
    if (day.blocks.some((b) => t >= b.from && t + MIN_STAY <= b.to)) out.push(t);
  }
  return out;
}

/** Konec bloku otevírací doby, ve kterém rezervace začíná (nebo null, když v tu dobu zavřeno). */
export function blockEndFor(day: DayInfo, start: number): number | null {
  const b = day.blocks.find((x) => start >= x.from && start < x.to);
  return b ? b.to : null;
}

export function closureFor(closures: Closure[], date: string, start: number): string | null {
  const hit = closures.find((c) => c.date === date && start < c.to && start + MIN_STAY > c.from);
  return hit ? hit.reason : null;
}

// ---------- výluky z oznámení ----------
type AnnouncementRow = {
  id: string; title: string; body: string | null; valid_from: Date; valid_to: Date; display_type: "banner" | "modal"; blocks_reservations: boolean;
};

function closuresFromAnnouncements(rows: AnnouncementRow[], dates: string[]): Closure[] {
  const out: Closure[] = [];
  for (const r of rows) {
    if (!r.blocks_reservations) continue;
    const vf = new Date(r.valid_from).getTime();
    const vt = new Date(r.valid_to).getTime();
    for (const date of dates) {
      const dayStart = pragueToDate(date, 0).getTime();
      const dayEnd = pragueToDate(addDays(date, 1), 0).getTime();
      const s = Math.max(vf, dayStart);
      const e = Math.min(vt, dayEnd);
      if (e <= s) continue;
      const from = s === dayStart ? 0 : pragueNow(new Date(s)).minutes;
      const to = e === dayEnd ? 1440 : pragueNow(new Date(e)).minutes;
      out.push({ date, from, to, reason: r.title });
    }
  }
  return out;
}

export async function getActiveAnnouncementRows(at: Date = new Date()): Promise<(AnnouncementRow & { image_at: Date | null })[]> {
  return query<AnnouncementRow & { image_at: Date | null }>(
    `select a.id, a.title, a.body, a.valid_from, a.valid_to, a.display_type, a.blocks_reservations, i.updated_at as image_at
       from announcements a left join announcement_images i on i.announcement_id = a.id
      where a.active and a.valid_from <= $1 and a.valid_to > $1 order by a.valid_from desc`,
    [at],
  );
}

/** Výluky, které zasahují do daných dnů (i budoucí – oznámení ještě nemusí být vidět). */
export async function getClosures(dates: string[]): Promise<Closure[]> {
  if (dates.length === 0) return [];
  const from = pragueToDate(dates[0], 0);
  const to = pragueToDate(addDays(dates[dates.length - 1], 1), 0);
  const rows = await query<AnnouncementRow>(
    "select id, title, body, valid_from, valid_to, display_type, blocks_reservations from announcements where active and blocks_reservations and valid_to > $1 and valid_from < $2",
    [from, to],
  );
  return closuresFromAnnouncements(rows, dates);
}

// ---------- formátování ----------
function dayKey(d: WeeklyDay): string {
  return d.closed ? "closed" : `${d.openMin}-${d.closeMin}|${d.open2Min ?? ""}-${d.close2Min ?? ""}|${d.note ?? ""}`;
}

function dayRange(d: WeeklyDay): string {
  const first = `${hm(d.openMin ?? 0)}–${hm(d.closeMin ?? 0)}`;
  return d.open2Min !== null && d.close2Min !== null ? `${first}, ${hm(d.open2Min)}–${hm(d.close2Min)}` : first;
}

/** "Po–Pá 9:00–20:00", "So–Ne 8:00–22:00" – dny se stejnou dobou se spojí. */
export function formatHoursLines(weekly: WeeklyDay[], withNotes = true): string[] {
  const lines: string[] = [];
  let i = 0;
  while (i < weekly.length) {
    let j = i;
    while (j + 1 < weekly.length && dayKey(weekly[j + 1]) === dayKey(weekly[i])) j++;
    const label = i === j ? WEEKDAYS_SHORT[i] : `${WEEKDAYS_SHORT[i]}–${WEEKDAYS_SHORT[j]}`;
    const d = weekly[i];
    lines.push(d.closed ? `${label} zavřeno` : `${label} ${dayRange(d)}${withNotes && d.note ? ` (${d.note})` : ""}`);
    i = j + 1;
  }
  return lines;
}

const SCHEMA_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const schemaTime = (min: number) => (min >= 1440 ? "23:59" : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);

/** Strukturovaná data pro vyhledávače (schema.org OpeningHoursSpecification). */
export function openingHoursSpec(weekly: WeeklyDay[]) {
  const out: { "@type": string; dayOfWeek: string; opens: string; closes: string }[] = [];
  for (const d of weekly) {
    if (d.closed) continue;
    const pairs: [number | null, number | null][] = [[d.openMin, d.closeMin], [d.open2Min, d.close2Min]];
    for (const [o, c] of pairs) {
      if (o === null || c === null) continue;
      out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: SCHEMA_DAYS[d.weekday - 1], opens: schemaTime(o), closes: schemaTime(c) });
    }
  }
  return out;
}

// ---------- veřejná konfigurace pro web ----------
/** Kolik dní dopředu se dá rezervovat online (3 měsíce). */
export const PUBLIC_DAYS = 90;

function buildConfig(weekly: WeeklyDay[], exceptions: HoursException[], closures: Closure[], announcements: PublicAnnouncement[], ok: boolean): PublicConfig {
  const today = pragueNow().date;
  const days: PublicDay[] = [];
  for (let i = 0; i < PUBLIC_DAYS; i++) {
    const date = addDays(today, i);
    const info = resolveDay(date, weekly, exceptions);
    days.push({
      date,
      closed: info.closed,
      note: info.note,
      slots: bookableStarts(info).map((min) => ({ min, blocked: closureFor(closures, date, min), maxEnd: blockEndFor(info, min) ?? min + MIN_STAY })),
    });
  }
  const lines = formatHoursLines(weekly);
  return { ok, days, hoursLines: lines, hoursHero: lines.join(" · "), weekly, announcements };
}

/** Vše, co veřejný web potřebuje z administrace: hodiny, výluky, oznámení. Při výpadku databáze vrací záložní hodnoty. */
export async function getPublicConfig(): Promise<PublicConfig> {
  try {
    const today = pragueNow().date;
    const dates = Array.from({ length: PUBLIC_DAYS }, (_, i) => addDays(today, i));
    const [weekly, exceptions, closures, active] = await Promise.all([
      getWeeklyHours(),
      getExceptions(dates[0], dates[dates.length - 1]),
      getClosures(dates),
      getActiveAnnouncementRows(),
    ]);
    const announcements: PublicAnnouncement[] = active.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      validTo: new Date(a.valid_to).toISOString(),
      imageUrl: a.image_at ? announcementImageUrl(a.id, a.image_at) : null,
    }));
    return buildConfig(weekly, exceptions, closures, announcements, true);
  } catch (err) {
    console.error("getPublicConfig: databáze není dostupná, používám záložní hodnoty:", err);
    return buildConfig(FALLBACK_WEEKLY, [], [], [], false);
  }
}

// ---------- úpravy (jen správce) ----------
function validBlock(open: number | null, close: number | null): boolean {
  return open !== null && close !== null && Number.isInteger(open) && Number.isInteger(close) && open >= 0 && close <= 1440 && close > open;
}

export function validateWeekly(days: WeeklyDay[]): string | null {
  if (days.length !== 7) return "Chybí některý den v týdnu.";
  for (const d of days) {
    const name = WEEKDAYS_SHORT[d.weekday - 1];
    if (d.closed) continue;
    if (!validBlock(d.openMin, d.closeMin)) return `${name}: otevírací doba musí končit později, než začíná (nejpozději ve 24:00).`;
    if (d.open2Min !== null || d.close2Min !== null) {
      if (!validBlock(d.open2Min, d.close2Min)) return `${name}: druhý blok musí končit později, než začíná.`;
      if ((d.open2Min as number) < (d.closeMin as number)) return `${name}: druhý blok musí začínat až po skončení prvního.`;
    }
    if (d.webFromMin !== null || d.webToMin !== null) {
      if (d.webFromMin === null || d.webToMin === null || d.webToMin < d.webFromMin || d.webToMin > 1439) {
        return `${name}: online rezervace – poslední čas nesmí být dřív než první.`;
      }
    }
    if (d.note && d.note.length > 120) return `${name}: poznámka je příliš dlouhá.`;
  }
  return null;
}

export async function saveWeeklyHours(days: WeeklyDay[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const error = validateWeekly(days);
  if (error) return { ok: false, error };
  await tx(async (c) => {
    for (const d of days) {
      await c.query(
        `insert into opening_hours (weekday, closed, open_min, close_min, open2_min, close2_min, note, web_from_min, web_to_min)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         on conflict (weekday) do update set closed = excluded.closed, open_min = excluded.open_min, close_min = excluded.close_min,
           open2_min = excluded.open2_min, close2_min = excluded.close2_min, note = excluded.note,
           web_from_min = excluded.web_from_min, web_to_min = excluded.web_to_min`,
        [
          d.weekday,
          d.closed,
          d.closed ? null : d.openMin,
          d.closed ? null : d.closeMin,
          d.closed ? null : d.open2Min,
          d.closed ? null : d.close2Min,
          d.note?.trim() || null,
          d.closed ? null : d.webFromMin,
          d.closed ? null : d.webToMin,
        ],
      );
    }
  });
  return { ok: true };
}

export async function saveException(input: Omit<HoursException, "id">): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isIsoDate(input.date)) return { ok: false, error: "Neplatné datum." };
  if (!input.closed && !validBlock(input.openMin, input.closeMin)) {
    return { ok: false, error: "Otevírací doba musí končit později, než začíná (nejpozději ve 24:00)." };
  }
  await query(
    `insert into hours_exceptions (ex_date, closed, open_min, close_min, note) values ($1,$2,$3,$4,$5)
     on conflict (ex_date) do update set closed = excluded.closed, open_min = excluded.open_min, close_min = excluded.close_min, note = excluded.note`,
    [input.date, input.closed, input.closed ? null : input.openMin, input.closed ? null : input.closeMin, input.note?.trim() || null],
  );
  return { ok: true };
}

export async function deleteException(id: string): Promise<void> {
  await query("delete from hours_exceptions where id = $1", [id]);
}

// ---------- jednoduchá správa: Po–Pá, So–Ne, mimořádná uzavření, svátky ----------
export type HoursGroup = { open: boolean; openMin: number; closeMin: number };

/** Otevírací doba po skupinách dnů: Po–Pá a So–Ne. Druhý blok, poznámky ani zvláštní okno pro online rezervace se nepoužívají. */
export async function saveSimpleHours(input: { weekdays: HoursGroup; weekend: HoursGroup }): Promise<{ ok: true } | { ok: false; error: string }> {
  const days: WeeklyDay[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const g = weekday <= 5 ? input.weekdays : input.weekend;
    return {
      weekday,
      closed: !g.open,
      openMin: g.open ? g.openMin : null,
      closeMin: g.open ? g.closeMin : null,
      open2Min: null,
      close2Min: null,
      note: null,
      webFromMin: null,
      webToMin: null,
    };
  });
  return saveWeeklyHours(days);
}

/** Mimořádné uzavření vybraných dní (s důvodem). Vrací, kolik aktivních rezervací na ty dny už je. */
export async function closeDays(dates: string[], reason: string): Promise<{ ok: true; existing: number } | { ok: false; error: string }> {
  const text = reason.trim();
  if (!text) return { ok: false, error: "Vyberte nebo napište důvod uzavření." };
  if (text.length > 120) return { ok: false, error: "Důvod je příliš dlouhý (max 120 znaků)." };
  const unique = [...new Set(dates)];
  if (unique.length === 0) return { ok: false, error: "Vyberte alespoň jeden den." };
  if (unique.length > 120 || unique.some((d) => !isIsoDate(d))) return { ok: false, error: "Neplatné dny." };
  const today = pragueNow().date;
  if (unique.some((d) => d < today)) return { ok: false, error: "Zavřít jde jen dnešek a dny v budoucnosti." };
  await query(
    `insert into hours_exceptions (ex_date, closed, open_min, close_min, note, kind)
     select d, true, null, null, $2, 'manual' from unnest($1::date[]) d
     on conflict (ex_date) do update set closed = true, open_min = null, close_min = null, note = excluded.note, kind = 'manual'`,
    [unique, text],
  );
  const res = await query<{ n: number }>(
    "select count(*)::int as n from reservations where res_date = any($1::date[]) and status in ('pending', 'confirmed')",
    [unique],
  );
  return { ok: true, existing: res[0]?.n ?? 0 };
}

export async function deleteExceptionsByIds(ids: string[]): Promise<void> {
  const valid = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (valid.length) await query("delete from hours_exceptions where id = any($1::uuid[])", [valid]);
}

/** Státní svátek: zavřeno = výjimka na ten den, otevřeno = platí běžná otevírací doba (výjimka se smaže). */
export async function setHolidayClosed(date: string, name: string, closed: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isIsoDate(date)) return { ok: false, error: "Neplatné datum." };
  if (closed) {
    // ruční uzavření na stejný den má přednost, svátek ho nepřepíše
    await query(
      `insert into hours_exceptions (ex_date, closed, note, kind) values ($1, true, $2, 'holiday')
       on conflict (ex_date) do nothing`,
      [date, name.slice(0, 120)],
    );
  } else {
    await query("delete from hours_exceptions where ex_date = $1 and kind = 'holiday'", [date]);
  }
  return { ok: true };
}

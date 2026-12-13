import { query } from "@/lib/db/pool";
import { addDays, daysBetween, MAX_DAYS } from "./analytics-range";
import { parseIso } from "@/lib/time";

type Row = { res_date: string; start_min: number; party_size: number; status: string; source: string; guest_name: string; phone: string };

export type Stat = { value: number; prev: number };
export type Bar = { label: string; value: number; guests: number; title: string };
export type Count = { label: string; value: number };
export type TopGuest = { name: string; phone: string; count: number; noShow: number };

export type Analytics = {
  days: number;
  from: string;
  to: string;
  stats: { booked: Stat; guests: Stat; noShow: Stat; cancelled: Stat; noShowRate: number };
  bars: Bar[];
  barsByWeek: boolean;
  byWeekday: Bar[];
  heat: { hours: number[]; rows: { weekday: number; cells: number[] }[]; max: number };
  sizes: Count[];
  sources: Count[];
  topGuests: TopGuest[];
};

const BOOKED = new Set(["confirmed", "completed", "no_show"]);
const dm = (iso: string) => {
  const { m, d } = parseIso(iso);
  return `${d}. ${m}.`;
};
const weekdayIdx = (iso: string) => {
  const { y, m, d } = parseIso(iso);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 6 : wd - 1; // 0 = pondělí
};

function summarize(rows: Row[]) {
  let booked = 0;
  let guests = 0;
  let noShow = 0;
  let cancelled = 0;
  for (const r of rows) {
    if (BOOKED.has(r.status)) {
      booked += 1;
      if (r.status === "no_show") noShow += 1;
      else guests += r.party_size;
    } else if (r.status === "cancelled" || r.status === "rejected") cancelled += 1;
  }
  return { booked, guests, noShow, cancelled };
}

/** Přehled rezervací za období od–do (včetně) a srovnání s předchozím obdobím stejné délky. */
export async function getAnalytics(from: string, to: string): Promise<Analytics> {
  const period = Math.min(Math.max(daysBetween(from, to), 1), MAX_DAYS);
  const prevFrom = addDays(from, -period);

  const all = await query<Row>(
    `select res_date::text as res_date, start_min, party_size, status, source, guest_name, phone
       from reservations where res_date between $1::date and $2::date`,
    [prevFrom, addDays(from, period - 1)],
  );
  const cur = all.filter((r) => r.res_date >= from);
  const prev = all.filter((r) => r.res_date < from);
  const a = summarize(cur);
  const b = summarize(prev);

  const booked = cur.filter((r) => BOOKED.has(r.status));

  // sloupce: po dnech, u tří měsíců po týdnech
  const dates = Array.from({ length: period }, (_, i) => addDays(from, i));
  const barsByWeek = period > 31;
  const bucketCount = barsByWeek ? Math.ceil(period / 7) : period;
  const bars: Bar[] = Array.from({ length: bucketCount }, (_, i) => {
    const start = dates[barsByWeek ? i * 7 : i];
    const end = barsByWeek ? dates[Math.min(i * 7 + 6, period - 1)] : start;
    return { label: dm(start), value: 0, guests: 0, title: barsByWeek ? `${dm(start)} – ${dm(end)}` : dm(start) };
  });
  const dayIndex = new Map(dates.map((d, i) => [d, i]));
  for (const r of booked) {
    const idx = dayIndex.get(r.res_date);
    if (idx === undefined) continue;
    const bar = bars[barsByWeek ? Math.floor(idx / 7) : idx];
    bar.value += 1;
    if (r.status !== "no_show") bar.guests += r.party_size;
  }

  // součty podle dne v týdnu
  const byWeekday: Bar[] = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"].map((label) => ({ label, value: 0, guests: 0, title: label }));
  for (const r of booked) {
    const w = byWeekday[weekdayIdx(r.res_date)];
    w.value += 1;
    if (r.status !== "no_show") w.guests += r.party_size;
  }

  // vytíženost: hosté podle dne v týdnu a hodiny začátku
  const hourOf = (r: Row) => Math.floor(r.start_min / 60);
  const hoursSeen = booked.map(hourOf);
  const minH = Math.min(9, ...(hoursSeen.length ? hoursSeen : [9]));
  const maxH = Math.max(19, ...(hoursSeen.length ? hoursSeen : [19]));
  const hours = Array.from({ length: maxH - minH + 1 }, (_, i) => minH + i);
  const grid = Array.from({ length: 7 }, () => hours.map(() => 0));
  for (const r of booked) {
    if (r.status === "no_show") continue;
    grid[weekdayIdx(r.res_date)][hourOf(r) - minH] += r.party_size;
  }
  const max = Math.max(0, ...grid.flat());

  // velikosti skupin a zdroje
  const sizeMap = new Map<string, number>();
  for (const r of booked) {
    const key = r.party_size >= 7 ? "7+" : String(r.party_size);
    sizeMap.set(key, (sizeMap.get(key) ?? 0) + 1);
  }
  const sizes: Count[] = ["1", "2", "3", "4", "5", "6", "7+"].map((k) => ({ label: k === "1" ? "1 host" : `${k} hosté`, value: sizeMap.get(k) ?? 0 })).filter((s) => s.value > 0);
  const web = booked.filter((r) => r.source === "web").length;
  const sources: Count[] = [
    { label: "Web", value: web },
    { label: "Obsluha (telefon, osobně)", value: booked.length - web },
  ];

  // nejčastější hosté: podle telefonu, jinak podle jména
  const guestMap = new Map<string, TopGuest>();
  for (const r of booked) {
    const tel = r.phone.replace(/\D/g, "");
    const key = tel.length >= 6 ? `t:${tel.slice(-9)}` : `n:${r.guest_name.trim().toLowerCase()}`;
    const g = guestMap.get(key) ?? { name: r.guest_name, phone: r.phone, count: 0, noShow: 0 };
    g.count += 1;
    if (r.status === "no_show") g.noShow += 1;
    guestMap.set(key, g);
  }
  const topGuests = [...guestMap.values()].sort((x, y) => y.count - x.count || x.name.localeCompare(y.name, "cs")).slice(0, 5);

  return {
    days: period,
    from,
    to: addDays(from, period - 1),
    stats: {
      booked: { value: a.booked, prev: b.booked },
      guests: { value: a.guests, prev: b.guests },
      noShow: { value: a.noShow, prev: b.noShow },
      cancelled: { value: a.cancelled, prev: b.cancelled },
      noShowRate: a.booked ? Math.round((a.noShow / a.booked) * 100) : 0,
    },
    bars,
    barsByWeek,
    byWeekday,
    heat: { hours, rows: grid.map((cells, i) => ({ weekday: i, cells })), max },
    sizes,
    sources,
    topGuests,
  };
}

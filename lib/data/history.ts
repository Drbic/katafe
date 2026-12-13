import "server-only";
import { query } from "@/lib/db/pool";
import { isIsoDate } from "@/lib/time";
import type { Source } from "@/lib/reservation-types";

export type HistoryChange = { field: string; label: string; from: string; to: string };

export type HistoryEvent = {
  id: number;
  type: string;
  source: Source;
  actorName: string;
  at: string; // ISO instant, formátuje se v prohlížeči/serveru v pražském čase
  changes: HistoryChange[];
  note: string;
};

export type HistorySummary = {
  guestName: string;
  phone: string;
  partySize: number;
  date: string;
  startMin: number;
  durationMin: number;
  status: string;
  tables: string[];
  extraTable: boolean;
  extraZone: string | null;
};

export type HistoryCard = {
  reservationId: string;
  exists: boolean; // rezervace může být smazána, historie zůstává
  summary: HistorySummary;
  lastAt: string;
  events: HistoryEvent[];
};

export type HistoryFilter = {
  q?: string;
  /** Den, kdy se událost stala (pražský čas). */
  day?: string;
  limit?: number;
};

type Row = {
  id: number; reservation_id: string; event_type: string; source: Source; actor_name: string | null;
  summary: HistorySummary; changes: HistoryChange[]; note: string | null; created_at: Date; exists: boolean;
};

/** Karty rezervací s časovou osou událostí; nejnověji změněná nahoře. */
export async function getHistory(f: HistoryFilter = {}): Promise<HistoryCard[]> {
  // Usazování hostů se už nepoužívá; staré události „Host usazen“ se v historii neukazují.
  const where: string[] = ["e.event_type <> 'seated'"];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.day && isIsoDate(f.day)) where.push(`(e.created_at at time zone 'Europe/Prague')::date = ${p(f.day)}::date`);
  if (f.q?.trim()) {
    const q = f.q.trim();
    const like = p(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    const d = q.replace(/\D/g, "");
    where.push(
      d.length >= 3
        ? `(e.summary->>'guestName' ilike ${like} or regexp_replace(e.summary->>'phone', '\\D', '', 'g') like ${p(`%${d}%`)})`
        : `e.summary->>'guestName' ilike ${like}`,
    );
  }
  const limit = Math.min(f.limit ?? 60, 200);
  // Nejdřív vybereme rezervace, kterých se filtr týká, potom načteme jejich celé časové osy.
  const rows = await query<Row>(
    `with hit as (
        select e.reservation_id, max(e.created_at) as last_at
          from reservation_events e ${where.length ? `where ${where.join(" and ")}` : ""}
         group by e.reservation_id order by last_at desc limit ${limit}
     )
     select e.id, e.reservation_id, e.event_type, e.source, e.actor_name, e.summary, e.changes, e.note, e.created_at,
            exists (select 1 from reservations r where r.id = e.reservation_id) as exists
       from reservation_events e join hit h on h.reservation_id = e.reservation_id
      where e.event_type <> 'seated'
      order by h.last_at desc, e.created_at asc, e.id asc`,
    params,
  );
  const cards = new Map<string, HistoryCard>();
  for (const r of rows) {
    let card = cards.get(r.reservation_id);
    if (!card) {
      card = { reservationId: r.reservation_id, exists: r.exists, summary: r.summary, lastAt: "", events: [] };
      cards.set(r.reservation_id, card);
    }
    card.summary = r.summary; // poslední událost nese nejnovější stav
    card.lastAt = new Date(r.created_at).toISOString();
    card.events.push({
      id: r.id,
      type: r.event_type,
      source: r.source,
      actorName: r.actor_name ?? "—",
      at: new Date(r.created_at).toISOString(),
      changes: r.changes ?? [],
      note: r.note ?? "",
    });
  }
  return [...cards.values()];
}

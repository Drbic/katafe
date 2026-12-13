import "server-only";
import type { PoolClient } from "pg";
import { isConflict, query, queryOne, tx } from "@/lib/db/pool";
import { hhmm, isIsoDate, pragueNow } from "@/lib/time";
import {
  BLOCKING_STATUSES,
  TRANSITIONS,
  durationLabel,
  staffNoteWithoutMarker,
  withExtraMarker,
  type ReservationDTO,
  type ReservationInput,
  type ReservationTable,
  type Source,
  type Status,
  STATUS_LABEL,
} from "@/lib/reservation-types";

// ---------- společné typy ----------
export type Actor = { id: string | null; name: string; source: Source };
export type Change = { field: string; label: string; from: string; to: string };
export type OpResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };
export type EventType =
  | "created" | "approved" | "rejected" | "cancelled" | "updated"
  | "table_changed" | "status_changed" | "seated" | "completed" | "deleted" | "no_show";

class OpFail extends Error {}
const fail = (message: string): never => {
  throw new OpFail(message);
};

/** Spustí operaci v transakci a změní očekávané chyby na srozumitelnou odpověď. */
async function run<T extends object>(fn: (c: PoolClient) => Promise<T>): Promise<OpResult<T>> {
  try {
    const value = await tx(fn);
    return { ok: true, ...value };
  } catch (err) {
    if (err instanceof OpFail) return { ok: false, error: err.message };
    if (isConflict(err)) {
      return { ok: false, error: "Některý ze stolů mezitím obsadil jiný kolega. Obnovte plán stolů a vyberte jiný." };
    }
    throw err;
  }
}

// ---------- čtení ----------
type Row = {
  id: string; status: Status; guest_name: string; phone: string; email: string | null; party_size: number;
  res_date: string; start_min: number; duration_min: number; end_min: number;
  guest_note: string | null; staff_note: string | null; source: Source;
  extra_table: boolean; extra_zone_id: string | null; extra_zone_name: string | null;
  reject_reason: string | null; created_at: Date; tables: ReservationTable[];
};

const SELECT = `
  select r.id, r.status, r.guest_name, r.phone, r.email, r.party_size, r.res_date, r.start_min, r.duration_min, r.end_min,
         r.guest_note, r.staff_note, r.source, r.extra_table, r.extra_zone_id, zx.name as extra_zone_name,
         r.reject_reason, r.created_at,
         coalesce((
           select json_agg(json_build_object('id', t.id, 'label', t.label, 'zoneId', t.zone_id, 'zoneName', z.name, 'capacity', t.capacity)
                           order by z.sort_order, t.label)
             from reservation_tables rt
             join cafe_tables t on t.id = rt.table_id
             join zones z on z.id = t.zone_id
            where rt.reservation_id = r.id), '[]'::json) as tables
    from reservations r
    left join zones zx on zx.id = r.extra_zone_id`;

function toDTO(r: Row): ReservationDTO {
  return {
    id: r.id,
    status: r.status,
    guestName: r.guest_name,
    phone: r.phone,
    email: r.email ?? "",
    partySize: r.party_size,
    date: r.res_date,
    startMin: r.start_min,
    durationMin: r.duration_min,
    endMin: r.end_min,
    guestNote: r.guest_note ?? "",
    staffNote: r.staff_note ?? "",
    source: r.source,
    extraTable: r.extra_table,
    extraZoneId: r.extra_zone_id,
    extraZoneName: r.extra_zone_name,
    rejectReason: r.reject_reason ?? "",
    createdAt: new Date(r.created_at).toISOString(),
    tables: r.tables,
  };
}

export type ListFilter = {
  from?: string;
  to?: string;
  statuses?: Status[];
  zoneId?: string;
  q?: string;
  order?: "asc" | "desc";
  /** "created" = podle času vzniku (fronta ke schválení), jinak podle data a času rezervace. */
  sort?: "created";
  limit?: number;
};

const digits = (s: string) => s.replace(/\D/g, "");

export async function listReservations(f: ListFilter = {}): Promise<ReservationDTO[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.from) where.push(`r.res_date >= ${p(f.from)}`);
  if (f.to) where.push(`r.res_date <= ${p(f.to)}`);
  if (f.statuses?.length) where.push(`r.status = any(${p(f.statuses)}::text[])`);
  if (f.zoneId) {
    const z = p(f.zoneId);
    where.push(
      `(r.extra_zone_id = ${z} or exists (select 1 from reservation_tables rt join cafe_tables t on t.id = rt.table_id where rt.reservation_id = r.id and t.zone_id = ${z}))`,
    );
  }
  if (f.q?.trim()) {
    const q = f.q.trim();
    const like = p(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    const d = digits(q);
    where.push(
      d.length >= 3
        ? `(r.guest_name ilike ${like} or regexp_replace(r.phone, '\\D', '', 'g') like ${p(`%${d}%`)})`
        : `r.guest_name ilike ${like}`,
    );
  }
  const dir = f.order === "desc" ? "desc" : "asc";
  const orderBy =
    f.sort === "created"
      ? `r.created_at ${dir}`
      : `r.res_date ${dir}, r.start_min ${dir}, r.created_at ${dir}`;
  const sql = `${SELECT} ${where.length ? `where ${where.join(" and ")}` : ""}
    order by ${orderBy} limit ${Math.min(f.limit ?? 500, 1000)}`;
  return (await query<Row>(sql, params)).map(toDTO);
}

export async function getReservation(id: string): Promise<ReservationDTO | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = await queryOne<Row>(`${SELECT} where r.id = $1`, [id]);
  return row ? toDTO(row) : null;
}

export async function getPendingCount(): Promise<number> {
  const row = await queryOne<{ n: number }>("select count(*)::int as n from reservations where status = 'pending'");
  return row?.n ?? 0;
}

/** Rychlé hledání hosta podle jména nebo telefonu napříč všemi dny. Nejdřív nejbližší budoucí. */
export async function searchReservations(q: string): Promise<ReservationDTO[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  const today = pragueNow().date;
  const like = `%${text.replace(/[%_\\]/g, "\\$&")}%`;
  const d = digits(text);
  const rows = await query<Row>(
    `${SELECT}
      where (r.guest_name ilike $1 ${d.length >= 3 ? "or regexp_replace(r.phone, '\\D', '', 'g') like $3" : ""})
        and r.status <> 'rejected'
      order by (r.res_date >= $2) desc, abs(r.res_date - $2::date), r.start_min
      limit 15`,
    d.length >= 3 ? [like, today, `%${d}%`] : [like, today],
  );
  return rows.map(toDTO);
}

/** Počty rezervací po dnech v rozsahu (pro tečky v kalendáři). */
export async function getDateMarks(from: string, to: string): Promise<{ date: string; count: number }[]> {
  return query<{ date: string; count: number }>(
    `select res_date as date, count(*)::int as count from reservations
      where res_date between $1 and $2 and status not in ('cancelled', 'rejected')
      group by res_date order by res_date`,
    [from, to],
  );
}

export type OccupancyEntry = {
  tableId: string;
  reservationId: string;
  guestName: string;
  status: Status;
  partySize: number;
  startMin: number;
  endMin: number;
  notes: string[];
};

/** Obsazení stolů v daný den (potvrzené a usazené rezervace), volitelně bez právě upravované rezervace. */
export async function getOccupancy(date: string, excludeId?: string): Promise<OccupancyEntry[]> {
  if (!isIsoDate(date)) return [];
  const rows = await query<{
    table_id: string; id: string; guest_name: string; status: Status; party_size: number;
    start_min: number; end_min: number; guest_note: string | null; staff_note: string | null;
  }>(
    `select rt.table_id, r.id, r.guest_name, r.status, r.party_size, r.start_min, r.end_min, r.guest_note, r.staff_note
       from reservation_tables rt join reservations r on r.id = rt.reservation_id
      where rt.is_blocking and rt.res_date = $1 and ($2::uuid is null or r.id <> $2)
      order by r.start_min`,
    [date, excludeId && /^[0-9a-f-]{36}$/i.test(excludeId) ? excludeId : null],
  );
  return rows.map((r) => ({
    tableId: r.table_id,
    reservationId: r.id,
    guestName: r.guest_name,
    status: r.status,
    partySize: r.party_size,
    startMin: r.start_min,
    endMin: r.end_min,
    notes: [r.guest_note, staffNoteWithoutMarker(r.staff_note ?? "")].filter((n): n is string => Boolean(n && n.trim())),
  }));
}

/** Celková kapacita aktivních stolů (pro "aktuální zaplněnost"). */
export async function getTotalCapacity(): Promise<number> {
  const row = await queryOne<{ n: number }>("select coalesce(sum(capacity), 0)::int as n from cafe_tables where active");
  return row?.n ?? 0;
}

// ---------- validace ----------
export function validateInput(i: ReservationInput): string | null {
  if (!i.guestName.trim() || i.guestName.trim().length > 120) return "Vyplňte jméno hosta (max 120 znaků).";
  // Telefon je doporučený, ale nepovinný (veřejný formulář ho vyžaduje samostatně).
  const phone = i.phone.trim();
  if (phone.length > 40) return "Telefon je příliš dlouhý.";
  if (i.email.trim().length > 160) return "E-mail je příliš dlouhý.";
  if (i.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.email.trim())) return "E-mail nemá platný tvar.";
  if (!Number.isInteger(i.partySize) || i.partySize < 1 || i.partySize > 60) return "Počet osob musí být 1–60.";
  if (!isIsoDate(i.date)) return "Neplatné datum.";
  if (!Number.isInteger(i.startMin) || i.startMin < 0 || i.startMin > 1439) return "Neplatný čas.";
  if (!Number.isInteger(i.durationMin) || i.durationMin < 15) return "Neplatná délka rezervace.";
  if (i.startMin + i.durationMin > 1440) return "Rezervace nemůže přesáhnout 24:00.";
  if (i.guestNote.length > 1000) return "Poznámka hosta je příliš dlouhá (max 1000 znaků).";
  if (i.staffNote.length > 2000) return "Interní poznámka je příliš dlouhá (max 2000 znaků).";
  if (new Set(i.tableIds).size !== i.tableIds.length) return "Stůl je vybraný dvakrát.";
  return null;
}

// ---------- historie ----------
function snapshot(r: ReservationDTO) {
  return {
    guestName: r.guestName,
    phone: r.phone,
    partySize: r.partySize,
    date: r.date,
    startMin: r.startMin,
    durationMin: r.durationMin,
    status: r.status,
    tables: r.tables.map((t) => t.label),
    extraTable: r.extraTable,
    extraZone: r.extraZoneName,
  };
}

async function logEvent(
  c: PoolClient,
  r: ReservationDTO,
  type: EventType,
  actor: Actor,
  changes: Change[] = [],
  note: string | null = null,
): Promise<void> {
  await c.query(
    `insert into reservation_events (reservation_id, event_type, source, actor_id, actor_name, summary, changes, note)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
    [r.id, type, actor.source, actor.id, actor.name, JSON.stringify(snapshot(r)), JSON.stringify(changes), note],
  );
}

const czDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${Number(d)}. ${Number(m)}. ${y}`;
};
const dash = (s: string | number | null | undefined) => (s === null || s === undefined || s === "" ? "—" : String(s));

export function diffReservations(a: ReservationDTO, b: ReservationDTO): Change[] {
  const out: Change[] = [];
  const add = (field: string, label: string, from: string | number | null, to: string | number | null) => {
    if (String(from ?? "") !== String(to ?? "")) out.push({ field, label, from: dash(from), to: dash(to) });
  };
  add("status", "Stav", STATUS_LABEL[a.status], STATUS_LABEL[b.status]);
  add("guestName", "Jméno", a.guestName, b.guestName);
  add("phone", "Telefon", a.phone, b.phone);
  add("email", "E-mail", a.email, b.email);
  add("partySize", "Počet osob", a.partySize, b.partySize);
  add("date", "Datum", czDate(a.date), czDate(b.date));
  add("startMin", "Čas", hhmm(a.startMin), hhmm(b.startMin));
  add("durationMin", "Délka", durationLabel(a.durationMin), durationLabel(b.durationMin));
  add(
    "tables",
    "Stoly",
    a.tables.map((t) => `${t.label} (${t.zoneName})`).join(", "),
    b.tables.map((t) => `${t.label} (${t.zoneName})`).join(", "),
  );
  add("extra", "Přídavný stůl", a.extraTable ? a.extraZoneName ?? "ano" : "", b.extraTable ? b.extraZoneName ?? "ano" : "");
  add("guestNote", "Poznámka hosta", a.guestNote, b.guestNote);
  add("staffNote", "Interní poznámka", staffNoteWithoutMarker(a.staffNote), staffNoteWithoutMarker(b.staffNote));
  add("rejectReason", "Důvod zamítnutí", a.rejectReason, b.rejectReason);
  return out;
}

// ---------- kontroly stolů ----------
async function loadTx(c: PoolClient, id: string, lock = false): Promise<ReservationDTO> {
  const res = await c.query<Row>(`${SELECT} where r.id = $1 ${lock ? "for update of r" : ""}`, [id]);
  if (!res.rows[0]) return fail("Rezervace už neexistuje.");
  return toDTO(res.rows[0]);
}

async function assertTables(c: PoolClient, tableIds: string[]): Promise<void> {
  if (tableIds.length === 0) return;
  if (tableIds.some((t) => !/^[0-9a-f-]{36}$/i.test(t))) fail("Neplatný stůl.");
  const res = await c.query("select 1 from cafe_tables where id = any($1::uuid[]) and active", [tableIds]);
  if (res.rowCount !== tableIds.length) fail("Některý ze stolů už v plánu není. Obnovte stránku.");
}

async function assertNoConflicts(
  c: PoolClient,
  tableIds: string[],
  date: string,
  start: number,
  end: number,
  excludeId: string | null,
): Promise<void> {
  if (tableIds.length === 0) return;
  const res = await c.query<{ label: string; guest_name: string; start_min: number; end_min: number }>(
    `select t.label, r.guest_name, r.start_min, r.end_min
       from reservation_tables rt
       join reservations r on r.id = rt.reservation_id
       join cafe_tables t on t.id = rt.table_id
      where rt.is_blocking and rt.table_id = any($1::uuid[]) and rt.res_date = $2
        and rt.span && int4range($3, $4) and ($5::uuid is null or rt.reservation_id <> $5)`,
    [tableIds, date, start, end, excludeId],
  );
  if (res.rows.length) {
    const r = res.rows[0];
    fail(`Stůl ${r.label} je v tu dobu už obsazený (${r.guest_name}, ${hhmm(r.start_min)}–${hhmm(r.end_min)}).`);
  }
}

async function zoneName(c: PoolClient, zoneId: string | null): Promise<string | null> {
  if (!zoneId) return null;
  const res = await c.query<{ name: string }>("select name from zones where id = $1 and active", [zoneId]);
  return res.rows[0]?.name ?? null;
}

async function setTableRows(c: PoolClient, r: ReservationDTO, tableIds: string[]): Promise<void> {
  await c.query("delete from reservation_tables where reservation_id = $1 and not (table_id = any($2::uuid[]))", [r.id, tableIds]);
  await c.query(
    `insert into reservation_tables (reservation_id, table_id, res_date, span, is_blocking)
     select $1, t, $2, int4range($3, $4), $5 from unnest($6::uuid[]) t
     on conflict (reservation_id, table_id) do nothing`,
    [r.id, r.date, r.startMin, r.endMin, BLOCKING_STATUSES.includes(r.status), tableIds],
  );
}

// ---------- vytvoření ----------
export async function createReservation(input: ReservationInput, actor: Actor): Promise<OpResult<{ id: string }>> {
  const invalid = validateInput(input);
  if (invalid) return { ok: false, error: invalid };
  return run(async (c) => {
    await assertTables(c, input.tableIds);
    const extraZone = input.extraTable ? await zoneName(c, input.extraZoneId) : null;
    if (input.extraTable && !extraZone) fail("Vyberte zónu pro přídavný stůl.");
    const end = input.startMin + input.durationMin;
    await assertNoConflicts(c, input.tableIds, input.date, input.startMin, end, null);
    const res = await c.query<{ id: string }>(
      `insert into reservations (status, guest_name, phone, email, party_size, res_date, start_min, duration_min,
                                 guest_note, staff_note, source, extra_table, extra_zone_id, created_by)
       values ('confirmed', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
      [
        input.guestName.trim(), input.phone.trim(), input.email.trim() || null, input.partySize, input.date,
        input.startMin, input.durationMin, input.guestNote.trim() || null,
        withExtraMarker(input.staffNote, input.extraTable, extraZone) || null,
        actor.source, input.extraTable, input.extraTable ? input.extraZoneId : null, actor.id,
      ],
    );
    const id = res.rows[0].id;
    const created = await loadTx(c, id);
    await setTableRows(c, created, input.tableIds);
    await logEvent(c, await loadTx(c, id), "created", actor, [], actor.source === "admin" ? "Vytvořeno v administraci" : null);
    return { id };
  });
}

/** Žádost z veřejného formuláře: čeká na schválení, bez stolu. */
export async function createWebReservation(
  input: Omit<ReservationInput, "tableIds" | "staffNote" | "extraTable" | "extraZoneId">,
): Promise<OpResult<{ id: string }>> {
  const full: ReservationInput = { ...input, staffNote: "", tableIds: [], extraTable: false, extraZoneId: null };
  const invalid = validateInput(full);
  if (invalid) return { ok: false, error: invalid };
  return run(async (c) => {
    const res = await c.query<{ id: string }>(
      `insert into reservations (status, guest_name, phone, email, party_size, res_date, start_min, duration_min, guest_note, source)
       values ('pending', $1, $2, $3, $4, $5, $6, $7, $8, 'web') returning id`,
      [
        full.guestName.trim(), full.phone.trim(), full.email.trim() || null, full.partySize, full.date,
        full.startMin, full.durationMin, full.guestNote.trim() || null,
      ],
    );
    const id = res.rows[0].id;
    await logEvent(c, await loadTx(c, id), "created", { id: null, name: "Host (web)", source: "web" }, [], "Vytvořeno přes webové stránky");
    return { id };
  });
}

// ---------- úpravy ----------
async function applyUpdate(
  c: PoolClient,
  id: string,
  input: ReservationInput,
  actor: Actor,
  forcedType?: EventType,
): Promise<ReservationDTO> {
  const before = await loadTx(c, id, true);
  const invalid = validateInput(input);
  if (invalid) fail(invalid);
  const canHaveTables = BLOCKING_STATUSES.includes(before.status);
  const tableIds = canHaveTables ? input.tableIds : before.tables.map((t) => t.id);
  const extraZone = input.extraTable ? await zoneName(c, input.extraZoneId) : null;
  if (input.extraTable && !extraZone) fail("Vyberte zónu pro přídavný stůl.");
  const end = input.startMin + input.durationMin;
  if (canHaveTables) {
    await assertTables(c, tableIds);
    await assertNoConflicts(c, tableIds, input.date, input.startMin, end, id);
  }
  const staffNote = withExtraMarker(input.staffNote, input.extraTable, extraZone);
  await c.query(
    `update reservations set guest_name=$2, phone=$3, email=$4, party_size=$5, res_date=$6, start_min=$7, duration_min=$8,
            guest_note=$9, staff_note=$10, extra_table=$11, extra_zone_id=$12, updated_at=now()
      where id=$1`,
    [
      id, input.guestName.trim(), input.phone.trim(), input.email.trim() || null, input.partySize, input.date,
      input.startMin, input.durationMin, input.guestNote.trim() || null, staffNote || null,
      input.extraTable, input.extraTable ? input.extraZoneId : null,
    ],
  );
  const mid = await loadTx(c, id);
  if (canHaveTables) await setTableRows(c, mid, tableIds);
  const after = await loadTx(c, id);
  const changes = diffReservations(before, after);
  if (changes.length) {
    const tablesOnly = changes.every((ch) => ch.field === "tables" || ch.field === "extra");
    await logEvent(c, after, forcedType ?? (tablesOnly ? "table_changed" : "updated"), actor, changes);
  }
  return after;
}

export async function updateReservation(id: string, input: ReservationInput, actor: Actor): Promise<OpResult> {
  return run(async (c) => {
    await applyUpdate(c, id, input, actor);
    return {};
  });
}

/** Přeřazení stolů (včetně přídavného); ostatní údaje i poznámky zůstávají, změna se zapíše do historie. */
export async function reassignTables(
  id: string,
  sel: { tableIds: string[]; extraTable: boolean; extraZoneId: string | null },
  actor: Actor,
): Promise<OpResult> {
  return run(async (c) => {
    const cur = await loadTx(c, id, true);
    if (!BLOCKING_STATUSES.includes(cur.status)) fail("Stůl lze měnit jen u schválené nebo usazené rezervace.");
    await applyUpdate(
      c,
      id,
      {
        guestName: cur.guestName, phone: cur.phone, email: cur.email, partySize: cur.partySize, date: cur.date,
        startMin: cur.startMin, durationMin: cur.durationMin, guestNote: cur.guestNote, staffNote: cur.staffNote,
        tableIds: sel.tableIds, extraTable: sel.extraTable, extraZoneId: sel.extraZoneId,
      },
      actor,
      "table_changed",
    );
    return {};
  });
}

// ---------- stavy ----------
const EVENT_FOR_STATUS: Partial<Record<Status, EventType>> = {
  confirmed: "approved", rejected: "rejected", cancelled: "cancelled", seated: "seated", completed: "completed", no_show: "no_show",
};

function assertTransition(from: Status, to: Status): void {
  if (!TRANSITIONS[from].includes(to)) fail(`Z případu „${STATUS_LABEL[from]}“ nejde přejít na „${STATUS_LABEL[to]}“.`);
}

export async function approveReservation(
  id: string,
  sel: { tableIds: string[]; extraTable: boolean; extraZoneId: string | null; durationMin?: number },
  actor: Actor,
): Promise<OpResult<{ reservation: ReservationDTO }>> {
  return run(async (c) => {
    const before = await loadTx(c, id, true);
    assertTransition(before.status, "confirmed");
    if (sel.tableIds.length === 0 && !sel.extraTable) fail("Vyberte stůl, nebo přídavný stůl.");
    const duration = sel.durationMin ?? before.durationMin;
    if (!Number.isInteger(duration) || duration < 15 || before.startMin + duration > 1440) fail("Neplatná délka rezervace.");
    await assertTables(c, sel.tableIds);
    const extraZone = sel.extraTable ? await zoneName(c, sel.extraZoneId) : null;
    if (sel.extraTable && !extraZone) fail("Vyberte zónu pro přídavný stůl.");
    await assertNoConflicts(c, sel.tableIds, before.date, before.startMin, before.startMin + duration, id);
    await c.query(
      `update reservations set status='confirmed', duration_min=$2, extra_table=$3, extra_zone_id=$4, staff_note=$5, updated_at=now() where id=$1`,
      [id, duration, sel.extraTable, sel.extraTable ? sel.extraZoneId : null,
        withExtraMarker(before.staffNote, sel.extraTable, extraZone) || null],
    );
    const mid = await loadTx(c, id);
    await setTableRows(c, mid, sel.tableIds);
    const after = await loadTx(c, id);
    await logEvent(c, after, "approved", actor, diffReservations(before, after));
    return { reservation: after };
  });
}

/** Text e-mailu o zamítnutí: oslovení, zpráva od obsluhy a shrnutí rezervace. */
function rejectionEmail(r: ReservationDTO, message: string): { subject: string; body: string } {
  const persons = `${r.partySize} ${r.partySize === 1 ? "osobu" : r.partySize <= 4 ? "osoby" : "osob"}`;
  return {
    subject: "Vaše rezervace v KATAFE",
    body: [
      `Dobrý den, ${r.guestName},`,
      "",
      `bohužel nemůžeme potvrdit vaši rezervaci na ${czDate(r.date)} v ${hhmm(r.startMin)} pro ${persons}.`,
      "",
      message,
      "",
      "Děkujeme za pochopení a těšíme se na vás jindy.",
      "KATAFE",
    ].join("\n"),
  };
}

/**
 * Zamítnutí žádosti. S e-mailem se zpráva hostovi uloží do fronty email_outbox (odesílání se napojí později);
 * bez e-mailu (host byl kontaktován jinak, např. telefonicky) je zpráva nepovinná.
 */
export async function rejectReservation(
  id: string,
  message: string,
  actor: Actor,
  sendEmail = false,
): Promise<OpResult<{ reservation: ReservationDTO }>> {
  const text = message.trim();
  if (sendEmail && text.length < 3) return { ok: false, error: "Napište hostovi krátkou zprávu, odešle se mu e-mailem." };
  if (text.length > 1000) return { ok: false, error: "Zpráva je příliš dlouhá (max 1000 znaků)." };
  return run(async (c) => {
    const before = await loadTx(c, id, true);
    assertTransition(before.status, "rejected");
    if (sendEmail && !before.email) fail("Host nemá e-mail. Zamítněte bez e-mailu a kontaktujte ho telefonicky.");
    await c.query("update reservations set status='rejected', reject_reason=$2, updated_at=now() where id=$1", [id, text || null]);
    const after = await loadTx(c, id);
    if (sendEmail) {
      const mail = rejectionEmail(after, text);
      await c.query(
        "insert into email_outbox (reservation_id, kind, to_email, subject, body) values ($1, 'reservation_rejected', $2, $3, $4)",
        [id, after.email, mail.subject, mail.body],
      );
    }
    const note = sendEmail
      ? `E-mail hostovi (čeká na odeslání): ${text}`
      : text
        ? `${text} (bez e-mailu)`
        : "Zamítnuto bez e-mailu (host kontaktován jinak)";
    await logEvent(c, after, "rejected", actor, diffReservations(before, after), note);
    return { reservation: after };
  });
}

export async function changeStatus(id: string, to: Status, actor: Actor, note?: string): Promise<OpResult<{ reservation: ReservationDTO }>> {
  if (to === "rejected") return { ok: false, error: "Zamítnutí se řeší samostatně." };
  return run(async (c) => {
    const before = await loadTx(c, id, true);
    // Zpět na "schváleno" jde jen omylem nahlášené "nedorazil" (schválení žádosti se řeší samostatně).
    if (to === "confirmed" && before.status !== "no_show") fail("Schválení se řeší samostatně.");
    assertTransition(before.status, to);
    await c.query("update reservations set status=$2, updated_at=now() where id=$1", [id, to]);
    const after = await loadTx(c, id);
    const event = to === "confirmed" ? "status_changed" : (EVENT_FOR_STATUS[to] ?? "status_changed");
    await logEvent(c, after, event, actor, diffReservations(before, after), note ?? null);
    return { reservation: after };
  });
}

// ---------- mazání (jen správce) ----------
export async function deleteReservation(id: string, actor: Actor): Promise<OpResult> {
  return run(async (c) => {
    const before = await loadTx(c, id, true);
    await logEvent(c, before, "deleted", actor, [], "Rezervace byla trvale smazána");
    await c.query("delete from reservations where id = $1", [id]);
    return {};
  });
}

/** Počet nevyřízených/budoucích rezervací téhož čísla – ochrana veřejného formuláře před zahlcením. */
export async function countOpenByPhone(phone: string): Promise<number> {
  const d = digits(phone);
  if (d.length < 3) return 0;
  const row = await queryOne<{ n: number }>(
    `select count(*)::int as n from reservations
      where source = 'web' and status in ('pending', 'confirmed') and res_date >= $2
        and regexp_replace(phone, '\\D', '', 'g') = $1`,
    [d, pragueNow().date],
  );
  return row?.n ?? 0;
}

/** Počet aktivních stolů v plánu (pro "obsazeno 4/15"). */
export async function getTableCount(): Promise<number> {
  const row = await queryOne<{ n: number }>("select count(*)::int as n from cafe_tables where active");
  return row?.n ?? 0;
}

// ---------- nedorazili ----------
export type NoShowPerson = {
  key: string;
  name: string;
  phone: string;
  email: string;
  count: number;
  visits: { date: string; startMin: number; partySize: number }[];
};

/** Hosté, kteří nedorazili bez omluvy, seskupení podle telefonu (jinak e-mailu, jinak jména). Nejčastější nahoře. */
export async function getNoShows(): Promise<NoShowPerson[]> {
  const rows = await query<{ guest_name: string; phone: string; email: string | null; res_date: string; start_min: number; party_size: number }>(
    `select guest_name, phone, email, res_date::text as res_date, start_min, party_size
       from reservations where status = 'no_show' order by res_date desc, start_min desc`,
  );
  const people = new Map<string, NoShowPerson>();
  for (const r of rows) {
    const tel = digits(r.phone);
    const key = tel.length >= 6 ? `t:${tel.slice(-9)}` : r.email ? `e:${r.email.toLowerCase()}` : `n:${r.guest_name.trim().toLowerCase()}`;
    const p = people.get(key) ?? { key, name: r.guest_name, phone: r.phone, email: r.email ?? "", count: 0, visits: [] };
    p.count += 1;
    p.visits.push({ date: r.res_date, startMin: r.start_min, partySize: r.party_size });
    if (!p.phone && r.phone) p.phone = r.phone;
    if (!p.email && r.email) p.email = r.email;
    people.set(key, p);
  }
  return [...people.values()].sort((a, b) => b.count - a.count || b.visits[0].date.localeCompare(a.visits[0].date));
}

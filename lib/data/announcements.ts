import "server-only";
import { query } from "@/lib/db/pool";
import { isIsoDate, pragueNow, pragueToDate } from "@/lib/time";

export type AnnouncementState = "active" | "scheduled" | "expired" | "disabled";

export type AnnouncementDTO = {
  id: string;
  title: string;
  body: string;
  displayType: "banner" | "modal";
  blocksReservations: boolean;
  active: boolean;
  fromDate: string;
  fromMin: number;
  toDate: string;
  toMin: number;
  state: AnnouncementState;
};

type Row = {
  id: string; title: string; body: string | null; valid_from: Date; valid_to: Date;
  display_type: "banner" | "modal"; blocks_reservations: boolean; active: boolean;
};

function stateOf(r: Row, now = Date.now()): AnnouncementState {
  if (!r.active) return "disabled";
  if (new Date(r.valid_to).getTime() <= now) return "expired";
  if (new Date(r.valid_from).getTime() > now) return "scheduled";
  return "active";
}

export async function listAnnouncements(): Promise<AnnouncementDTO[]> {
  const rows = await query<Row>("select * from announcements order by valid_from desc");
  return rows.map((r) => {
    const from = pragueNow(new Date(r.valid_from));
    const to = pragueNow(new Date(r.valid_to));
    return {
      id: r.id,
      title: r.title,
      body: r.body ?? "",
      displayType: r.display_type,
      blocksReservations: r.blocks_reservations,
      active: r.active,
      fromDate: from.date,
      fromMin: from.minutes,
      toDate: to.date,
      toMin: to.minutes,
      state: stateOf(r),
    };
  });
}

export type AnnouncementInput = {
  id?: string;
  title: string;
  body: string;
  displayType: "banner" | "modal";
  blocksReservations: boolean;
  active: boolean;
  fromDate: string;
  fromMin: number;
  toDate: string;
  toMin: number;
};

export async function saveAnnouncement(input: AnnouncementInput, userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const title = input.title.trim();
  if (!title) return { ok: false, error: "Vyplňte titulek." };
  if (title.length > 160) return { ok: false, error: "Titulek je příliš dlouhý (max 160 znaků)." };
  if (input.body.length > 2000) return { ok: false, error: "Popis je příliš dlouhý (max 2000 znaků)." };
  if (input.displayType !== "banner" && input.displayType !== "modal") return { ok: false, error: "Neplatný typ zobrazení." };
  if (!isIsoDate(input.fromDate) || !isIsoDate(input.toDate)) return { ok: false, error: "Vyplňte platnost od a do." };
  const okMin = (m: number) => Number.isInteger(m) && m >= 0 && m <= 1440;
  if (!okMin(input.fromMin) || !okMin(input.toMin)) return { ok: false, error: "Neplatný čas." };
  const from = pragueToDate(input.fromDate, input.fromMin);
  const to = pragueToDate(input.toDate, input.toMin);
  if (to.getTime() <= from.getTime()) return { ok: false, error: "Konec platnosti musí být později než začátek." };
  const body = input.body.trim() || null;
  if (input.id) {
    await query(
      `update announcements set title=$2, body=$3, valid_from=$4, valid_to=$5, display_type=$6, blocks_reservations=$7, active=$8 where id=$1`,
      [input.id, title, body, from, to, input.displayType, input.blocksReservations, input.active],
    );
  } else {
    await query(
      `insert into announcements (title, body, valid_from, valid_to, display_type, blocks_reservations, active, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [title, body, from, to, input.displayType, input.blocksReservations, input.active, userId],
    );
  }
  return { ok: true };
}

export async function setAnnouncementActive(id: string, active: boolean): Promise<void> {
  await query("update announcements set active = $2 where id = $1", [id, active]);
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await query("delete from announcements where id = $1", [id]);
}

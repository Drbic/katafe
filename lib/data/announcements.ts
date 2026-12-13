import "server-only";
import { query, queryOne, tx } from "@/lib/db/pool";
import { addDays, isIsoDate, pragueNow, pragueToDate } from "@/lib/time";
import { announcementImageUrl } from "@/lib/announcement-image";

export type AnnouncementState = "active" | "scheduled" | "expired" | "disabled";

export type AnnouncementDTO = {
  id: string;
  title: string;
  body: string;
  blocksReservations: boolean;
  active: boolean;
  /** true = zobrazuje se, dokud ho správce nevypne (bez termínu od–do). */
  manual: boolean;
  /** Termín po celých dnech: od půlnoci prvního dne do konce posledního. */
  fromDate: string;
  toDate: string;
  imageUrl: string | null;
  state: AnnouncementState;
};

type Row = {
  id: string; title: string; body: string | null; valid_from: Date; valid_to: Date;
  blocks_reservations: boolean; active: boolean; manual: boolean; image_at: Date | null;
};

/** "Dokud nevypnu" se ukládá s koncem daleko v budoucnosti, takže dotazy na platnost fungují beze změny. */
const FOREVER = "2099-12-31T00:00:00Z";
const MAX_IMAGE_BYTES = 1_200_000;

function stateOf(r: Row, now = Date.now()): AnnouncementState {
  if (!r.active) return "disabled";
  if (new Date(r.valid_to).getTime() <= now) return "expired";
  if (new Date(r.valid_from).getTime() > now) return "scheduled";
  return "active";
}

export async function listAnnouncements(): Promise<AnnouncementDTO[]> {
  const rows = await query<Row>(
    `select a.id, a.title, a.body, a.valid_from, a.valid_to, a.blocks_reservations, a.active, a.manual, i.updated_at as image_at
       from announcements a left join announcement_images i on i.announcement_id = a.id
      order by a.active desc, a.valid_from desc`,
  );
  return rows.map((r) => {
    const from = pragueNow(new Date(r.valid_from));
    const to = pragueNow(new Date(r.valid_to));
    return {
      id: r.id,
      title: r.title,
      body: r.body ?? "",
      blocksReservations: r.blocks_reservations,
      active: r.active,
      manual: r.manual,
      fromDate: from.date,
      // konec "o půlnoci" patří ještě k předchozímu dni
      toDate: to.minutes === 0 ? addDays(to.date, -1) : to.date,
      imageUrl: r.image_at ? announcementImageUrl(r.id, r.image_at) : null,
      state: stateOf(r),
    };
  });
}

export type AnnouncementInput = {
  id?: string;
  title: string;
  body: string;
  blocksReservations: boolean;
  active: boolean;
  manual: boolean;
  fromDate: string;
  toDate: string;
  /** Nový obrázek (base64 bez hlavičky), "remove" = smazat stávající, undefined = beze změny. */
  image?: { data: string } | "remove";
};

/** Podle prvních bajtů ověří, že jde opravdu o obrázek (a o jaký). */
function sniffImage(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function saveAnnouncement(input: AnnouncementInput, userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const title = input.title.trim();
  if (!title) return { ok: false, error: "Vyplňte titulek." };
  if (title.length > 160) return { ok: false, error: "Titulek je příliš dlouhý (max 160 znaků)." };
  if (input.body.length > 2000) return { ok: false, error: "Popis je příliš dlouhý (max 2000 znaků)." };

  const manual = Boolean(input.manual);
  let from: Date;
  let to: Date;
  if (manual) {
    from = new Date();
    to = new Date(FOREVER);
  } else {
    if (!isIsoDate(input.fromDate) || !isIsoDate(input.toDate)) return { ok: false, error: "Vyplňte, od kdy do kdy se má zobrazovat." };
    if (input.toDate < input.fromDate) return { ok: false, error: "Konec musí být později než začátek." };
    from = pragueToDate(input.fromDate, 0);
    to = pragueToDate(addDays(input.toDate, 1), 0);
  }
  // Uzavírka rezervací dává smysl jen s termínem od–do.
  const blocks = !manual && Boolean(input.blocksReservations);

  let image: { type: string; data: Buffer } | null = null;
  if (input.image && input.image !== "remove") {
    const data = Buffer.from(String(input.image.data), "base64");
    const type = sniffImage(data);
    if (!type) return { ok: false, error: "Soubor není obrázek (JPG, PNG nebo WebP)." };
    if (data.length > MAX_IMAGE_BYTES) return { ok: false, error: "Obrázek je moc velký, zkuste menší." };
    image = { type, data };
  }

  const body = input.body.trim() || null;
  await tx(async (c) => {
    let id = input.id;
    if (id) {
      // U oznámení, které už bylo "dokud nevypnu", zůstává původní začátek.
      await c.query(
        `update announcements set title=$2, body=$3, valid_from=case when $8 and manual then valid_from else $4 end, valid_to=$5,
                blocks_reservations=$6, active=$7, manual=$8, display_type='modal' where id=$1`,
        [id, title, body, from, to, blocks, input.active, manual],
      );
    } else {
      const res = await c.query<{ id: string }>(
        `insert into announcements (title, body, valid_from, valid_to, display_type, blocks_reservations, active, manual, created_by)
         values ($1,$2,$3,$4,'modal',$5,$6,$7,$8) returning id`,
        [title, body, from, to, blocks, input.active, manual, userId],
      );
      id = res.rows[0].id;
    }
    if (input.image === "remove") {
      await c.query("delete from announcement_images where announcement_id = $1", [id]);
    } else if (image) {
      await c.query(
        `insert into announcement_images (announcement_id, content_type, data) values ($1, $2, $3)
         on conflict (announcement_id) do update set content_type = excluded.content_type, data = excluded.data, updated_at = now()`,
        [id, image.type, image.data],
      );
    }
  });
  return { ok: true };
}

/** Obrázek oznámení pro veřejnou adresu. */
export async function getAnnouncementImage(id: string): Promise<{ type: string; data: Buffer } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = await queryOne<{ content_type: string; data: Buffer }>(
    "select content_type, data from announcement_images where announcement_id = $1",
    [id],
  );
  return row ? { type: row.content_type, data: row.data } : null;
}

export async function setAnnouncementActive(id: string, active: boolean): Promise<void> {
  await query("update announcements set active = $2 where id = $1", [id, active]);
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await query("delete from announcements where id = $1", [id]);
}

import "server-only";
import { query, tx } from "@/lib/db/pool";
import { pragueNow } from "@/lib/time";

export type Shape = "round" | "rect" | "square";
export type FloorTable = { id: string; label: string; capacity: number; shape: Shape; x: number; y: number };
export type FloorZone = { id: string; name: string; sortOrder: number; tables: FloorTable[] };

export async function getFloor(): Promise<FloorZone[]> {
  const zones = await query<{ id: string; name: string; sort_order: number }>(
    "select id, name, sort_order from zones where active order by sort_order, name",
  );
  const tables = await query<{ id: string; zone_id: string; label: string; capacity: number; shape: Shape; x: number; y: number }>(
    "select id, zone_id, label, capacity, shape, x, y from cafe_tables where active order by label",
  );
  return zones.map((z) => ({
    id: z.id,
    name: z.name,
    sortOrder: z.sort_order,
    tables: tables
      .filter((t) => t.zone_id === z.id)
      .map((t) => ({ id: t.id, label: t.label, capacity: t.capacity, shape: t.shape, x: t.x, y: t.y }))
      .sort((a, b) => a.label.localeCompare(b.label, "cs", { numeric: true })),
  }));
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export function validateFloor(zones: FloorZone[]): string | null {
  if (!Array.isArray(zones) || zones.length === 0) return "Plán musí mít alespoň jednu zónu.";
  const zoneNames = new Set<string>();
  for (const z of zones) {
    const name = z.name.trim();
    if (!name || name.length > 60) return "Každá zóna musí mít název (max 60 znaků).";
    if (zoneNames.has(name.toLowerCase())) return `Zóna „${name}“ je v plánu dvakrát.`;
    zoneNames.add(name.toLowerCase());
    const labels = new Set<string>();
    for (const t of z.tables) {
      const label = t.label.trim();
      if (!label || label.length > 30) return `Zóna „${name}“: každý stůl potřebuje číslo nebo název (max 30 znaků).`;
      if (labels.has(label.toLowerCase())) return `Zóna „${name}“: stůl „${label}“ je tam dvakrát.`;
      labels.add(label.toLowerCase());
      if (!Number.isInteger(t.capacity) || t.capacity < 1 || t.capacity > 40) return `Stůl „${label}“: kapacita musí být 1–40.`;
      if (!["round", "rect", "square"].includes(t.shape)) return `Stůl „${label}“: neplatný tvar.`;
      if (!(t.x >= 0 && t.x <= 100 && t.y >= 0 && t.y <= 100)) return `Stůl „${label}“: leží mimo plátno.`;
    }
  }
  return null;
}

/**
 * Uloží celé rozestavění najednou (záměrně jen na výslovný pokyn, ne průběžně).
 * Smazaný stůl s historií se jen vyřadí, stůl s budoucí rezervací smazat nejde.
 */
export async function saveFloor(zones: FloorZone[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const invalid = validateFloor(zones);
  if (invalid) return { ok: false, error: invalid };
  const today = pragueNow().date;

  return tx(async (c): Promise<{ ok: true } | { ok: false; error: string }> => {
    const existingZones = (await c.query<{ id: string }>("select id from zones where active")).rows.map((r) => r.id);
    const existingTables = (await c.query<{ id: string; label: string }>("select id, label from cafe_tables where active")).rows;
    const keepZoneIds = new Set(zones.filter((z) => isUuid(z.id)).map((z) => z.id));
    const keepTableIds = new Set(zones.flatMap((z) => z.tables).filter((t) => isUuid(t.id)).map((t) => t.id));

    // Stoly, které z plánu mizí (samostatně, nebo protože mizí celá zóna).
    const zoneOfTable = new Map(
      (await c.query<{ id: string; zone_id: string }>("select id, zone_id from cafe_tables where active")).rows.map((r) => [r.id, r.zone_id]),
    );
    const removedTables = existingTables.filter((t) => !keepTableIds.has(t.id) || !keepZoneIds.has(zoneOfTable.get(t.id) ?? ""));
    for (const t of removedTables) {
      const future = await c.query(
        `select 1 from reservation_tables rt join reservations r on r.id = rt.reservation_id
          where rt.table_id = $1 and r.status in ('confirmed','seated') and r.res_date >= $2 limit 1`,
        [t.id, today],
      );
      if (future.rowCount) return { ok: false, error: `Stůl „${t.label}“ má budoucí rezervace, nejdřív je přesaďte.` };
    }

    // Zóny
    const zoneIdMap = new Map<string, string>();
    for (const [index, z] of zones.entries()) {
      if (isUuid(z.id) && existingZones.includes(z.id)) {
        await c.query("update zones set name = $2, sort_order = $3 where id = $1", [z.id, z.name.trim(), index]);
        zoneIdMap.set(z.id, z.id);
      } else {
        const row = await c.query<{ id: string }>("insert into zones (name, sort_order) values ($1, $2) returning id", [z.name.trim(), index]);
        zoneIdMap.set(z.id, row.rows[0].id);
      }
    }

    // Stoly: nejdřív odstranění (uvolní čísla), potom úpravy a nové.
    for (const t of removedTables) {
      const used = await c.query("select 1 from reservation_tables where table_id = $1 limit 1", [t.id]);
      if (used.rowCount) await c.query("update cafe_tables set active = false where id = $1", [t.id]);
      else await c.query("delete from cafe_tables where id = $1", [t.id]);
    }
    // Přejmenování stolů si může vyměnit čísla (1↔2), proto se nejdřív uvolní jejich štítky.
    const renamed = [...keepTableIds].filter((id) => existingTables.some((e) => e.id === id));
    if (renamed.length) await c.query("update cafe_tables set label = '~' || left(id::text, 20) where id = any($1::uuid[])", [renamed]);
    for (const z of zones) {
      const zoneId = zoneIdMap.get(z.id) as string;
      for (const t of z.tables) {
        const params = [zoneId, t.label.trim(), t.capacity, t.shape, Math.round(t.x * 100) / 100, Math.round(t.y * 100) / 100];
        if (isUuid(t.id) && existingTables.some((e) => e.id === t.id)) {
          await c.query(
            "update cafe_tables set zone_id=$2, label=$3, capacity=$4, shape=$5, x=$6, y=$7 where id=$1",
            [t.id, ...params],
          );
        } else {
          await c.query("insert into cafe_tables (zone_id, label, capacity, shape, x, y) values ($1,$2,$3,$4,$5,$6)", params);
        }
      }
    }

    // Zóny, které z plánu mizí (po stolech, které v nich byly).
    for (const id of existingZones.filter((id) => !keepZoneIds.has(id))) {
      const used = await c.query(
        "select 1 from cafe_tables t join reservation_tables rt on rt.table_id = t.id where t.zone_id = $1 limit 1",
        [id],
      );
      const usedAsExtra = await c.query("select 1 from reservations where extra_zone_id = $1 limit 1", [id]);
      if (used.rowCount || usedAsExtra.rowCount) await c.query("update zones set active = false where id = $1", [id]);
      else {
        await c.query("delete from cafe_tables where zone_id = $1", [id]);
        await c.query("delete from zones where id = $1", [id]);
      }
    }
    return { ok: true };
  }).catch((err: unknown) => {
    const code = typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "";
    if (code === "23505") return { ok: false as const, error: "Název zóny nebo číslo stolu se v plánu opakuje." };
    throw err;
  });
}

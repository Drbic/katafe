// Ukázková data pro ladění vzhledu administrace.
//   node --env-file=.env.local scripts/seed-mock.mjs          vloží ukázkové rezervace a oznámení
//   node --env-file=.env.local scripts/seed-mock.mjs --clear  všechno ukázkové zase smaže
// Ukázkové rezervace poznáte podle e-mailu @mock.katafe.test, oznámení podle "(ukázka)" v názvu.
import pg from "pg";

const MOCK_DOMAIN = "mock.katafe.test";
const clear = process.argv.includes("--clear");

if (!process.env.DATABASE_URL) {
  console.error("Chybí DATABASE_URL (spusťte s --env-file=.env.local).");
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

async function wipe() {
  await client.query(
    `delete from reservation_events where reservation_id in (select id from reservations where email like $1)`,
    [`%@${MOCK_DOMAIN}`],
  );
  const r = await client.query(`delete from reservations where email like $1`, [`%@${MOCK_DOMAIN}`]);
  const a = await client.query(`delete from announcements where title like '%(ukázka)%'`);
  console.log(`Smazáno: ${r.rowCount} rezervací, ${a.rowCount} oznámení.`);
}

if (clear) {
  await wipe();
  await client.end();
  process.exit(0);
}

await wipe(); // ať se data nehromadí při opakovaném spuštění

const t = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "");
let phoneSeq = 100;
const phone = () => `+420 777 ${String(phoneSeq).slice(0, 3)} ${String(phoneSeq++ * 7 % 900 + 100)}`;

// ---------- dnešek: ručně namíchané, aby šly vidět všechny stavy, štítky i přídavný stůl ----------
const today = [
  ["08:30", 60, 2, ["1"], "completed", "Petra Nováková", "web", "", ""],
  ["09:00", 90, 4, ["3"], "completed", "Martin Dvořák", "admin", "Brunch, jedno malé dítě", ""],
  ["09:30", 60, 2, ["2"], "completed", "Lucie Horáková", "web", "", ""],
  ["10:00", 90, 6, ["5"], "completed", "Rodina Svobodova", "admin", "Oslava narozenin, dort si přineseme sami", ""],
  ["11:00", 90, 3, ["4"], "seated", "Jan Procházka", "web", "Alergie na lepek, prosím bez pečiva", "Upozornit kuchyň"],
  ["11:30", 60, 2, ["1"], "seated", "Tereza Králová", "web", "", ""],
  ["12:00", 120, 8, ["6"], "seated", "Firma Kovář s.r.o.", "admin", "", "Platí jeden, faktura na firmu"],
  ["12:30", 90, 5, ["3"], "confirmed", "Eva Marešová", "web", "Přijdeme s kočárkem", ""],
  ["13:00", 90, 2, ["2"], "confirmed", "Ondřej Beneš", "admin", "", ""],
  ["13:30", 90, 4, ["Z3"], "confirmed", "Klára Veselá", "web", "Máme psa, můžeme na zahrádku?", ""],
  ["14:00", 90, 10, ["5", "6"], "confirmed", "Pavel Šimek", "admin", "Narozeniny, děti si chtějí hrát v koutku", "Spojit stoly 5 a 6"],
  ["15:00", 60, 2, ["1"], "confirmed", "Anna Černá", "web", "", ""],
  ["16:00", 90, 6, ["Z4"], "confirmed", "Radka Poláková", "web", "", ""],
  ["17:00", 90, 3, ["4"], "confirmed", "Tomáš Jelínek", "admin", "", "[PŘÍDAVNÝ STŮL - Zahrádka] Nutno připravit stůl a židle", "Zahrádka"],
  ["18:00", 120, 2, ["2"], "confirmed", "Barbora Němcová", "admin", "Výročí, prosím svíčku na stůl", ""],
  ["19:00", 60, 2, [], "pending", "Michal Fiala", "web", "", ""],
  ["20:00", 60, 4, [], "pending", "Jitka Dušková", "web", "Koutek pro děti prosím", ""],
  ["12:00", 90, 2, ["Z1"], "cancelled", "Lukáš Vlček", "web", "", ""],
  ["14:00", 60, 3, [], "rejected", "Hana Kučerová", "web", "", "", null, "Kapacita vyčerpána"],
];

// ---------- ostatní dny: vyrobené automaticky ----------
const surnames = ["Novotný", "Svoboda", "Marek", "Pospíšil", "Hájek", "Kolář", "Bartoš", "Vaněk", "Urban", "Soukup", "Havlíková", "Kopecká", "Navrátilová", "Říhová", "Sedláčková"];
const firsts = ["Jiří", "Petr", "Jana", "Marie", "Karel", "Zuzana", "David", "Veronika", "Filip", "Monika", "Adam", "Kateřina", "Štěpán", "Nikola", "Dominik"];
const notes = ["", "", "", "Alergie na ořechy", "Oslava, přineseme dort", "Kočárek", "Dětský koutek, prosím", "", "Máme psa", ""];
const slots = ["09:00", "09:30", "10:30", "11:00", "12:00", "12:30", "13:30", "14:30", "15:30", "17:00", "18:30"];
const parties = [2, 2, 3, 4, 2, 5, 2, 6, 3, 2, 4];

function generated(dayOffset, count, statusFor) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const seed = (dayOffset + 20) * 31 + i * 7;
    const name = `${firsts[seed % firsts.length]} ${surnames[(seed * 3) % surnames.length]}`;
    out.push({
      start: slots[(i * 2 + (dayOffset % 3 + 3)) % slots.length],
      dur: i % 4 === 3 ? 120 : 90,
      party: parties[seed % parties.length],
      name,
      note: notes[seed % notes.length],
      source: i % 3 === 0 ? "admin" : "web",
      status: statusFor(i),
    });
  }
  return out;
}

const SQL_TABLES = await client.query(
  `select t.id, t.label, t.capacity, z.name zone, z.id zone_id from cafe_tables t join zones z on z.id=t.zone_id where t.active order by z.sort_order, t.capacity, t.label`,
);
const tableByLabel = new Map(SQL_TABLES.rows.map((r) => [r.label, r]));
const zoneIdByName = new Map(SQL_TABLES.rows.map((r) => [r.zone, r.zone_id]));
const kavarna = SQL_TABLES.rows.filter((r) => r.zone === "Kavárna");

// Přiřazení stolů tak, aby se na stejném stole nic nepřekrývalo.
function allocate(rows, take) {
  const busy = new Map(); // label -> [[from,to]]
  const free = (label, a, b) => !(busy.get(label) ?? []).some(([x, y]) => a < y && b > x);
  const mark = (label, a, b) => busy.set(label, [...(busy.get(label) ?? []), [a, b]]);
  for (const row of rows.filter((r) => take(r))) {
    const a = t(row.start);
    const b = a + row.dur;
    const pick = kavarna.filter((tb) => tb.capacity >= row.party && free(tb.label, a, b)).sort((x, y) => x.capacity - y.capacity)[0];
    if (pick) {
      row.tables = [pick.label];
      mark(pick.label, a, b);
    } else {
      row.tables = [];
    }
  }
}

const plan = []; // { dayOffset, ...reservace }

// dnešek
for (const r of today) {
  const [start, dur, party, tables, status, name, source, guestNote, staffNote, extraZone, rejectReason] = r;
  plan.push({ dayOffset: 0, start, dur, party, tables, status, name, source, guestNote, staffNote, extraZone: extraZone ?? null, rejectReason: rejectReason ?? "" });
}

// včera: 13 hotových + 1 zrušená (aby šlo "porovnání se včerejškem")
{
  const rows = generated(-1, 13, () => "completed");
  rows.push({ start: "15:00", dur: 60, party: 2, name: "Vojtěch Dolejší", note: "", source: "web", status: "cancelled" });
  allocate(rows, (r) => r.status === "completed");
  for (const r of rows) plan.push({ dayOffset: -1, start: r.start, dur: r.dur, party: r.party, tables: r.tables ?? [], status: r.status, name: r.name, source: r.source, guestNote: r.note, staffNote: "", extraZone: null, rejectReason: "" });
}
// zítra a dalších pár dní: potvrzené + občas čekající
for (const [off, count, pendingAt] of [[1, 9, [4]], [2, 5, [2]], [3, 6, []], [4, 4, [1, 3]], [5, 7, []], [6, 3, [0]]]) {
  const rows = generated(off, count, (i) => (pendingAt.includes(i) ? "pending" : "confirmed"));
  allocate(rows, (r) => r.status === "confirmed");
  for (const r of rows) plan.push({ dayOffset: off, start: r.start, dur: r.dur, party: r.party, tables: r.tables ?? [], status: r.status, name: r.name, source: r.source, guestNote: r.note, staffNote: "", extraZone: null, rejectReason: "" });
}

const ACTOR = "Filip";
const STATUS_CS = { pending: "Čeká na schválení", confirmed: "Schváleno", seated: "Usazeno", completed: "Dokončeno", cancelled: "Zrušeno", rejected: "Zamítnuto" };

let created = 0;
await client.query("begin");
try {
  let pendingIdx = 0;
  for (const p of plan) {
    const email = `${slug(p.name)}@${MOCK_DOMAIN}`;
    p.phoneVal = phone();
    const tablesRows = p.tables.map((l) => tableByLabel.get(l)).filter(Boolean);
    const extra = Boolean(p.extraZone);
    const blocking = p.status === "confirmed" || p.status === "seated";
    // čekající žádosti vznikly před chvílí (nejstarší před několika hodinami), ostatní den předem
    const createdSql = p.status === "pending" ? `now() - make_interval(mins => $13::int)` : `(r.d::timestamp - interval '1 day' + make_interval(mins => $13::int)) at time zone 'Europe/Prague'`;
    const offsetMin = p.status === "pending" ? 25 + (pendingIdx++) * 70 : 600 + (created % 8) * 37;
    const res = await client.query(
      `with r as (select ((now() at time zone 'Europe/Prague')::date + $1::int) d)
       insert into reservations (status, guest_name, phone, email, party_size, res_date, start_min, duration_min, guest_note, staff_note,
                                 source, extra_table, extra_zone_id, reject_reason, created_at, updated_at)
       select $2::text, $3::text, $4::text, $5::text, $6::int, r.d, $7::int, $8::int, $9::text, $10::text, $11::text, $12::boolean, $14::uuid, $15::text, ${createdSql}, ${createdSql} from r
       returning id, res_date::text, created_at`,
      [
        p.dayOffset, p.status, p.name, p.phoneVal, email, p.party, t(p.start), p.dur, p.guestNote || null, p.staffNote || null,
        p.source, extra, offsetMin, extra ? zoneIdByName.get(p.extraZone) : null, p.rejectReason || null,
      ],
    );
    const row = res.rows[0];
    for (const tb of tablesRows) {
      await client.query(
        `insert into reservation_tables (reservation_id, table_id, res_date, span, is_blocking) values ($1, $2, $3, int4range($4, $5), $6)`,
        [row.id, tb.id, row.res_date, t(p.start), t(p.start) + p.dur, blocking],
      );
    }

    // historie: vznik → (schválení) → průběh
    const summary = (status) => ({
      guestName: p.name, phone: p.phoneVal, partySize: p.party, date: row.res_date, startMin: t(p.start), durationMin: p.dur, status,
      tables: p.tables, extraTable: extra, extraZone: p.extraZone,
    });
    const tablesText = tablesRows.map((x) => `${x.label} (${x.zone})`).join(", ") || "—";
    const startAt = `((select r.d from (select '${row.res_date}'::date d) r) + ${t(p.start)} * interval '1 minute') at time zone 'Europe/Prague'`;
    const ev = (type, source, who, when, changes, note) =>
      client.query(
        `insert into reservation_events (reservation_id, event_type, source, actor_name, summary, changes, note, created_at)
         values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, ${when})`,
        [row.id, type, source, who, JSON.stringify(summary(p.status)), JSON.stringify(changes), note],
      );
    await ev("created", p.source, p.source === "web" ? "Host (web)" : ACTOR, `'${new Date(row.created_at).toISOString()}'::timestamptz`, [], p.source === "web" ? "Vytvořeno přes webové stránky" : "Vytvořeno v administraci");
    if (p.status !== "pending") {
      const when = `'${new Date(new Date(row.created_at).getTime() + 20 * 60000).toISOString()}'::timestamptz`;
      if (p.status === "rejected") {
        await ev("rejected", "admin", ACTOR, when, [{ field: "status", label: "Stav", from: STATUS_CS.pending, to: STATUS_CS.rejected }], p.rejectReason);
      } else {
        const changes = [{ field: "status", label: "Stav", from: STATUS_CS.pending, to: STATUS_CS.confirmed }];
        if (p.tables.length) changes.push({ field: "tables", label: "Stoly", from: "—", to: tablesText });
        if (extra) changes.push({ field: "extra", label: "Přídavný stůl", from: "—", to: p.extraZone });
        if (p.source === "web" || p.status === "cancelled") await ev("approved", "admin", ACTOR, when, changes, null);
      }
    }
    if (["seated", "completed"].includes(p.status)) {
      await ev("seated", "admin", ACTOR, startAt, [{ field: "status", label: "Stav", from: STATUS_CS.confirmed, to: STATUS_CS.seated }], null);
    }
    if (p.status === "completed") {
      await ev("completed", "admin", ACTOR, `${startAt} + ${p.dur} * interval '1 minute'`, [{ field: "status", label: "Stav", from: STATUS_CS.seated, to: STATUS_CS.completed }], null);
    }
    if (p.status === "cancelled") {
      await ev("cancelled", "admin", ACTOR, `${startAt} - interval '3 hours'`, [{ field: "status", label: "Stav", from: STATUS_CS.confirmed, to: STATUS_CS.cancelled }], null);
    }
    created++;
  }

  // jedna změna času u dnešní rezervace – ať má Historie i záznam "před → po"
  const changed = await client.query(
    `select id, res_date::text d, phone from reservations where email like $1 and res_date = (now() at time zone 'Europe/Prague')::date and guest_name = 'Ondřej Beneš'`,
    [`%@${MOCK_DOMAIN}`],
  );
  if (changed.rows[0]) {
    await client.query(
      `insert into reservation_events (reservation_id, event_type, source, actor_name, summary, changes, note, created_at)
       values ($1, 'updated', 'admin', $2, $3::jsonb, $4::jsonb, null, now() - interval '3 hours')`,
      [
        changed.rows[0].id, ACTOR,
        JSON.stringify({ guestName: "Ondřej Beneš", phone: changed.rows[0].phone, partySize: 2, date: changed.rows[0].d, startMin: t("13:00"), durationMin: 90, status: "confirmed", tables: ["2"], extraTable: false, extraZone: null }),
        JSON.stringify([{ field: "startMin", label: "Čas", from: "12:30", to: "13:00" }, { field: "partySize", label: "Počet osob", from: "3", to: "2" }]),
      ],
    );
  }

  // oznámení: všechna vypnutá nebo prošlá, ať se nic neobjeví na veřejném webu
  const ann = [
    ["Zavřeno kvůli firemní akci (ukázka)", "Zavřeno od 14:00. Děkujeme za pochopení.", "-10 days", "-9 days", "banner", true, true],
    ["Letní zahrádka otevřena (ukázka)", "Od příštího týdne vás čekáme i venku.", "+7 days", "+30 days", "banner", false, false],
    ["Vánoční otevírací doba (ukázka)", "O svátcích máme upravenou otevírací dobu.", "+20 days", "+35 days", "modal", false, false],
  ];
  for (const [title, body, from, to, type, blocks, active] of ann) {
    await client.query(
      `insert into announcements (title, body, valid_from, valid_to, display_type, blocks_reservations, active)
       values ($1, $2, now() + $3::interval, now() + $4::interval, $5, $6, $7)`,
      [title, body, from, to, type, blocks, active],
    );
  }
  await client.query("commit");
  console.log(`Vloženo ${created} ukázkových rezervací a ${ann.length} oznámení.`);
} catch (err) {
  await client.query("rollback");
  console.error("Chyba, nic se neuložilo:", err.message);
  process.exitCode = 1;
}
await client.end();

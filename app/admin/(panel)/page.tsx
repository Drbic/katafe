import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { getPendingCount, getTableCount, listReservations } from "@/lib/data/reservations";
import { addDays, isIsoDate, pragueNow } from "@/lib/time";
import DaySwitcher from "@/components/admin/DaySwitcher";
import GuestSearch from "@/components/admin/GuestSearch";
import NewReservationButton from "@/components/admin/NewReservationButton";
import ReservationItem from "@/components/admin/ReservationItem";
import { formatDateLong } from "@/lib/format";

export const metadata = { title: "Přehled dne" };
export const dynamic = "force-dynamic";

const live = <T extends { status: string }>(list: T[]) => list.filter((r) => r.status !== "cancelled" && r.status !== "rejected");
const guests = (list: { partySize: number; status: string }[]) => list.filter((r) => r.status !== "pending").reduce((s, r) => s + r.partySize, 0);

function since(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `${Math.max(min, 1)} min`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h`;
  return `${Math.round(min / 1440)} dny`;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ den?: string }> }) {
  const user = await requireUser();
  // Obsluha (tablet za barem) pracuje jen v Provozu, správce se sem dostane z menu.
  if (user.role === "staff") redirect("/admin/provoz");
  const { den } = await searchParams;
  const now = pragueNow();
  const date = den && isIsoDate(den) ? den : now.date;

  const [reservations, previous, tableCount, pendingTotal, pendingList] = await Promise.all([
    listReservations({ from: date, to: date, order: "asc" }),
    listReservations({ from: addDays(date, -1), to: addDays(date, -1) }),
    getTableCount(),
    getPendingCount(),
    listReservations({ statuses: ["pending"], sort: "created", order: "asc", limit: 1 }),
  ]);

  const shown = live(reservations);
  const hidden = reservations.filter((r) => r.status === "cancelled" || r.status === "rejected");
  const isToday = date === now.date;

  // Rezervace: porovnání s předchozím dnem.
  const diff = shown.length - live(previous).length;
  const vs = isToday ? "včerejšku" : "předchozímu dni";
  const reservationsSub = diff === 0 ? `Stejně jako ${isToday ? "včera" : "den předtím"}` : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} oproti ${vs}`;

  // Hosté: kolik jich už sedí a kolik ještě dorazí.
  const seatedGuests = reservations.filter((r) => r.status === "seated").reduce((s, r) => s + r.partySize, 0);
  const arriving = reservations.filter((r) => r.status === "confirmed").reduce((s, r) => s + r.partySize, 0);
  const guestsSub = shown.length === 0 ? "Žádné rezervace" : `${seatedGuests} usazeno · ${arriving} dorazí`;

  // Čekající: jak dlouho čeká nejstarší.
  const pendingSub = pendingList.length === 0 ? "Vše vyřízeno" : `Nejstarší čeká ${since(pendingList[0].createdAt)}`;

  // Zaplněnost: obsazené stoly (usazení hosté) z celkového počtu, pod tím procenta.
  const occupiedTables = new Set(reservations.filter((r) => r.status === "seated").flatMap((r) => r.tables.map((t) => t.id))).size;
  const pct = tableCount > 0 ? Math.round((occupiedTables / tableCount) * 100) : 0;
  const occupancySub = isToday ? `${pct} % stolů obsazeno` : "Zaplněnost jen pro dnešek";

  const admin = user.role === "admin";

  return (
    <div className="stack stack--lg">
      <div className="page__head">
        <h1 className="adm-title">Přehled dne</h1>
        <NewReservationButton />
      </div>

      <div className="dash">
        <section className="metrics" aria-label="Souhrn dne">
          <div className="metric">
            <span className="metric__label">Rezervace {isToday ? "dnes" : "v tento den"}</span>
            <strong className="metric__value">{shown.length}</strong>
            <span className="metric__sub">{reservationsSub}</span>
          </div>
          <div className="metric">
            <span className="metric__label">Očekávaní hosté</span>
            <strong className="metric__value">{guests(shown)}</strong>
            <span className="metric__sub">{guestsSub}</span>
          </div>
          <Link href="/admin/cekajici" className={`metric metric--link ${pendingTotal > 0 ? "metric--alert" : ""}`}>
            <span className="metric__label">Čeká na schválení</span>
            <strong className="metric__value">{pendingTotal}</strong>
            <span className="metric__sub">{pendingSub}</span>
          </Link>
          <div className="metric">
            <span className="metric__label">Aktuální zaplněnost</span>
            <strong className="metric__value">{isToday ? `${occupiedTables}/${tableCount}` : "—"}</strong>
            <span className="metric__sub">{occupancySub}</span>
          </div>
        </section>

        <div className="dash__main">
          <DaySwitcher date={date} today={now.date}>
            <GuestSearch isAdmin={admin} defaultDate={now.date} />
          </DaySwitcher>

          <section className="stack" aria-label={`Rezervace ${formatDateLong(date)}`}>
            <h2 className="adm-h2">{formatDateLong(date)}</h2>
            {shown.length === 0 && <p className="empty">Na tento den zatím nejsou žádné rezervace.</p>}
            {shown.map((r) => (
              <ReservationItem key={r.id} r={r} isAdmin={admin} defaultDate={now.date} />
            ))}
            {hidden.length > 0 && (
              <details className="fold">
                <summary>Zrušené a zamítnuté ({hidden.length})</summary>
                <div className="stack">
                  {hidden.map((r) => (
                    <ReservationItem key={r.id} r={r} isAdmin={admin} defaultDate={now.date} />
                  ))}
                </div>
              </details>
            )}
          </section>
        </div>

      </div>
    </div>
  );
}

import { requireUser } from "@/lib/auth/dal";
import { getFloor } from "@/lib/data/floor";
import { listReservations } from "@/lib/data/reservations";
import { isIsoDate, pragueNow } from "@/lib/time";
import { STATUS_LABEL, type Status } from "@/lib/reservation-types";
import NewReservationButton from "@/components/admin/NewReservationButton";
import ReservationFilters from "@/components/admin/ReservationFilters";
import ReservationItem from "@/components/admin/ReservationItem";

export const metadata = { title: "Rezervace" };
export const dynamic = "force-dynamic";

type SP = { od?: string; do?: string; stav?: string; zona?: string; q?: string; f?: string };

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = pragueNow().date;
  // Bez filtrů se ukazují rezervace od dneška dál; po prvním použití filtru se řídí jen jím.
  const filtered = sp.f === "1";
  const from = sp.od && isIsoDate(sp.od) ? sp.od : filtered ? "" : today;
  const to = sp.do && isIsoDate(sp.do) ? sp.do : "";
  const status = sp.stav && sp.stav in STATUS_LABEL ? (sp.stav as Status) : "";
  const zones = (await getFloor()).map((z) => ({ id: z.id, name: z.name }));
  const zone = zones.some((z) => z.id === sp.zona) ? (sp.zona as string) : "";
  const q = (sp.q ?? "").slice(0, 80);

  const items = await listReservations({
    from: from || undefined,
    to: to || undefined,
    statuses: status ? [status] : undefined,
    zoneId: zone || undefined,
    q,
    order: from || !filtered ? "asc" : "desc",
    limit: 300,
  });

  return (
    <div className="stack stack--lg">
      <div className="page__head">
        <h1 className="adm-title">
          Rezervace
        </h1>
        <NewReservationButton />
      </div>
      <ReservationFilters from={from} to={to} status={status} zone={zone} q={q} zones={zones} />
      <p className="muted" aria-live="polite">
        Nalezeno: {items.length}
        {items.length === 300 ? " (zobrazeno prvních 300, zúžte filtr)" : ""}
      </p>
      {items.length === 0 && <p className="empty">Žádné rezervace neodpovídají filtru.</p>}
      <div className="stack">
        {items.map((r) => (
          <ReservationItem key={r.id} r={r} isAdmin={user.role === "admin"} showDate defaultDate={today} />
        ))}
      </div>
    </div>
  );
}

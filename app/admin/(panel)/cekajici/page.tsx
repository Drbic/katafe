import { requireUser } from "@/lib/auth/dal";
import { listReservations } from "@/lib/data/reservations";
import { pragueNow } from "@/lib/time";
import ReservationItem from "@/components/admin/ReservationItem";

export const metadata = { title: "Ke schválení" };
export const dynamic = "force-dynamic";

export default async function PendingPage() {
  const user = await requireUser();
  const items = await listReservations({ statuses: ["pending"], sort: "created", order: "asc", limit: 200 });
  const today = pragueNow().date;
  return (
    <div className="stack stack--lg">
      <div className="page__head">
        <h1 className="adm-title">
          Ke schválení
        </h1>
        <p className="muted">Nejstarší žádosti nahoře. Po schválení se hostovi přiřadí stůl.</p>
      </div>
      {items.length === 0 && <p className="empty">Žádné čekající žádosti. Všechno je vyřízené.</p>}
      <div className="stack">
        {items.map((r) => (
          <ReservationItem key={r.id} r={r} isAdmin={user.role === "admin"} showDate defaultDate={today} />
        ))}
      </div>
    </div>
  );
}

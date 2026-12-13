import { requireUser } from "@/lib/auth/dal";
import { getFloor } from "@/lib/data/floor";
import { getExceptions, getWeeklyHours, resolveDay } from "@/lib/data/hours";
import { listReservations } from "@/lib/data/reservations";
import { isIsoDate, pragueNow } from "@/lib/time";
import ProvozApp from "@/components/provoz/ProvozApp";

export const dynamic = "force-dynamic";

export default async function ProvozPage({ searchParams }: { searchParams: Promise<{ den?: string }> }) {
  const user = await requireUser({ area: "provoz" });
  const { den } = await searchParams;
  const now = pragueNow();
  const date = den && isIsoDate(den) ? den : now.date;

  const [floor, reservations, pending, weekly, exceptions] = await Promise.all([
    getFloor(),
    listReservations({ from: date, to: date, order: "asc" }),
    listReservations({ statuses: ["pending"], sort: "created", order: "asc", limit: 100 }),
    getWeeklyHours(),
    getExceptions(date, date),
  ]);
  const info = resolveDay(date, weekly, exceptions);

  return (
    <ProvozApp
      user={{ name: user.displayName, role: user.role }}
      date={date}
      today={now.date}
      nowMin={now.minutes}
      generatedAt={new Date().toISOString()}
      floor={floor}
      reservations={reservations}
      pending={pending}
      day={{ closed: info.closed, blocks: info.blocks, note: info.note }}
    />
  );
}

import { requireAdmin } from "@/lib/auth/dal";
import { getExceptions, getWeeklyHours } from "@/lib/data/hours";
import { pragueNow } from "@/lib/time";
import HoursManager from "@/components/admin/HoursManager";

export const metadata = { title: "Otevírací doba" };
export const dynamic = "force-dynamic";

export default async function HoursPage() {
  await requireAdmin();
  const today = pragueNow().date;
  // Výjimky od začátku letošního roku (svátky) do konce příštího; ruční uzavření se z nich berou od dneška.
  const year = Number(today.slice(0, 4));
  const [weekly, exceptions] = await Promise.all([getWeeklyHours(), getExceptions(`${year}-01-01`, `${year + 1}-12-31`)]);
  return <HoursManager weekly={weekly} exceptions={exceptions} today={today} />;
}

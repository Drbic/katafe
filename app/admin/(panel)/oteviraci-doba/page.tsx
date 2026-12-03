import { requireAdmin } from "@/lib/auth/dal";
import { getExceptions, getWeeklyHours } from "@/lib/data/hours";
import { pragueNow } from "@/lib/time";
import HoursManager from "@/components/admin/HoursManager";

export const metadata = { title: "Otevírací doba" };
export const dynamic = "force-dynamic";

export default async function HoursPage() {
  await requireAdmin();
  const today = pragueNow().date;
  const [weekly, exceptions] = await Promise.all([getWeeklyHours(), getExceptions(today)]);
  return <HoursManager weekly={weekly} exceptions={exceptions} today={today} />;
}

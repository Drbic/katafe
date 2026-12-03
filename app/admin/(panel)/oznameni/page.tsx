import { requireAdmin } from "@/lib/auth/dal";
import { listAnnouncements } from "@/lib/data/announcements";
import { pragueNow } from "@/lib/time";
import AnnouncementsManager from "@/components/admin/AnnouncementsManager";

export const metadata = { title: "Oznámení a uzavírky" };
export const dynamic = "force-dynamic";

export default async function AnnouncementsPage() {
  await requireAdmin();
  const items = await listAnnouncements();
  return <AnnouncementsManager items={items} today={pragueNow().date} />;
}

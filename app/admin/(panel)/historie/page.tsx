import { requireUser } from "@/lib/auth/dal";
import { getHistory } from "@/lib/data/history";
import { isIsoDate } from "@/lib/time";
import HistoryView from "@/components/admin/HistoryView";

export const metadata = { title: "Historie" };
export const dynamic = "force-dynamic";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ q?: string; den?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const day = sp.den && isIsoDate(sp.den) ? sp.den : "";
  const cards = await getHistory({ q, day });
  return <HistoryView cards={cards} q={q} day={day} />;
}

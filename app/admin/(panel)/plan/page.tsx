import { requireAdmin } from "@/lib/auth/dal";
import { getFloor } from "@/lib/data/floor";
import TablesEditor from "@/components/admin/TablesEditor";

export const metadata = { title: "Plán stolů" };
export const dynamic = "force-dynamic";

export default async function FloorPage() {
  await requireAdmin();
  const zones = await getFloor();
  return (
    <div className="stack stack--lg">
      <h1 className="adm-title">Plán stolů</h1>
      <TablesEditor key={JSON.stringify(zones)} zones={zones} />
    </div>
  );
}

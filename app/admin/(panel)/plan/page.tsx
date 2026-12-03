import { requireUser } from "@/lib/auth/dal";
import { getFloor } from "@/lib/data/floor";
import FloorEditor from "@/components/admin/FloorEditor";

export const metadata = { title: "Plán stolů" };
export const dynamic = "force-dynamic";

export default async function FloorPage() {
  const user = await requireUser();
  const zones = await getFloor();
  return (
    <div className="stack stack--lg">
      <h1 className="adm-title">
        Plán stolů
      </h1>
      <FloorEditor key={JSON.stringify(zones)} zones={zones} isAdmin={user.role === "admin"} />
    </div>
  );
}

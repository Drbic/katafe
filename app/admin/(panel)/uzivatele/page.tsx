import { requireAdmin } from "@/lib/auth/dal";
import { listUsers } from "@/lib/data/users";
import UsersManager from "@/components/admin/UsersManager";

export const metadata = { title: "Uživatelé" };
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const me = await requireAdmin();
  const users = await listUsers();
  return <UsersManager users={users} meId={me.id} />;
}

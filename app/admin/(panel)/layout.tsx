import { requireUser } from "@/lib/auth/dal";
import { getPendingCount } from "@/lib/data/reservations";
import AdminShell from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ allowPasswordChange: true });
  const pending = user.mustChangePassword ? 0 : await getPendingCount();
  return (
    <AdminShell
      user={{ name: user.displayName, role: user.role }}
      pending={pending}
      locked={user.mustChangePassword}
    >
      {children}
    </AdminShell>
  );
}

import { requireUser } from "@/lib/auth/dal";
import AdminShell from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ allowPasswordChange: true });
  return (
    <AdminShell user={{ name: user.displayName, role: user.role }} pending={0} locked={user.mustChangePassword}>
      {children}
    </AdminShell>
  );
}

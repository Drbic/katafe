import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/dal";
import LoginForm from "@/app/admin/login/LoginForm";

export const metadata = { title: "Přihlášení" };
export const dynamic = "force-dynamic";

export default async function ProvozLoginPage() {
  if (await getCurrentUser()) redirect("/provoz");
  return (
    <main className="login">
      <div className="login__box">
        <p className="login__brand">KATAFE</p>
        <h1 className="adm-title">Provoz</h1>
        <p className="muted">Přihlaste se účtem provozovny.</p>
        <LoginForm area="provoz" />
      </div>
    </main>
  );
}

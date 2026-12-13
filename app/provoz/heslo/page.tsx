import { requireUser } from "@/lib/auth/dal";
import PasswordForm from "@/app/admin/(panel)/profil/PasswordForm";

export const metadata = { title: "Nové heslo" };
export const dynamic = "force-dynamic";

/** Účet provozovny s dočasným heslem si ho tady před prvním použitím změní (do administrace nemá přístup). */
export default async function ProvozPasswordPage() {
  const user = await requireUser({ area: "provoz", allowPasswordChange: true });
  return (
    <main className="login">
      <div className="login__box">
        <p className="login__brand">KATAFE</p>
        <h1 className="adm-title">Nové heslo</h1>
        <p className="muted">
          Účet <strong>{user.username}</strong>
          {user.mustChangePassword ? " má dočasné heslo. Než budete pokračovat, zvolte si vlastní." : "."}
        </p>
        <PasswordForm />
      </div>
    </main>
  );
}

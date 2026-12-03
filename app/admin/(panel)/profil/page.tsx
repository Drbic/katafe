import { requireUser } from "@/lib/auth/dal";
import PasswordForm from "./PasswordForm";

export const metadata = { title: "Můj profil" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await requireUser({ allowPasswordChange: true });
  return (
    <div className="stack stack--lg" style={{ maxWidth: 520 }}>
      <h1 className="adm-title">
        Můj profil
      </h1>
      <p>
        Přihlášen jako <strong>{user.displayName}</strong> ({user.username}) · {user.role === "admin" ? "správce" : "obsluha"}
      </p>
      {user.mustChangePassword && (
        <p className="alert alert--warn">
          Máte dočasné heslo. Než budete pokračovat, zvolte si vlastní.
        </p>
      )}
      <PasswordForm />
    </div>
  );
}

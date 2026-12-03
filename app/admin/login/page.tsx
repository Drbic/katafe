import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/dal";
import LoginForm from "./LoginForm";

export const metadata = { title: "Přihlášení" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/admin");
  return (
    <main className="login">
      <div className="login__box">
        <p className="login__brand">KATAFE</p>
        <h1 className="adm-title">
          Administrace
        </h1>
        <p className="muted">Přihlaste se svým jménem a heslem.</p>
        <LoginForm />
      </div>
    </main>
  );
}

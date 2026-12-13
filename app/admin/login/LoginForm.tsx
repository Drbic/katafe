"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/actions/auth";

/** area = část webu, kam se přihlašuje ("admin" je jen pro správce, "provoz" pro tablet). */
export default function LoginForm({ area = "admin" }: { area?: "admin" | "provoz" }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="area" value={area} />
      <label className="field">
        <span>Uživatelské jméno</span>
        <input name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" required autoFocus />
      </label>
      <label className="field">
        <span>Heslo</span>
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {state?.error && (
        <p className="alert alert--error" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn btn--primary btn--lg" type="submit" disabled={pending}>
        {pending ? "Přihlašuji…" : "Přihlásit se"}
      </button>
    </form>
  );
}

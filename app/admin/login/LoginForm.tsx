"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/actions/auth";

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="stack" noValidate>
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

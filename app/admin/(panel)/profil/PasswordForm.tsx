"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/actions/auth";

export default function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="stack" noValidate>
      <h2 className="adm-h2">Změna hesla</h2>
      <label className="field">
        <span>Současné heslo</span>
        <input name="current" type="password" autoComplete="current-password" required />
      </label>
      <label className="field">
        <span>Nové heslo (min. 10 znaků, písmeno i číslice)</span>
        <input name="next" type="password" autoComplete="new-password" required minLength={10} />
      </label>
      <label className="field">
        <span>Nové heslo znovu</span>
        <input name="again" type="password" autoComplete="new-password" required />
      </label>
      {state?.error && (
        <p className="alert alert--error" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && <p className="alert alert--ok">{state.ok}</p>}
      <button className="btn btn--primary btn--lg" type="submit" disabled={pending}>
        {pending ? "Ukládám…" : "Změnit heslo"}
      </button>
    </form>
  );
}

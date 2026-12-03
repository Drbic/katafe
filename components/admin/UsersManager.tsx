"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createUserAction, resetPasswordAction, setUserActiveAction, setUserRoleAction } from "@/app/actions/admin";
import type { UserDTO } from "@/lib/data/users";
import { Modal } from "./ui";

function tempPassword() {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("") + "7";
}

export default function UsersManager({ users, meId }: { users: UserDTO[]; meId: string }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ username: "", displayName: "", role: "staff" as "admin" | "staff", password: "" });
  const [resetFor, setResetFor] = useState<UserDTO | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [shown, setShown] = useState<{ title: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const res = await createUserAction(form);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setShown({ title: `Uživatel ${form.username} vytvořen`, password: form.password });
    setCreating(false);
    router.refresh();
  }

  async function doReset() {
    if (!resetFor) return;
    setBusy(true);
    setError(null);
    const res = await resetPasswordAction(resetFor.id, resetPw);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setShown({ title: `Nové dočasné heslo pro ${resetFor.username}`, password: resetPw });
    setResetFor(null);
    router.refresh();
  }

  async function row(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setRowError(null);
    const res = await fn();
    if (!res.ok) return setRowError(res.error ?? "Nepovedlo se.");
    router.refresh();
  }

  return (
    <div className="stack stack--lg">
      <div className="page__head">
        <h1 className="adm-title">
          Uživatelé
        </h1>
        <button
          className="btn btn--primary btn--lg"
          onClick={() => {
            setError(null);
            setForm({ username: "", displayName: "", role: "staff", password: tempPassword() });
            setCreating(true);
          }}
        >
          + Nový uživatel
        </button>
      </div>
      <p className="muted">
        Správce smí všechno. Obsluha smí schvalovat a vytvářet rezervace, přesazovat stoly, usazovat hosty a psát poznámky – nesmí měnit otevírací dobu, plán sálu, oznámení ani mazat. Uživatel si při prvním přihlášení musí změnit dočasné heslo.
      </p>
      {rowError && <p className="alert alert--error">{rowError}</p>}

      <div className="table-wrap">
        <table className="users">
          <thead>
            <tr>
              <th>Jméno</th>
              <th>Uživatel</th>
              <th>Role</th>
              <th>Stav</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.displayName}</strong>
                  {u.id === meId && <span className="chip"> vy</span>}
                </td>
                <td>{u.username}</td>
                <td>
                  <select
                    value={u.role}
                    aria-label={`Role uživatele ${u.username}`}
                    onChange={(e) => row(() => setUserRoleAction(u.id, e.target.value as "admin" | "staff"))}
                  >
                    <option value="admin">Správce</option>
                    <option value="staff">Obsluha</option>
                  </select>
                </td>
                <td>
                  <span className={`state ${u.active ? "state--active" : "state--disabled"}`}>{u.active ? "Aktivní" : "Deaktivován"}</span>
                  {u.mustChangePassword && <span className="chip"> dočasné heslo</span>}
                </td>
                <td>
                  <div className="item__actions">
                    <button className="btn btn--ghost" onClick={() => { setError(null); setResetPw(tempPassword()); setResetFor(u); }}>
                      Nové heslo
                    </button>
                    <button className="btn btn--ghost btn--danger-text" onClick={() => row(() => setUserActiveAction(u.id, !u.active))} disabled={u.id === meId}>
                      {u.active ? "Deaktivovat" : "Aktivovat"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="Nový uživatel"
        size="sm"
        busy={busy}
        footer={
          <>
            <button className="btn btn--ghost btn--lg" onClick={() => setCreating(false)} disabled={busy}>
              Zrušit
            </button>
            <button className="btn btn--primary btn--lg" onClick={create} disabled={busy}>
              {busy ? "Vytvářím…" : "Vytvořit"}
            </button>
          </>
        }
      >
        <div className="stack">
          <label className="field">
            <span>Uživatelské jméno (malá písmena, bez mezer)</span>
            <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} autoCapitalize="none" autoComplete="off" />
          </label>
          <label className="field">
            <span>Jméno</span>
            <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} autoComplete="off" />
          </label>
          <label className="field">
            <span>Role</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "admin" | "staff" })}>
              <option value="staff">Obsluha</option>
              <option value="admin">Správce</option>
            </select>
          </label>
          <label className="field">
            <span>Dočasné heslo</span>
            <input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="off" />
          </label>
          {error && <p className="alert alert--error" role="alert">{error}</p>}
        </div>
      </Modal>

      <Modal
        open={Boolean(resetFor)}
        onClose={() => setResetFor(null)}
        title={`Nové heslo – ${resetFor?.username ?? ""}`}
        size="sm"
        busy={busy}
        footer={
          <>
            <button className="btn btn--ghost btn--lg" onClick={() => setResetFor(null)} disabled={busy}>
              Zrušit
            </button>
            <button className="btn btn--primary btn--lg" onClick={doReset} disabled={busy}>
              Nastavit heslo
            </button>
          </>
        }
      >
        <div className="stack">
          <p className="muted">Uživatel bude na všech zařízeních odhlášen a při dalším přihlášení si zvolí vlastní heslo.</p>
          <label className="field">
            <span>Dočasné heslo</span>
            <input value={resetPw} onChange={(e) => setResetPw(e.target.value)} autoComplete="off" />
          </label>
          {error && <p className="alert alert--error" role="alert">{error}</p>}
        </div>
      </Modal>

      <Modal open={Boolean(shown)} onClose={() => setShown(null)} title={shown?.title ?? ""} size="sm" footer={<button className="btn btn--primary btn--lg" onClick={() => setShown(null)}>Hotovo</button>}>
        <div className="stack">
          <p>Předejte uživateli toto dočasné heslo. Už se znovu nezobrazí.</p>
          <p className="alert alert--warn" style={{ fontFamily: "monospace", fontSize: 20, userSelect: "all" }}>
            {shown?.password}
          </p>
        </div>
      </Modal>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAnnouncementAction, saveAnnouncementAction, toggleAnnouncementAction } from "@/app/actions/admin";
import type { AnnouncementDTO, AnnouncementState } from "@/lib/data/announcements";
import { hhmm } from "@/lib/time";
import { ConfirmDialog, DatePicker, Modal, TimeSelect, formatDateCz } from "./ui";

const STATE_LABEL: Record<AnnouncementState, string> = {
  active: "Právě platí",
  scheduled: "Naplánováno",
  expired: "Vypršelo",
  disabled: "Vypnuto",
};

type Draft = {
  id?: string; title: string; body: string; displayType: "banner" | "modal"; blocksReservations: boolean; active: boolean;
  fromDate: string; fromMin: number; toDate: string; toMin: number;
};

const blank = (today: string): Draft => ({
  title: "", body: "", displayType: "banner", blocksReservations: false, active: true,
  fromDate: today, fromMin: 0, toDate: today, toMin: 1440,
});

export default function AnnouncementsManager({ items, today }: { items: AnnouncementDTO[]; today: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [del, setDel] = useState<AnnouncementDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    const res = await saveAnnouncementAction(draft);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDraft(null);
    router.refresh();
  }
  async function toggle(a: AnnouncementDTO) {
    const res = await toggleAnnouncementAction(a.id, !a.active);
    if (res.ok) router.refresh();
  }
  async function remove() {
    if (!del) return;
    setBusy(true);
    const res = await deleteAnnouncementAction(del.id);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDel(null);
    router.refresh();
  }

  return (
    <div className="stack stack--lg">
      <div className="page__head">
        <h1 className="adm-title">
          Oznámení a uzavírky
        </h1>
        <button className="btn btn--primary btn--lg" onClick={() => { setError(null); setDraft(blank(today)); }}>
          + Nové oznámení
        </button>
      </div>
      <p className="muted">
        Oznámení se na webu zobrazí jako lišta nebo vyskakovací okno. Je-li zapnutá uzavírka, host si ve formuláři v daném čase nevybere a vidí důvod. Po konci platnosti se oznámení vypne samo.
      </p>

      {items.length === 0 && <p className="empty">Zatím žádná oznámení.</p>}
      <div className="stack">
        {items.map((a) => (
          <article key={a.id} className={`item ${a.state === "expired" || a.state === "disabled" ? "item--off" : ""}`}>
            <div className="item__head">
              <h3 className="item__title">{a.title}</h3>
              <span className={`state state--${a.state}`}>{STATE_LABEL[a.state]}</span>
              <span className="chip">{a.displayType === "banner" ? "Lišta" : "Vyskakovací okno"}</span>
              {a.blocksReservations && <span className="chip">Uzavírka rezervací</span>}
            </div>
            {a.body && <p>{a.body}</p>}
            <p className="muted">
              {formatDateCz(a.fromDate)} {hhmm(a.fromMin)} → {formatDateCz(a.toDate)} {hhmm(a.toMin)}
            </p>
            <div className="item__actions">
              <button className="btn btn--outline" onClick={() => { setError(null); setDraft({ ...a }); }}>
                Upravit
              </button>
              {a.state !== "expired" && (
                <button className="btn btn--ghost" onClick={() => toggle(a)}>
                  {a.active ? "Vypnout" : "Zapnout"}
                </button>
              )}
              <button className="btn btn--ghost btn--danger-text" onClick={() => { setError(null); setDel(a); }}>
                Smazat
              </button>
            </div>
          </article>
        ))}
      </div>

      <Modal
        open={Boolean(draft)}
        onClose={() => setDraft(null)}
        title={draft?.id ? "Upravit oznámení" : "Nové oznámení"}
        busy={busy}
        footer={
          <>
            <button className="btn btn--ghost btn--lg" onClick={() => setDraft(null)} disabled={busy}>
              Zrušit
            </button>
            <button className="btn btn--primary btn--lg" onClick={save} disabled={busy}>
              {busy ? "Ukládám…" : "Uložit"}
            </button>
          </>
        }
      >
        {draft && (
          <div className="form-grid">
            <label className="field span-2">
              <span>Titulek</span>
              <input value={draft.title} onChange={(e) => set("title", e.target.value)} maxLength={160} autoFocus />
            </label>
            <label className="field span-2">
              <span>Popis</span>
              <textarea rows={3} value={draft.body} onChange={(e) => set("body", e.target.value)} maxLength={2000} />
            </label>
            <div className="field">
              <span>Platí od</span>
              <DatePicker value={draft.fromDate} onChange={(d) => set("fromDate", d)} />
            </div>
            <div className="field">
              <span>Čas od</span>
              <TimeSelect value={draft.fromMin} onChange={(m) => set("fromMin", m ?? 0)} from={0} to={1440} label="Platí od hodiny" />
            </div>
            <div className="field">
              <span>Platí do</span>
              <DatePicker value={draft.toDate} onChange={(d) => set("toDate", d)} min={draft.fromDate} />
            </div>
            <div className="field">
              <span>Čas do</span>
              <TimeSelect value={draft.toMin} onChange={(m) => set("toMin", m ?? 1440)} from={0} to={1440} label="Platí do hodiny" />
            </div>
            <label className="field">
              <span>Zobrazení na webu</span>
              <select value={draft.displayType} onChange={(e) => set("displayType", e.target.value as "banner" | "modal")}>
                <option value="banner">Lišta nahoře</option>
                <option value="modal">Vyskakovací okno</option>
              </select>
            </label>
            <div className="field">
              <span>Uzavírka</span>
              <label className="checkbox">
                <input type="checkbox" checked={draft.blocksReservations} onChange={(e) => set("blocksReservations", e.target.checked)} />
                <span>Zablokovat online rezervace v tomto čase</span>
              </label>
            </div>
            <label className="checkbox span-2">
              <input type="checkbox" checked={draft.active} onChange={(e) => set("active", e.target.checked)} />
              <span>Zapnuto</span>
            </label>
            {error && (
              <p className="alert alert--error span-2" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(del)}
        title="Smazat oznámení?"
        text={`„${del?.title ?? ""}“ zmizí z administrace i z webu.`}
        confirmLabel="Smazat"
        danger
        busy={busy}
        error={del ? error : null}
        onClose={() => setDel(null)}
        onConfirm={remove}
      />
    </div>
  );
}

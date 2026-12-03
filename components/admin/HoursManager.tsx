"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteExceptionAction, saveExceptionAction, saveHoursAction } from "@/app/actions/admin";
import type { HoursException, WeeklyDay } from "@/lib/data/hours";
import { WEEKDAYS_LONG } from "@/lib/time";
import { hhmm } from "@/lib/time";
import { ConfirmDialog, DatePicker, TimeSelect, formatDateCz } from "./ui";

export default function HoursManager({ weekly, exceptions, today }: { weekly: WeeklyDay[]; exceptions: HoursException[]; today: string }) {
  const router = useRouter();
  const [days, setDays] = useState<WeeklyDay[]>(weekly);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [ex, setEx] = useState({ date: today, closed: true, openMin: 540 as number | null, closeMin: 960 as number | null, note: "" });
  const [exMsg, setExMsg] = useState<string | null>(null);
  const [delEx, setDelEx] = useState<HoursException | null>(null);

  const patch = (weekday: number, p: Partial<WeeklyDay>) => setDays((cur) => cur.map((d) => (d.weekday === weekday ? { ...d, ...p } : d)));
  const dirty = JSON.stringify(days) !== JSON.stringify(weekly);

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await saveHoursAction(days);
    setBusy(false);
    if (!res.ok) return setMsg({ kind: "error", text: res.error });
    setMsg({ kind: "ok", text: "Uloženo. Změna se hned projevila na webu (patička, kontakty, rezervační formulář)." });
    router.refresh();
  }

  async function addException() {
    setExMsg(null);
    const res = await saveExceptionAction({ date: ex.date, closed: ex.closed, openMin: ex.closed ? null : ex.openMin, closeMin: ex.closed ? null : ex.closeMin, note: ex.note.trim() || null });
    if (!res.ok) return setExMsg(res.error);
    setEx((cur) => ({ ...cur, note: "" }));
    router.refresh();
  }

  return (
    <div className="stack stack--lg">
      <h1 className="adm-title">
        Otevírací doba
      </h1>
      <p className="muted">
        Čas je omezený na 24:00. U každého dne si můžete zvlášť nastavit, ve kterých časech se dá rezervovat přes web.
      </p>

      <div className="hours">
        {days.map((d) => (
          <div key={d.weekday} className="hours__row">
            <span className="hours__day">{WEEKDAYS_LONG[d.weekday - 1]}</span>
            <label className="checkbox">
              <input type="checkbox" checked={d.closed} onChange={(e) => patch(d.weekday, { closed: e.target.checked })} />
              <span>Zavřeno</span>
            </label>
            {d.closed ? (
              <label className="field">
                <span className="sr-only">Poznámka</span>
                <input placeholder="Poznámka (nepovinná)" value={d.note ?? ""} onChange={(e) => patch(d.weekday, { note: e.target.value })} maxLength={120} />
              </label>
            ) : (
              <div className="stack">
                <div className="hours__times">
                  <TimeSelect value={d.openMin} onChange={(m) => patch(d.weekday, { openMin: m })} from={0} step={30} label={`${WEEKDAYS_LONG[d.weekday - 1]} otevírá`} />
                  <span>–</span>
                  <TimeSelect value={d.closeMin} onChange={(m) => patch(d.weekday, { closeMin: m })} from={0} step={30} label={`${WEEKDAYS_LONG[d.weekday - 1]} zavírá`} />
                  {d.open2Min === null ? (
                    <button className="btn btn--ghost" onClick={() => patch(d.weekday, { open2Min: Math.min(1380, (d.closeMin ?? 720) + 60), close2Min: Math.min(1440, (d.closeMin ?? 720) + 180) })}>
                      + Druhý blok (pauza)
                    </button>
                  ) : (
                    <>
                      <span className="muted">a</span>
                      <TimeSelect value={d.open2Min} onChange={(m) => patch(d.weekday, { open2Min: m })} from={0} step={30} label="Druhý blok od" />
                      <span>–</span>
                      <TimeSelect value={d.close2Min} onChange={(m) => patch(d.weekday, { close2Min: m })} from={0} step={30} label="Druhý blok do" />
                      <button className="btn btn--ghost btn--danger-text" onClick={() => patch(d.weekday, { open2Min: null, close2Min: null })}>
                        Odebrat
                      </button>
                    </>
                  )}
                </div>
                <div className="hours__times">
                  <span className="muted">Online rezervace:</span>
                  <TimeSelect value={d.webFromMin} onChange={(m) => patch(d.weekday, { webFromMin: m })} from={0} step={30} label="První čas online rezervace" allowEmpty />
                  <span>–</span>
                  <TimeSelect value={d.webToMin} onChange={(m) => patch(d.weekday, { webToMin: m })} from={0} to={1410} step={30} label="Poslední čas online rezervace" allowEmpty />
                </div>
                <label className="field">
                  <span className="sr-only">Poznámka</span>
                  <input placeholder="Poznámka k tomuto dni (např. kuchyň do 15:00)" value={d.note ?? ""} onChange={(e) => patch(d.weekday, { note: e.target.value })} maxLength={120} />
                </label>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className={`savebar ${dirty ? "savebar--dirty" : ""}`}>
        <div>
          {dirty ? <strong>Neuložené změny</strong> : <span className="muted">Beze změn</span>}
          {msg && <p className={msg.kind === "error" ? "text-warn" : "muted"} role={msg.kind === "error" ? "alert" : "status"}>{msg.text}</p>}
        </div>
        <div className="row">
          {dirty && (
            <button className="btn btn--ghost btn--lg" onClick={() => { setDays(weekly); setMsg(null); }} disabled={busy}>
              Zahodit změny
            </button>
          )}
          <button className="btn btn--primary btn--lg" onClick={save} disabled={busy || !dirty}>
            {busy ? "Ukládám…" : "Uložit otevírací dobu"}
          </button>
        </div>
      </div>

      <section className="stack">
        <h2 className="adm-h2">Výjimky (svátky, jednorázové změny)</h2>
        <div className="item">
          <div className="form-grid">
            <div className="field">
              <span>Datum</span>
              <DatePicker value={ex.date} onChange={(d) => setEx((c) => ({ ...c, date: d }))} min={today} />
            </div>
            <label className="field">
              <span>Ten den</span>
              <select value={ex.closed ? "closed" : "open"} onChange={(e) => setEx((c) => ({ ...c, closed: e.target.value === "closed" }))}>
                <option value="closed">Zavřeno</option>
                <option value="open">Otevřeno v jiný čas</option>
              </select>
            </label>
            {!ex.closed && (
              <div className="field span-2">
                <span>Otevřeno</span>
                <div className="hours__times">
                  <TimeSelect value={ex.openMin} onChange={(m) => setEx((c) => ({ ...c, openMin: m }))} from={0} step={30} label="Výjimka otevírá" />
                  <span>–</span>
                  <TimeSelect value={ex.closeMin} onChange={(m) => setEx((c) => ({ ...c, closeMin: m }))} from={0} step={30} label="Výjimka zavírá" />
                </div>
              </div>
            )}
            <label className="field span-2">
              <span>Poznámka (např. Státní svátek)</span>
              <input value={ex.note} onChange={(e) => setEx((c) => ({ ...c, note: e.target.value }))} maxLength={120} />
            </label>
          </div>
          {exMsg && <p className="alert alert--error">{exMsg}</p>}
          <div className="item__actions">
            <button className="btn btn--outline btn--lg" onClick={addException}>
              Uložit výjimku
            </button>
          </div>
        </div>

        {exceptions.length === 0 && <p className="muted">Žádné výjimky.</p>}
        {exceptions.map((e) => (
          <div key={e.id} className="item">
            <div className="item__head">
              <strong>{formatDateCz(e.date)}</strong>
              <span className={`state ${e.closed ? "state--disabled" : "state--active"}`}>
                {e.closed ? "Zavřeno" : `${hhmm(e.openMin ?? 0)}–${hhmm(e.closeMin ?? 0)}`}
              </span>
              {e.note && <span className="muted">{e.note}</span>}
              <span className="tabs__spacer" />
              <button className="btn btn--ghost btn--danger-text" onClick={() => setDelEx(e)}>
                Smazat
              </button>
            </div>
          </div>
        ))}
      </section>

      <ConfirmDialog
        open={Boolean(delEx)}
        title="Smazat výjimku?"
        text={delEx ? `Pro ${formatDateCz(delEx.date)} se vrátí běžná otevírací doba.` : ""}
        confirmLabel="Smazat"
        danger
        onClose={() => setDelEx(null)}
        onConfirm={async () => {
          if (!delEx) return;
          await deleteExceptionAction(delEx.id);
          setDelEx(null);
          router.refresh();
        }}
      />
    </div>
  );
}

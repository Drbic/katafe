"use client";

import { addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { cs } from "date-fns/locale";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { closeDaysAction, removeClosuresAction, saveAnnouncementAction, saveHoursAction, setHolidayAction } from "@/app/actions/admin";
import type { HoursException, HoursGroup, WeeklyDay } from "@/lib/data/hours";
import { czechHolidays } from "@/lib/holidays";
import { WEEKDAYS_SHORT, weekdayOf } from "@/lib/time";
import { Modal, TimeSelect, dateToIso, isoToDate } from "./ui";

type Props = { weekly: WeeklyDay[]; exceptions: HoursException[]; today: string };

const REASONS = ["Dovolená", "Rekonstrukce", "Soukromá akce", "Sanitární den", "Inventura", "Technická odstávka"];
const CUSTOM = "__custom";

// ---------- pomůcky ----------
/** Skupina dnů (Po–Pá, So–Ne) podle prvního otevřeného dne; "mixed" = dny ve skupině se liší. */
function groupOf(days: WeeklyDay[], weekdays: number[], def: { openMin: number; closeMin: number }): { group: HoursGroup; mixed: boolean } {
  const list = weekdays.map((w) => days.find((d) => d.weekday === w)).filter((d): d is WeeklyDay => Boolean(d));
  const openOnes = list.filter((d) => !d.closed && d.openMin !== null && d.closeMin !== null);
  const first = openOnes[0];
  const group: HoursGroup = first
    ? { open: true, openMin: first.openMin as number, closeMin: first.closeMin as number }
    : { open: false, openMin: def.openMin, closeMin: def.closeMin };
  const mixed =
    list.some((d) => d.closed) && openOnes.length > 0
      ? true
      : openOnes.some((d) => d.openMin !== group.openMin || d.closeMin !== group.closeMin || d.open2Min !== null);
  return { group, mixed };
}

const fmtDay = (iso: string, withYear = false) => {
  const d = isoToDate(iso);
  return `${d.getDate()}. ${d.getMonth() + 1}.${withYear ? ` ${d.getFullYear()}` : ""}`;
};

/** Souvislé dny se stejným důvodem se v seznamu spojí do jednoho řádku. */
type Closure = { ids: string[]; from: string; to: string; reason: string };
function groupClosures(items: HoursException[]): Closure[] {
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const out: Closure[] = [];
  for (const e of sorted) {
    const last = out[out.length - 1];
    const reason = e.note ?? "";
    const next = last ? dateToIso(addDays(isoToDate(last.to), 1)) : "";
    if (last && last.reason === reason && next === e.date) {
      last.to = e.date;
      last.ids.push(e.id);
    } else out.push({ ids: [e.id], from: e.date, to: e.date, reason });
  }
  return out;
}

/** "11. 12." nebo "11.–14. 12." (více dnů za sebou, oddělené čárkou). */
function rangesText(dates: string[], todayYear: number): string {
  const sorted = [...new Set(dates)].sort();
  const ranges: { from: string; to: string }[] = [];
  for (const d of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && dateToIso(addDays(isoToDate(last.to), 1)) === d) last.to = d;
    else ranges.push({ from: d, to: d });
  }
  const year = (iso: string) => isoToDate(iso).getFullYear() !== todayYear;
  return ranges
    .map((r) => {
      if (r.from === r.to) return fmtDay(r.from, year(r.from));
      const a = isoToDate(r.from);
      const b = isoToDate(r.to);
      // stejný měsíc: "15.–16. 6." místo "15. 6. až 16. 6."
      if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
        return `${a.getDate()}.–${b.getDate()}. ${b.getMonth() + 1}.${year(r.to) ? ` ${b.getFullYear()}` : ""}`;
      }
      return `${fmtDay(r.from, year(r.from))} až ${fmtDay(r.to, year(r.to))}`;
    })
    .join(", ");
}

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className="sw" onClick={() => onChange(!on)} />;
}

// ---------- hlavní komponenta ----------
export default function HoursManager({ weekly, exceptions, today }: Props) {
  const router = useRouter();
  const todayYear = isoToDate(today).getFullYear();

  // --- otevírací doba (Po–Pá, So–Ne) ---
  const saved = useMemo(() => {
    const wd = groupOf(weekly, [1, 2, 3, 4, 5], { openMin: 9 * 60, closeMin: 20 * 60 });
    const we = groupOf(weekly, [6, 7], { openMin: 8 * 60, closeMin: 22 * 60 });
    return { weekdays: wd.group, weekend: we.group, mixed: wd.mixed || we.mixed };
  }, [weekly]);
  const [hours, setHours] = useState<{ weekdays: HoursGroup; weekend: HoursGroup }>({ weekdays: saved.weekdays, weekend: saved.weekend });
  const hoursDirty = JSON.stringify(hours) !== JSON.stringify({ weekdays: saved.weekdays, weekend: saved.weekend }) || saved.mixed;
  const [savingHours, setSavingHours] = useState(false);
  const [hoursMsg, setHoursMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function saveHours() {
    setSavingHours(true);
    setHoursMsg(null);
    const res = await saveHoursAction(hours);
    setSavingHours(false);
    if (!res.ok) return setHoursMsg({ kind: "error", text: res.error });
    setHoursMsg({ kind: "ok", text: "Otevírací doba je uložená." });
    router.refresh();
  }
  const patchGroup = (key: "weekdays" | "weekend", patch: Partial<HoursGroup>) => {
    setHoursMsg(null);
    setHours((cur) => {
      const next = { ...cur[key], ...patch };
      if (next.closeMin <= next.openMin) next.closeMin = Math.min(1440, next.openMin + 60);
      return { ...cur, [key]: next };
    });
  };

  // --- mimořádná uzavření ---
  const manualClosures = useMemo(() => exceptions.filter((e) => e.kind === "manual" && e.closed && e.date >= today), [exceptions, today]);
  const closedByDate = useMemo(() => new Map(manualClosures.map((e) => [e.date, e])), [manualClosures]);
  const closureList = useMemo(() => groupClosures(manualClosures), [manualClosures]);

  const [month, setMonth] = useState(() => startOfMonth(isoToDate(today)));
  const [selected, setSelected] = useState<string[]>([]);
  const [reasonKey, setReasonKey] = useState(REASONS[0]);
  const [custom, setCustom] = useState("");
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState<null | { dates: string[]; reason: string; existing: number }>(null);
  const [announcing, setAnnouncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const reason = reasonKey === CUSTOM ? custom.trim() : reasonKey;
  const toggleDay = (iso: string) => {
    setCloseError(null);
    setSelected((cur) => (cur.includes(iso) ? cur.filter((d) => d !== iso) : [...cur, iso]));
  };

  async function addClosures() {
    if (selected.length === 0) return setCloseError("Klepněte v kalendáři na den, který bude zavřený.");
    if (!reason) return setCloseError("Napište důvod uzavření.");
    setClosing(true);
    setCloseError(null);
    const res = await closeDaysAction(selected, reason);
    setClosing(false);
    if (!res.ok) return setCloseError(res.error);
    setAnnounce({ dates: selected, reason, existing: res.existing });
    setSelected([]);
    router.refresh();
  }

  const announceText = (a: { dates: string[]; reason: string }) => {
    const when = rangesText(a.dates, todayYear);
    return {
      title: `Zavřeno ${when}`,
      body: `Restaurace je ${when} zavřená (${a.reason.toLowerCase()}). Děkujeme za pochopení.`,
    };
  };

  async function createAnnouncement() {
    if (!announce) return;
    setAnnouncing(true);
    const sorted = [...announce.dates].sort();
    const text = announceText(announce);
    const res = await saveAnnouncementAction({
      title: text.title,
      body: text.body,
      blocksReservations: false, // rezervace už blokuje samotné uzavření
      active: true,
      manual: false,
      fromDate: today,
      toDate: sorted[sorted.length - 1],
    });
    setAnnouncing(false);
    setAnnounce(null);
    setToast(res.ok ? "Oznámení je vytvořené. Najdete ho v sekci Oznámení a uzavírky." : res.error);
    router.refresh();
  }

  async function removeClosure(c: Closure) {
    const res = await removeClosuresAction(c.ids);
    if (res.ok) router.refresh();
    else setToast(res.error);
  }

  // --- státní svátky ---
  const [year, setYear] = useState(() => (isoToDate(today).getMonth() >= 10 ? todayYear + 1 : todayYear));
  const holidays = useMemo(() => czechHolidays(year), [year]);
  const holidayClosedProps = useMemo(() => new Set(exceptions.filter((e) => e.kind === "holiday" && e.closed).map((e) => e.date)), [exceptions]);
  const [holidayOverride, setHolidayOverride] = useState<Record<string, boolean>>({});
  const isHolidayClosed = (date: string) => holidayOverride[date] ?? holidayClosedProps.has(date);

  async function toggleHoliday(date: string, name: string, closed: boolean) {
    setHolidayOverride((cur) => ({ ...cur, [date]: closed }));
    const res = await setHolidayAction(date, name, closed);
    if (!res.ok) {
      setHolidayOverride((cur) => ({ ...cur, [date]: !closed }));
      setToast(res.error);
    } else router.refresh();
  }

  // --- kalendář ---
  const gridStart = startOfWeek(month, { weekStartsOn: 1 });
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));

  return (
    <div className="oh">
      <h1 className="adm-title">Otevírací doba</h1>

      {/* ---------- otevírací doba ---------- */}
      <section className="oh-card" aria-labelledby="oh-hours">
        <h2 id="oh-hours" className="adm-h2">
          Otevírací doba
        </h2>
        <p className="muted">Hosté ji vidí na webu a v tuto dobu si mohou rezervovat stůl.</p>
        <div className="oh-rows">
          {(
            [
              ["weekdays", "Po–Pá"],
              ["weekend", "So–Ne"],
            ] as const
          ).map(([key, label]) => {
            const g = hours[key];
            return (
              <div key={key} className="oh-row">
                <strong className="oh-row__day">{label}</strong>
                <span className="oh-row__switch">
                  <Switch on={g.open} onChange={(v) => patchGroup(key, { open: v })} label={`${label}: otevřeno`} />
                  <span>{g.open ? "Otevřeno" : "Zavřeno"}</span>
                </span>
                <span className="oh-row__times" aria-hidden={!g.open}>
                  {g.open ? (
                    <>
                      <TimeSelect value={g.openMin} onChange={(m) => patchGroup(key, { openMin: m ?? g.openMin })} from={240} to={1410} step={30} label={`${label}: otevíráme`} />
                      <span aria-hidden>–</span>
                      <TimeSelect value={g.closeMin} onChange={(m) => patchGroup(key, { closeMin: m ?? g.closeMin })} from={g.openMin + 30} to={1440} step={30} label={`${label}: zavíráme`} />
                    </>
                  ) : (
                    <span className="muted">Ten den máme zavřeno.</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
        {saved.mixed && <p className="muted">Dny v týdnu mají zatím různé časy. Po uložení budou mít všechny stejné.</p>}
        {hoursMsg && (
          <p className={`alert ${hoursMsg.kind === "ok" ? "alert--ok" : "alert--error"}`} role={hoursMsg.kind === "ok" ? "status" : "alert"}>
            {hoursMsg.text}
          </p>
        )}
        <div className="oh-save">
          <span className="muted">{hoursDirty ? "Máte neuložené změny." : "Beze změn."}</span>
          <button className="btn btn--primary btn--lg" onClick={saveHours} disabled={!hoursDirty || savingHours}>
            {savingHours ? "Ukládám…" : "Uložit otevírací dobu"}
          </button>
        </div>
      </section>

      {/* ---------- mimořádné uzavření ---------- */}
      <section className="oh-card" aria-labelledby="oh-close">
        <h2 id="oh-close" className="adm-h2">
          Mimořádné uzavření
        </h2>
        <p className="muted">Vyberte den (nebo víc dnů) a důvod. Online rezervace na ně se zablokují a hosté uvidí, že je zavřeno.</p>

        <div className="oh-closures">
          <div className="oh-closures__form">
            <div className="cal">
              <div className="cal__nav">
                <button type="button" className="btn btn--ghost btn--icon" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Předchozí měsíc">
                  ‹
                </button>
                <strong>{format(month, "LLLL yyyy", { locale: cs })}</strong>
                <button type="button" className="btn btn--ghost btn--icon" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Další měsíc">
                  ›
                </button>
              </div>
              <div className="cal__grid cal__grid--head" aria-hidden>
                {WEEKDAYS_SHORT.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="cal__grid">
                {days.map((d) => {
                  const iso = dateToIso(d);
                  const past = iso < today;
                  const closed = closedByDate.get(iso);
                  const on = selected.includes(iso);
                  return (
                    <button
                      type="button"
                      key={iso}
                      disabled={past || Boolean(closed)}
                      title={closed ? `Už zavřeno: ${closed.note ?? ""}` : undefined}
                      aria-pressed={on}
                      className={`cal__day ${isSameMonth(d, month) ? "" : "is-out"} ${on ? "is-selected" : ""} ${closed ? "is-closed" : ""} ${iso === today ? "is-today" : ""}`}
                      onClick={() => toggleDay(iso)}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="field">
              <span>Důvod uzavření</span>
              <select value={reasonKey} onChange={(e) => setReasonKey(e.target.value)}>
                {REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value={CUSTOM}>Vlastní…</option>
              </select>
            </label>
            {reasonKey === CUSTOM && (
              <label className="field">
                <span>Napište důvod</span>
                <input value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={120} placeholder="Např. Svatba, zavřeno od 14:00" />
              </label>
            )}
            {closeError && (
              <p className="alert alert--error" role="alert">
                {closeError}
              </p>
            )}
            <button className="btn btn--primary btn--lg" onClick={addClosures} disabled={closing}>
              {closing ? "Ukládám…" : selected.length > 1 ? `Přidat uzavřené dny (${selected.length})` : "Přidat uzavřený den"}
            </button>
          </div>

          <div className="oh-closures__list">
            <h3 className="oh-sub">Uzavřené dny</h3>
            {closureList.length === 0 ? (
              <p className="muted">Zatím žádné. Budoucí uzavření se objeví tady.</p>
            ) : (
              <ul className="oh-list">
                {closureList.map((c) => (
                  <li key={c.ids[0]} className="oh-list__item">
                    <div>
                      <strong>{c.from === c.to ? fmtDay(c.from, true) : `${fmtDay(c.from, true)} – ${fmtDay(c.to, true)}`}</strong>
                      <span className="muted">{c.reason}</span>
                    </div>
                    <button className="btn btn--ghost btn--icon" onClick={() => removeClosure(c)} aria-label="Zrušit uzavření" title="Zrušit uzavření">
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* ---------- státní svátky ---------- */}
      <section className="oh-card" aria-labelledby="oh-holidays">
        <div className="oh-card__head">
          <div>
            <h2 id="oh-holidays" className="adm-h2">
              Státní svátky
            </h2>
            <p className="muted">Nastavte, jestli máte ve svátek otevřeno. Zavřeno = ten den se nedá online rezervovat. Pohyblivé svátky se počítají samy.</p>
          </div>
          <div className="oh-years" role="group" aria-label="Rok">
            {[todayYear, todayYear + 1].map((y) => (
              <button key={y} type="button" aria-pressed={year === y} onClick={() => setYear(y)}>
                {y}
              </button>
            ))}
          </div>
        </div>
        <ul className="oh-list">
          {holidays.map((h) => {
            const past = h.date < today;
            const manual = closedByDate.get(h.date);
            const closed = Boolean(manual) || isHolidayClosed(h.date);
            return (
              <li key={h.date} className={`oh-list__item ${past ? "is-past" : ""}`}>
                <div className="oh-holiday__name">
                  <strong>{h.name}</strong>
                  {h.movable && <span className="muted"> (pohyblivý)</span>}
                </div>
                <span className="oh-holiday__date muted">
                  {WEEKDAYS_SHORT[weekdayOf(h.date) - 1].toLowerCase()} {fmtDay(h.date)}
                </span>
                <span className="oh-row__switch">
                  <Switch
                    on={!closed}
                    disabled={past || Boolean(manual)}
                    onChange={(open) => toggleHoliday(h.date, h.name, !open)}
                    label={`${h.name}: otevřeno`}
                  />
                  <span>{manual ? "Zavřeno (uzavření)" : closed ? "Zavřeno" : "Otevřeno"}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {toast && (
        <div className="oh-toast" role="status">
          <span>{toast}</span>
          <button className="btn btn--ghost btn--icon" onClick={() => setToast(null)} aria-label="Zavřít">
            ✕
          </button>
        </div>
      )}

      {/* nabídka oznámení po přidání uzavření */}
      <Modal
        open={announce !== null}
        onClose={() => setAnnounce(null)}
        title="Zavřeno, uloženo"
        size="md"
        busy={announcing}
        footer={
          <>
            <button className="btn btn--outline btn--lg" onClick={() => setAnnounce(null)} disabled={announcing}>
              Ne, jen uzavřít
            </button>
            <button className="btn btn--primary btn--lg" onClick={createAnnouncement} disabled={announcing}>
              {announcing ? "Vytvářím…" : "Ano, vytvořit oznámení"}
            </button>
          </>
        }
      >
        {announce && (
          <div className="stack">
            <p>Dát o tom vědět i hostům? Na webu jim vyskočí toto oznámení:</p>
            <div className="oh-preview">
              <strong>{announceText(announce).title}</strong>
              <p>{announceText(announce).body}</p>
            </div>
            {announce.existing > 0 && (
              <p className="alert alert--warn" role="status">
                Pozor: na {announce.dates.length === 1 ? "tento den" : "tyto dny"} už je {announce.existing} {announce.existing === 1 ? "rezervace" : "rezervací"}. Zůstávají a vyřešíte je v Provozu.
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

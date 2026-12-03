"use client";

import { useEffect, useState } from "react";
import { submitWebReservation } from "@/app/actions/web-booking";
import type { PublicConfig } from "@/lib/data/hours";
import { reservationConfig, tables } from "@/lib/content";
import { hhmm, parseIso, pragueNow, weekdayOf } from "@/lib/time";
import Photo from "./Photo";

type Day = { iso: string; top: string; day: string; month: string; closed: boolean };

const WEEKDAYS = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
const MONTHS = ["led", "úno", "bře", "dub", "kvě", "čvn", "čvc", "srp", "zář", "říj", "lis", "pro"];

// Brunch končí před polednem; odpolední časy jsou druhá skupina.
const BRUNCH_UNTIL = 13 * 60;

function buildDays(config: PublicConfig): Day[] {
  const today = pragueNow().date;
  return config.days
    .filter((d) => d.date >= today)
    .map((d) => {
      const { m, d: dayNum } = parseIso(d.date);
      return {
        iso: d.date,
        top: d.date === today ? "Dnes" : WEEKDAYS[weekdayOf(d.date) - 1],
        day: String(dayNum),
        month: MONTHS[m - 1],
        closed: d.closed || d.slots.length === 0,
      };
    });
}

export default function ReservationSection({ config }: { config: PublicConfig }) {
  const [days, setDays] = useState<Day[]>([]);
  const [nowMin, setNowMin] = useState<number | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guests, setGuests] = useState(2);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [step, setStep] = useState<"date" | "time">("date");
  const [leaving, setLeaving] = useState(false);

  // Data závisí na aktuálním čase, proto až po mountu (bez hydratačního rozdílu).
  useEffect(() => {
    const sync = () => {
      const n = pragueNow();
      setToday(n.date);
      setNowMin(n.minutes);
    };
    const id = setTimeout(() => {
      setDays(buildDays(config));
      sync();
    }, 0);
    // Dostupnost časů se mění s během dne, proto se aktuální čas obnovuje každou minutu.
    const tick = setInterval(sync, 60_000);
    return () => {
      clearTimeout(id);
      clearInterval(tick);
    };
  }, [config]);

  const daySlots = config.days.find((d) => d.date === date)?.slots ?? [];

  // Dnešní časy bližší než leadMinutes (a minulé) jsou nedostupné; jiné dny jsou volné celé.
  // Uzavřené termíny (oznámení s uzavírkou) jsou nedostupné vždy a ukážeme jejich důvod.
  const blockedReason = (min: number): string | null => daySlots.find((s) => s.min === min)?.blocked ?? null;
  const isAvailable = (min: number) => {
    if (blockedReason(min)) return false;
    if (nowMin === null || date !== today) return true;
    return min >= nowMin + reservationConfig.leadMinutes;
  };

  const activeTable = tables.find((t) => guests <= t.max) ?? tables[tables.length - 1];
  const selectedDay = days.find((d) => d.iso === date);
  const timeMin = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null;
  const ready = Boolean(date && timeMin !== null && isAvailable(timeMin) && name.trim() && phone.trim() && email.trim());
  const reasons = [...new Set(daySlots.map((s) => s.blocked).filter((r): r is string => Boolean(r)))];

  function goTo(next: "date" | "time") {
    setLeaving(true);
    setTimeout(() => {
      setStep(next);
      setLeaving(false);
    }, 200);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || !date || !time) return;
    setStatus("sending");
    setError(null);
    const res = await submitWebReservation({
      guests,
      guestsPlus: guests === reservationConfig.maxGuests,
      date,
      time,
      name,
      phone,
      email,
      note,
      website,
    });
    if (!res.ok) {
      setStatus("idle");
      return setError(res.error);
    }
    setStatus("done");
  }

  function reset() {
    setStatus("idle");
    setDate(null);
    setTime(null);
    setNote("");
    setError(null);
    setStep("date");
  }

  const whenLabel =
    selectedDay && (selectedDay.top === "Dnes" || selectedDay.top === "Zítra")
      ? selectedDay.top.toLowerCase()
      : selectedDay
        ? `${selectedDay.top} ${selectedDay.day}. ${selectedDay.month}`
        : "";

  return (
    <section id="kontakt" className="section section--contact">
      <h2 className="display display--offer">Dáme <em className="serif">kafe?</em></h2>

      <div className="reserve">
        <div className="reserve__visual">
          {tables.map((t) => (
            <div key={t.max} className="reserve__photo" data-active={t === activeTable} aria-hidden={t !== activeTable}>
              <Photo photo={t.photo} />
            </div>
          ))}
          <div className="reserve__tab">
            <span>Rezervace</span>
          </div>
        </div>

        <div className="reserve__panel">
          {status === "done" ? (
            <div className="reserve__done" role="status">
              <p className="reserve__done-title">
                Máme to, <em className="serif">{name.trim().split(" ")[0]}.</em>
              </p>
              <p className="reserve__done-text">Stůl pro {guests} · {whenLabel} · {time}</p>
              <p className="reserve__done-text">Žádost čeká na potvrzení. Ozveme se vám na uvedený telefon.</p>
              <button type="button" className="textlink" onClick={reset}>Nová rezervace</button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate>
              <fieldset className="reserve__group">
                <legend>Počet hostů</legend>
                <div className="chips">
                  {Array.from({ length: reservationConfig.maxGuests }, (_, i) => i + 1).map((n) => (
                    <button key={n} type="button" className="chip chip--round" aria-pressed={guests === n} onClick={() => setGuests(n)}>
                      {n === reservationConfig.maxGuests ? `${n}+` : n}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="reserve__slot">
                {step === "date" ? (
                  <fieldset className="reserve__group reserve__step" data-leaving={leaving}>
                    <legend>Datum</legend>
                    <div className="days">
                      {days.map((d) => (
                        <button
                          key={d.iso}
                          type="button"
                          className="chip chip--day"
                          aria-pressed={date === d.iso}
                          disabled={d.closed}
                          title={d.closed ? "Zavřeno" : undefined}
                          onClick={() => {
                            if (date !== d.iso) setTime(null);
                            setDate(d.iso);
                            goTo("time");
                          }}
                        >
                          <span className="chip__top">{d.top}</span>
                          <span className="chip__day">{d.day}</span>
                          <span className="chip__top">{d.month}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : (
                  <fieldset className="reserve__group reserve__step" data-leaving={leaving}>
                    <legend>Čas</legend>
                    <button type="button" className="reserve__change" onClick={() => goTo("date")}>
                      {whenLabel} · změnit
                    </button>
                    <div className="times">
                      {daySlots.length === 0 && <p className="reserve__note">V tento den se online rezervovat nedá, zavolejte nám prosím.</p>}
                      {[
                        { label: "Brunch", items: daySlots.filter((s) => s.min < BRUNCH_UNTIL) },
                        { label: "Odpoledne", items: daySlots.filter((s) => s.min >= BRUNCH_UNTIL) },
                      ].map((g) => {
                        const items = g.items;
                        if (items.length === 0) return null;
                        return (
                          <div key={g.label} className="times__group">
                            <span className="times__label">{g.label}</span>
                            <div className="chips chips--grid">
                              {items.map((s) => {
                                const t = hhmm(s.min);
                                return (
                                  <button
                                    key={t}
                                    type="button"
                                    className="chip"
                                    aria-pressed={time === t}
                                    disabled={!isAvailable(s.min)}
                                    title={s.blocked ? "Zavřeno: " + s.blocked : undefined}
                                    onClick={() => setTime(t)}
                                  >
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {reasons.length > 0 && <p className="reserve__note">Nedostupné časy: {reasons.join(", ")}.</p>}
                    <p className="reserve__note">Rezervace na brunch je platná na 1 hodinu.</p>
                  </fieldset>
                )}
              </div>

              <fieldset className="reserve__group reserve__group--last">
                <legend>Kontaktní údaje</legend>
                <div className="reserve__fields">
                  <label className="field">
                    <span>Jméno a příjmení</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
                  </label>
                  <label className="field">
                    <span>Telefon</span>
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" required />
                  </label>
                  <label className="field">
                    <span>E-mail</span>
                    <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required />
                  </label>
                  <label className="field">
                    <span>Poznámka (nepovinné)</span>
                    <input value={note} onChange={(e) => setNote(e.target.value)} />
                  </label>
                </div>
              </fieldset>

              <label className="reserve__hp" aria-hidden="true">
                Web
                <input value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" name="website" />
              </label>
              {error && (
                <p className="reserve__note" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className="btn-cta btn-cta--wide" disabled={!ready || status === "sending"}>
                {status === "sending" ? "Odesílám…" : "Odeslat rezervaci"}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { searchAction } from "@/app/actions/reservations";
import type { ReservationDTO } from "@/lib/reservation-types";
import ReservationItem from "./ReservationItem";

export default function GuestSearch({ isAdmin, defaultDate }: { isAdmin: boolean; defaultDate: string }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; items: ReservationDTO[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const text = q.trim();

  useEffect(() => {
    if (text.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await searchAction(text);
      if (cancelled) return;
      if (res.ok) {
        setFound({ q: text, items: res.results });
        setError(null);
      } else setError(res.error);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, version]);

  const results = found && found.q === text ? found.items : null;
  const loading = text.length >= 2 && !results && !error;

  return (
    <section className="search search--narrow" aria-label="Hledání hosta">
      <label className="field">
        <span className="sr-only">Hledat hosta podle jména nebo telefonu</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Hledat hosta podle jména nebo telefonu…"
          autoComplete="off"
          onKeyDown={(e) => e.key === "Escape" && setQ("")}
        />
      </label>
      {text.length >= 2 && (
        <div className="search__results" onClickCapture={() => setTimeout(() => setVersion((v) => v + 1), 800)}>
          {loading && <p className="muted">Hledám…</p>}
          {error && <p className="alert alert--error">{error}</p>}
          {results && results.length === 0 && <p className="muted">Nikdo takový nenalezen.</p>}
          {results?.map((r) => (
            <ReservationItem key={r.id} r={r} isAdmin={isAdmin} showDate defaultDate={defaultDate} />
          ))}
        </div>
      )}
    </section>
  );
}

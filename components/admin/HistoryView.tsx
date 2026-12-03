"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { HistoryCard } from "@/lib/data/history";
import { EVENT_LABEL, SOURCE_LABEL, STATUS_LABEL, durationLabel, timeRange, type Status } from "@/lib/reservation-types";
import { DatePicker, StatusBadge, formatDateCz } from "./ui";

const stamp = new Intl.DateTimeFormat("cs-CZ", {
  timeZone: "Europe/Prague",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export default function HistoryView({ cards, q, day }: { cards: HistoryCard[]; q: string; day: string }) {
  const router = useRouter();
  const [text, setText] = useState(q);
  const first = useRef(true);

  useEffect(() => {
    const t = setTimeout(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      const p = new URLSearchParams();
      if (text.trim()) p.set("q", text.trim());
      if (day) p.set("den", day);
      router.replace(`/admin/historie${p.size ? `?${p}` : ""}`);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  function setDay(d: string) {
    const p = new URLSearchParams();
    if (text.trim()) p.set("q", text.trim());
    if (d) p.set("den", d);
    router.replace(`/admin/historie${p.size ? `?${p}` : ""}`);
  }

  return (
    <div className="stack stack--lg">
      <h1 className="adm-title">
        Historie
      </h1>
      <div className="filters">
        <label className="field filters__q">
          <span>Jméno nebo telefon hosta</span>
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Hledat…" autoComplete="off" />
        </label>
        <div className="field">
          <span>Den změny</span>
          <DatePicker value={day} onChange={setDay} allowClear placeholder="Všechny dny" />
        </div>
      </div>

      {cards.length === 0 && <p className="empty">Žádné záznamy neodpovídají hledání.</p>}

      {cards.map((c) => (
        <article key={c.reservationId} className="hcard">
          <header className="hcard__head">
            <h2 className="hcard__name">{c.summary.guestName}</h2>
            <span>{c.summary.phone}</span>
            <span className="muted">
              {c.summary.partySize} os. · {formatDateCz(c.summary.date)} {timeRange(c.summary.startMin, c.summary.startMin + c.summary.durationMin)} ({durationLabel(c.summary.durationMin)})
            </span>
            {c.summary.tables.length > 0 && <span className="muted">Stůl {c.summary.tables.join(", ")}</span>}
            <StatusBadge status={c.summary.status as Status} />
            {!c.exists && <span className="chip">smazáno</span>}
          </header>
          <ol className="timeline">
            {c.events.map((e) => (
              <li key={e.id} className={`ev--${e.type}`}>
                <div className="ev__head">
                  <span className="ev__type">{EVENT_LABEL[e.type] ?? e.type}</span>
                  <span className="ev__time">{stamp.format(new Date(e.at))}</span>
                  <span className="muted">
                    {e.actorName} · {SOURCE_LABEL[e.source]}
                  </span>
                </div>
                {e.note && <p className="muted">{e.note}</p>}
                {e.changes.length > 0 && (
                  <div className="diff">
                    {e.changes.map((ch, i) => (
                      <div key={i} className="diff__row">
                        <span className="diff__label">{ch.label}</span>
                        <span>
                          <span className="diff__from">{ch.from}</span> → <span className="diff__to">{ch.to}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </article>
      ))}
      <p className="muted">
        Stavy: {Object.values(STATUS_LABEL).join(" · ")}
      </p>
    </div>
  );
}

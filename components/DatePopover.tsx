"use client";

import { useEffect, useRef, useState } from "react";
import { addDays, parseIso, toIso, weekdayOf, WEEKDAYS_SHORT } from "@/lib/time";

const MONTH_NAMES = ["Leden", "Únor", "Březen", "Duben", "Květen", "Červen", "Červenec", "Srpen", "Září", "Říjen", "Listopad", "Prosinec"];

export type PopoverDay = { iso: string; closed: boolean; reason: string | null };

type Props = {
  /** Všechny dny, které jdou rezervovat (první a poslední určují rozsah kalendáře). */
  days: PopoverDay[];
  value: string | null;
  onPick: (iso: string) => void;
  children: React.ReactNode;
};

const monthIndex = (y: number, m: number) => y * 12 + (m - 1);

/** Odkaz, který po kliknutí otevře kalendář s dny k rezervaci. */
export default function DatePopover({ days, value, onPick, children }: Props) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (days.length === 0) return null;
  const first = days[0].iso;
  const last = days[days.length - 1].iso;
  const info = new Map(days.map((d) => [d.iso, d]));
  const firstIdx = monthIndex(parseIso(first).y, parseIso(first).m);
  const lastIdx = monthIndex(parseIso(last).y, parseIso(last).m);

  function toggle() {
    if (!open) {
      const base = parseIso(value && info.has(value) ? value : first);
      setMonth({ y: base.y, m: base.m });
    }
    setOpen((v) => !v);
  }

  function shift(delta: number) {
    setMonth((cur) => {
      if (!cur) return cur;
      const idx = monthIndex(cur.y, cur.m) + delta;
      return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
    });
  }

  const cur = month ?? parseIso(first);
  const curIdx = monthIndex(cur.y, cur.m);
  const monthFirst = toIso(cur.y, cur.m, 1);
  const gridStart = addDays(monthFirst, -(weekdayOf(monthFirst) - 1));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const lastParts = parseIso(last);

  return (
    <div className="dpop" ref={wrap}>
      <button type="button" className="dpop__link" onClick={toggle} aria-haspopup="dialog" aria-expanded={open}>
        {children}
      </button>
      {open && (
        <div className="dpop__pop" role="dialog" aria-label="Kalendář rezervací">
          <div className="dpop__nav">
            <button type="button" className="dpop__arrow" onClick={() => shift(-1)} disabled={curIdx <= firstIdx} aria-label="Předchozí měsíc">
              ‹
            </button>
            <strong>
              {MONTH_NAMES[cur.m - 1]} {cur.y}
            </strong>
            <button type="button" className="dpop__arrow" onClick={() => shift(1)} disabled={curIdx >= lastIdx} aria-label="Další měsíc">
              ›
            </button>
          </div>
          <div className="dpop__grid dpop__grid--head" aria-hidden>
            {WEEKDAYS_SHORT.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="dpop__grid">
            {cells.map((iso) => {
              const p = parseIso(iso);
              const d = info.get(iso);
              const inMonth = p.m === cur.m;
              return (
                <button
                  key={iso}
                  type="button"
                  className={`dpop__day${inMonth ? "" : " is-out"}${iso === value ? " is-selected" : ""}${d?.closed ? " is-closed" : ""}`}
                  disabled={!d || d.closed}
                  title={d?.closed ? (d.reason ? `Zavřeno: ${d.reason}` : "Zavřeno") : undefined}
                  onClick={() => {
                    onPick(iso);
                    setOpen(false);
                  }}
                >
                  {p.d}
                </button>
              );
            })}
          </div>
          <p className="dpop__foot">
            Rezervovat jde nejdéle do {lastParts.d}. {lastParts.m}. {lastParts.y}. Na pozdější termín nám prosím zavolejte.
          </p>
        </div>
      )}
    </div>
  );
}

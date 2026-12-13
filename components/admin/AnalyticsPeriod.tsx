"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { addDays, daysBetween, MAX_DAYS } from "@/lib/data/analytics-range";
import { DatePicker } from "./ui";

export type PeriodMode = "7" | "30" | "90" | "custom";

const PRESETS: { mode: Exclude<PeriodMode, "custom">; label: string }[] = [
  { mode: "7", label: "7 dní" },
  { mode: "30", label: "30 dní" },
  { mode: "90", label: "3 měsíce" },
];

/** Přepínač období nad analytikou: 7 dní, 30 dní, 3 měsíce nebo vlastní od–do. */
export default function AnalyticsPeriod({ mode, from, to }: { mode: PeriodMode; from: string; to: string }) {
  const router = useRouter();
  const go = (f: string, t: string) => router.push(`/admin?obdobi=vlastni&od=${f}&do=${t}`);

  function changeFrom(d: string) {
    // konec nesmí být před začátkem ani příliš daleko
    const end = to < d ? d : daysBetween(d, to) > MAX_DAYS ? addDays(d, MAX_DAYS - 1) : to;
    go(d, end);
  }
  function changeTo(d: string) {
    const start = daysBetween(from, d) > MAX_DAYS ? addDays(d, -(MAX_DAYS - 1)) : from;
    go(start, d);
  }

  return (
    <div className="an-period-wrap">
      <nav className="an-periods" aria-label="Období">
        {PRESETS.map((p) => (
          <Link key={p.mode} href={p.mode === "30" ? "/admin" : `/admin?obdobi=${p.mode}`} className={mode === p.mode ? "is-active" : ""} aria-current={mode === p.mode ? "true" : undefined}>
            {p.label}
          </Link>
        ))}
        <Link href={`/admin?obdobi=vlastni&od=${from}&do=${to}`} className={mode === "custom" ? "is-active" : ""} aria-current={mode === "custom" ? "true" : undefined}>
          Vlastní
        </Link>
      </nav>
      {mode === "custom" && (
        <div className="an-range">
          <label>
            <span className="muted">Od</span>
            <DatePicker value={from} onChange={changeFrom} label="Začátek období" />
          </label>
          <label>
            <span className="muted">Do</span>
            <DatePicker value={to} onChange={changeTo} min={from} align="right" label="Konec období" />
          </label>
        </div>
      )}
    </div>
  );
}

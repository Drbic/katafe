"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { marksAction } from "@/app/actions/reservations";
import { addDays } from "@/lib/time";
import { DatePicker } from "./ui";

/** Řádek s tlačítkem Dnes, šipkami, kalendářem a (vyplňující zbytek místa) hledáním předaným jako children. */
export default function DaySwitcher({
  date,
  today,
  basePath = "/admin",
  children,
}: {
  date: string;
  today: string;
  basePath?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [marks, setMarks] = useState<Record<string, number>>({});

  const loadMarks = useCallback((from: string, to: string) => {
    marksAction(from, to).then((res) => {
      if (res.ok) setMarks((cur) => ({ ...cur, ...Object.fromEntries(res.marks.map((m) => [m.date, m.count])) }));
    });
  }, []);

  useEffect(() => {
    loadMarks(addDays(date, -35), addDays(date, 35));
  }, [date, loadMarks]);

  const go = (d: string) => start(() => router.push(d === today ? basePath : `${basePath}?den=${d}`));

  return (
    <div className="dayrow" aria-busy={pending}>
      <div className="seg" role="group" aria-label="Dnešní den">
        <button className={`seg__btn ${date === today ? "is-active" : ""}`} onClick={() => go(today)}>
          Dnes
        </button>
      </div>
      <button className="btn btn--outline btn--icon" onClick={() => go(addDays(date, -1))} aria-label="Předchozí den">
        ‹
      </button>
      <DatePicker value={date} onChange={go} marks={marks} onMonthChange={loadMarks} label="Vybrat den v kalendáři" />
      <button className="btn btn--outline btn--icon" onClick={() => go(addDays(date, 1))} aria-label="Další den">
        ›
      </button>
      {children}
    </div>
  );
}

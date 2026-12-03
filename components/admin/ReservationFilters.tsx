"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { STATUS_LABEL, type Status } from "@/lib/reservation-types";
import { DatePicker } from "./ui";

type Props = {
  from: string;
  to: string;
  status: string;
  zone: string;
  q: string;
  zones: { id: string; name: string }[];
};

export default function ReservationFilters(props: Props) {
  const router = useRouter();
  const [f, setF] = useState(props);
  const first = useRef(true);

  useEffect(() => {
    // Textové pole filtruje s malým zpožděním, ostatní filtry hned.
    const t = setTimeout(
      () => {
        if (first.current) {
          first.current = false;
          return;
        }
        const p = new URLSearchParams();
        if (f.from) p.set("od", f.from);
        if (f.to) p.set("do", f.to);
        if (f.status) p.set("stav", f.status);
        if (f.zone) p.set("zona", f.zone);
        if (f.q.trim()) p.set("q", f.q.trim());
        p.set("f", "1");
        router.replace(`/admin/rezervace?${p.toString()}`);
      },
      f.q !== props.q ? 300 : 0,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);

  const set = <K extends keyof Props>(k: K, v: Props[K]) => setF((cur) => ({ ...cur, [k]: v }));

  return (
    <div className="filters">
      <div className="field">
        <span>Od data</span>
        <DatePicker value={f.from} onChange={(v) => set("from", v)} allowClear placeholder="Od…" />
      </div>
      <div className="field">
        <span>Do data</span>
        <DatePicker value={f.to} onChange={(v) => set("to", v)} allowClear placeholder="Do…" />
      </div>
      <label className="field">
        <span>Stav</span>
        <select value={f.status} onChange={(e) => set("status", e.target.value)}>
          <option value="">Všechny stavy</option>
          {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Zóna</span>
        <select value={f.zone} onChange={(e) => set("zone", e.target.value)}>
          <option value="">Všechny zóny</option>
          {props.zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field filters__q">
        <span>Jméno nebo telefon</span>
        <input type="search" value={f.q} onChange={(e) => set("q", e.target.value)} placeholder="Hledat…" autoComplete="off" />
      </label>
    </div>
  );
}

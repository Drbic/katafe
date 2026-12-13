"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { saveFloorAction } from "@/app/actions/admin";
import type { FloorTable, FloorZone } from "@/lib/data/floor";

let counter = 0;
const newId = (p: string) => `new-${p}-${Date.now()}-${counter++}`;

/** Další číslo stolu v sekci (1, 2, 3… nebo Z1, Z2… podle toho, jak jsou pojmenované ty stávající). */
function nextLabel(tables: FloorTable[]): string {
  const parsed = tables.map((t) => /^(\D*)(\d+)$/.exec(t.label.trim())).filter((m): m is RegExpExecArray => m !== null);
  if (parsed.length === 0) return String(tables.length + 1);
  const prefix = parsed[parsed.length - 1][1];
  const max = Math.max(...parsed.filter((m) => m[1] === prefix).map((m) => Number(m[2])));
  return `${prefix}${max + 1}`;
}

const tablesLabel = (n: number) => `${n} ${n === 1 ? "stůl" : n >= 2 && n <= 4 ? "stoly" : "stolů"}`;
const seats = (n: number) => `${n} ${n === 1 ? "místo" : n >= 2 && n <= 4 ? "místa" : "míst"}`;

/**
 * Jednoduchá správa stolů: sekce podniku, v každé seznam stolů s číslem a počtem míst.
 * Uložené stoly se hned propíšou do sloupců v Provozu (číslo stolu a "N míst").
 */
export default function TablesEditor({ zones: saved }: { zones: FloorZone[] }) {
  const router = useRouter();
  const [zones, setZones] = useState<FloorZone[]>(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const dirty = useMemo(() => JSON.stringify(zones) !== JSON.stringify(saved), [zones, saved]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const patchZone = (id: string, fn: (z: FloorZone) => FloorZone) => {
    setMessage(null);
    setZones((cur) => cur.map((z) => (z.id === id ? fn(z) : z)));
  };
  const patchTable = (zoneId: string, tableId: string, patch: Partial<FloorTable>) =>
    patchZone(zoneId, (z) => ({ ...z, tables: z.tables.map((t) => (t.id === tableId ? { ...t, ...patch } : t)) }));

  function addTable(zoneId: string) {
    patchZone(zoneId, (z) => ({
      ...z,
      tables: [...z.tables, { id: newId("t"), label: nextLabel(z.tables), capacity: 4, shape: "square", x: 50, y: 50 }],
    }));
  }
  function removeTable(zoneId: string, tableId: string) {
    patchZone(zoneId, (z) => ({ ...z, tables: z.tables.filter((t) => t.id !== tableId) }));
  }
  async function save() {
    setSaving(true);
    setMessage(null);
    const res = await saveFloorAction(zones.map((z) => ({ ...z, name: z.name.trim(), tables: z.tables.map((t) => ({ ...t, label: t.label.trim() })) })));
    setSaving(false);
    if (!res.ok) return setMessage({ kind: "error", text: res.error });
    setMessage({ kind: "ok", text: "Uloženo. Stoly jsou hned vidět v Provozu." });
    router.refresh();
  }

  const totalTables = zones.reduce((s, z) => s + z.tables.length, 0);
  const totalSeats = zones.reduce((s, z) => s + z.tables.reduce((a, t) => a + (Number(t.capacity) || 0), 0), 0);

  return (
    <div className="te">
      <p className="muted">
        Celkem {tablesLabel(totalTables)} · {seats(totalSeats)}. Čísla a počty míst se po uložení propíšou do sloupců v Provozu.
      </p>

      <div className="te__zones">
        {zones.map((z) => {
          const zoneSeats = z.tables.reduce((a, t) => a + (Number(t.capacity) || 0), 0);
          return (
            <section key={z.id} className="te-zone" aria-label={z.name}>
              <header className="te-zone__head">
                <input
                  className="te-zone__name"
                  value={z.name}
                  onChange={(e) => patchZone(z.id, (cur) => ({ ...cur, name: e.target.value }))}
                  maxLength={60}
                  aria-label="Název sekce"
                />
                <span className="te-zone__sum">
                  {tablesLabel(z.tables.length)} · {seats(zoneSeats)}
                </span>
              </header>

              <div className="te-zone__cols" aria-hidden>
                <span>Stůl</span>
                <span>Počet míst</span>
                <span />
              </div>
              <ul className="te-zone__list">
                {z.tables.map((t) => (
                  <li key={t.id} className="te-row">
                    <input
                      value={t.label}
                      onChange={(e) => patchTable(z.id, t.id, { label: e.target.value })}
                      maxLength={30}
                      aria-label="Číslo nebo název stolu"
                    />
                    <input
                      value={t.capacity}
                      onChange={(e) => patchTable(z.id, t.id, { capacity: Number(e.target.value.replace(/\D/g, "").slice(0, 2)) || 0 })}
                      inputMode="numeric"
                      aria-label={`Počet míst u stolu ${t.label}`}
                    />
                    <button type="button" className="te-row__remove" onClick={() => removeTable(z.id, t.id)} aria-label={`Odebrat stůl ${t.label}`} title="Odebrat stůl">
                      ✕
                    </button>
                  </li>
                ))}
                {z.tables.length === 0 && <li className="te-zone__empty">Zatím žádné stoly.</li>}
              </ul>

              <div className="te-zone__foot">
                <button type="button" className="btn btn--outline" onClick={() => addTable(z.id)}>
                  + Přidat stůl
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {message && (
        <p className={`alert ${message.kind === "ok" ? "alert--ok" : "alert--error"}`} role={message.kind === "ok" ? "status" : "alert"}>
          {message.text}
        </p>
      )}

      {dirty && (
        <div className="te__savebar" role="status">
          <span>Máte neuložené změny.</span>
          <div className="te__savebar-actions">
            <button type="button" className="btn btn--ghost btn--lg" onClick={() => setZones(saved)} disabled={saving}>
              Zrušit změny
            </button>
            <button type="button" className="btn btn--primary btn--lg" onClick={save} disabled={saving}>
              {saving ? "Ukládám…" : "Uložit"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

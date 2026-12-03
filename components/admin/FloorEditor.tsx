"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveFloorAction } from "@/app/actions/admin";
import type { FloorTable, FloorZone, Shape } from "@/lib/data/floor";
import { ConfirmDialog } from "./ui";

const SHAPES: { value: Shape; label: string }[] = [
  { value: "round", label: "Kulatý" },
  { value: "rect", label: "Obdélníkový" },
  { value: "square", label: "Čtvercový" },
];

let counter = 0;
const newId = (p: string) => `new-${p}-${Date.now()}-${counter++}`;

export default function FloorEditor({ zones: saved, isAdmin }: { zones: FloorZone[]; isAdmin: boolean }) {
  const router = useRouter();
  const [zones, setZones] = useState<FloorZone[]>(saved);
  const [zoneId, setZoneId] = useState(saved[0]?.id ?? "");
  const [selected, setSelected] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const dirty = useMemo(() => JSON.stringify(zones) !== JSON.stringify(saved), [zones, saved]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const zone = zones.find((z) => z.id === zoneId) ?? zones[0];
  const table = zone?.tables.find((t) => t.id === selected) ?? null;

  const patchZone = (id: string, fn: (z: FloorZone) => FloorZone) => setZones((cur) => cur.map((z) => (z.id === id ? fn(z) : z)));
  const patchTable = (id: string, patch: Partial<FloorTable>) =>
    patchZone(zone.id, (z) => ({ ...z, tables: z.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));

  function onPointerDown(e: React.PointerEvent, t: FloorTable) {
    setSelected(t.id);
    if (!editMode || !canvas.current) return;
    const rect = canvas.current.getBoundingClientRect();
    drag.current = {
      id: t.id,
      dx: ((e.clientX - rect.left) / rect.width) * 100 - t.x,
      dy: ((e.clientY - rect.top) / rect.height) * 100 - t.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || !canvas.current) return;
    const rect = canvas.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100 - d.dx;
    const y = ((e.clientY - rect.top) / rect.height) * 100 - d.dy;
    patchTable(d.id, { x: Math.round(Math.min(97, Math.max(3, x)) * 10) / 10, y: Math.round(Math.min(95, Math.max(5, y)) * 10) / 10 });
  }
  const endDrag = () => {
    drag.current = null;
  };

  function nextLabel(z: FloorZone) {
    const all = new Set(z.tables.map((t) => t.label.toLowerCase()));
    const prefix = z.name.trim().toLowerCase().startsWith("zahr") ? "Z" : "";
    for (let n = z.tables.length + 1; n < 500; n++) if (!all.has(`${prefix}${n}`.toLowerCase())) return `${prefix}${n}`;
    return `${prefix}${Date.now() % 1000}`;
  }
  function addTable() {
    const t: FloorTable = { id: newId("t"), label: nextLabel(zone), capacity: 4, shape: "square", x: 50, y: 50 };
    patchZone(zone.id, (z) => ({ ...z, tables: [...z.tables, t] }));
    setSelected(t.id);
  }
  function removeTable(id: string) {
    patchZone(zone.id, (z) => ({ ...z, tables: z.tables.filter((t) => t.id !== id) }));
    setSelected(null);
    setConfirmDelete(null);
  }
  function addZone() {
    const z: FloorZone = { id: newId("z"), name: `Nová zóna ${zones.length + 1}`, sortOrder: zones.length, tables: [] };
    setZones((cur) => [...cur, z]);
    setZoneId(z.id);
    setSelected(null);
  }
  function removeZone() {
    if (zones.length <= 1) return setMessage({ kind: "error", text: "Plán musí mít alespoň jednu zónu." });
    const rest = zones.filter((z) => z.id !== zone.id);
    setZones(rest);
    setZoneId(rest[0].id);
    setSelected(null);
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    const res = await saveFloorAction(zones);
    setSaving(false);
    if (!res.ok) return setMessage({ kind: "error", text: res.error });
    setMessage({ kind: "ok", text: "Rozestavění stolů je uloženo." });
    router.refresh();
  }
  function discard() {
    setZones(saved);
    setSelected(null);
    setMessage(null);
  }

  if (!zone) return <p className="empty">V plánu zatím není žádná zóna.</p>;

  return (
    <div className="stack stack--lg">
      <div className="tabs" role="tablist">
        {zones.map((z) => (
          <button key={z.id} role="tab" aria-selected={z.id === zone.id} className={`tab ${z.id === zone.id ? "is-active" : ""}`} onClick={() => { setZoneId(z.id); setSelected(null); }}>
            {z.name}
            <span className="tab__count">{z.tables.length}</span>
          </button>
        ))}
        {isAdmin && editMode && (
          <button className="btn btn--ghost" onClick={addZone}>
            + Zóna
          </button>
        )}
        <span className="tabs__spacer" />
        {isAdmin ? (
          <button className={`btn ${editMode ? "btn--primary" : "btn--outline"}`} onClick={() => setEditMode((v) => !v)} aria-pressed={editMode}>
            {editMode ? "Režim úprav zapnutý" : "Upravit rozestavění"}
          </button>
        ) : (
          <span className="muted">Rozestavění mění jen správce.</span>
        )}
      </div>

      <div className="floor">
        <div
          ref={canvas}
          className={`canvas ${editMode ? "canvas--edit" : ""}`}
          style={{ containerType: "inline-size" }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}
          role="group"
          aria-label={`Plán zóny ${zone.name}`}
        >
          {zone.tables.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ctable ctable--${t.shape} ${editMode ? "ctable--edit" : ""} ${selected === t.id ? "is-sel" : ""}`}
              style={{ left: `${t.x}%`, top: `${t.y}%`, fontSize: "2.2cqw" }}
              onPointerDown={(e) => onPointerDown(e, t)}
              onKeyDown={(e) => {
                if (!editMode) return;
                const step = e.shiftKey ? 5 : 1;
                const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
                const m = move[e.key];
                if (m) {
                  e.preventDefault();
                  patchTable(t.id, { x: Math.min(97, Math.max(3, t.x + m[0])), y: Math.min(95, Math.max(5, t.y + m[1])) });
                }
              }}
              aria-label={`Stůl ${t.label}, ${t.capacity} míst`}
            >
              <span>
                {t.label}
                <small>{t.capacity}</small>
              </span>
            </button>
          ))}
        </div>

        <aside className="stack" aria-label="Detail stolu">
          {editMode && isAdmin ? (
            <>
              <div className="field">
                <span>Název zóny</span>
                <input value={zone.name} onChange={(e) => patchZone(zone.id, (z) => ({ ...z, name: e.target.value }))} maxLength={60} />
              </div>
              <div className="row">
                <button className="btn btn--outline" onClick={addTable}>
                  + Přidat stůl
                </button>
                <button className="btn btn--ghost btn--danger-text" onClick={removeZone}>
                  Odebrat zónu
                </button>
              </div>
              {table ? (
                <div className="stack item">
                  <strong>Stůl {table.label}</strong>
                  <label className="field">
                    <span>Číslo / název</span>
                    <input value={table.label} onChange={(e) => patchTable(table.id, { label: e.target.value })} maxLength={30} />
                  </label>
                  <label className="field">
                    <span>Kapacita (míst)</span>
                    <input inputMode="numeric" value={table.capacity} onChange={(e) => patchTable(table.id, { capacity: Number(e.target.value.replace(/\D/g, "").slice(0, 2)) || 0 })} />
                  </label>
                  <label className="field">
                    <span>Tvar</span>
                    <select value={table.shape} onChange={(e) => patchTable(table.id, { shape: e.target.value as Shape })}>
                      {SHAPES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="muted">
                    Poloha X {Math.round(table.x)} %, Y {Math.round(table.y)} % – přetáhněte stůl myší nebo prstem (šipky posouvají o 1 %).
                  </p>
                  <button className="btn btn--ghost btn--danger-text" onClick={() => setConfirmDelete(table.id)}>
                    Smazat stůl
                  </button>
                </div>
              ) : (
                <p className="muted">Klepněte na stůl v plánu, nebo přidejte nový. Tahem ho přesunete.</p>
              )}
            </>
          ) : table ? (
            <div className="item">
              <strong>Stůl {table.label}</strong>
              <span>Kapacita: {table.capacity} míst</span>
              <span className="muted">{SHAPES.find((s) => s.value === table.shape)?.label}</span>
            </div>
          ) : (
            <p className="muted">Klepněte na stůl pro detail. Aktuální stav stolů najdete v Přehledu dne.</p>
          )}
        </aside>
      </div>

      {isAdmin && (
        <div className={`savebar ${dirty ? "savebar--dirty" : ""}`}>
          <div>
            {dirty ? <strong>Máte neuložené změny rozestavění.</strong> : <span className="muted">Žádné neuložené změny.</span>}
            {message && (
              <p className={message.kind === "error" ? "text-warn" : "muted"} role={message.kind === "error" ? "alert" : "status"}>
                {message.text}
              </p>
            )}
          </div>
          <div className="row">
            {dirty && (
              <button className="btn btn--ghost btn--lg" onClick={discard} disabled={saving}>
                Zahodit změny
              </button>
            )}
            <button className="btn btn--primary btn--save" onClick={save} disabled={saving || !dirty}>
              {saving ? "Ukládám…" : "Uložit rozestavění stolů"}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Smazat stůl?"
        text="Stůl zmizí z plánu až po uložení rozestavění. Stůl s budoucími rezervacemi smazat nejde."
        confirmLabel="Smazat stůl"
        danger
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && removeTable(confirmDelete)}
      />
    </div>
  );
}

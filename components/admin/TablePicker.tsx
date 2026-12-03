"use client";

import { useEffect, useMemo, useState } from "react";
import { pickerDataAction, type PickerData, type Selection } from "@/app/actions/reservations";
import { hhmm } from "@/lib/time";
import { extraMarker } from "@/lib/reservation-types";
import { Modal } from "./ui";

export type PickerResult = Selection & { startMin: number };

type Props = {
  open: boolean;
  onClose: () => void;
  onConfirm: (r: PickerResult) => void | Promise<void>;
  date: string;
  startMin: number;
  durationMin: number;
  partySize: number;
  /** Rezervace, která se právě upravuje (její vlastní stoly se nepočítají jako obsazené). */
  excludeId?: string;
  initial: Selection;
  lockTime?: boolean;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  title?: string;
};

const SLIDER_MIN = 8 * 60;
const SLIDER_MAX = 21 * 60;

export default function TablePicker(props: Props) {
  // Obsah se vytváří až při otevření, takže se výběr pokaždé načte znovu a začne od výchozích hodnot.
  return props.open ? <PickerInner {...props} /> : null;
}

function PickerInner({
  open, onClose, onConfirm, date, startMin, durationMin, partySize, excludeId, initial, lockTime, confirmLabel = "Potvrdit výběr", busy, error, title = "Výběr stolů",
}: Props) {
  const [data, setData] = useState<PickerData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [start, setStart] = useState(startMin);
  const [picked, setPicked] = useState<string[]>(initial.tableIds);
  const [extra, setExtra] = useState(initial.extraTable);
  const [extraZoneId, setExtraZoneId] = useState<string | null>(initial.extraZoneId);
  const [zoneId, setZoneId] = useState<string | null>(null);

  // Při každém otevření se načte čerstvý stav obsazenosti (kolega mohl mezitím stůl vzít).
  useEffect(() => {
    let cancelled = false;
    pickerDataAction(date, excludeId).then((res) => {
      if (cancelled) return;
      if (!res.ok) return setLoadError(res.error);
      setData({ zones: res.zones, occupancy: res.occupancy });
      setZoneId((cur) => cur ?? res.zones[0]?.id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [date, excludeId]);

  const end = Math.min(1440, start + durationMin);

  const busyBy = useMemo(() => {
    const map = new Map<string, NonNullable<PickerData["occupancy"]>>();
    for (const e of data?.occupancy ?? []) {
      if (e.startMin < end && e.endMin > start) map.set(e.tableId, [...(map.get(e.tableId) ?? []), e]);
    }
    return map;
  }, [data, start, end]);

  const notesByTable = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of data?.occupancy ?? []) map.set(e.tableId, (map.get(e.tableId) ?? 0) + e.notes.length);
    return map;
  }, [data]);

  const zones = data?.zones ?? [];
  const zone = zones.find((z) => z.id === zoneId) ?? zones[0];
  const allTables = zones.flatMap((z) => z.tables.map((t) => ({ ...t, zoneName: z.name })));
  // Stůl, který se po posunu času stal obsazeným, z výběru automaticky vypadne.
  const effective = picked.filter((id) => !busyBy.has(id));
  const capacity = effective.reduce((sum, id) => sum + (allTables.find((t) => t.id === id)?.capacity ?? 0), 0);
  const extraZone = zones.find((z) => z.id === extraZoneId);

  function toggle(id: string) {
    if (busyBy.has(id)) return;
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }
  function toggleZone() {
    if (!zone) return;
    const free = zone.tables.filter((t) => !busyBy.has(t.id)).map((t) => t.id);
    const allIn = free.length > 0 && free.every((id) => effective.includes(id));
    setPicked((cur) => (allIn ? cur.filter((id) => !free.includes(id)) : [...new Set([...cur, ...free])]));
  }
  function toggleExtra() {
    if (extra) return setExtra(false);
    setExtra(true);
    setExtraZoneId((cur) => cur ?? zone?.id ?? zones[0]?.id ?? null);
  }

  const nothing = effective.length === 0 && !extra;
  const tooSmall = !nothing && !extra && capacity < partySize;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      busy={busy}
      footer={
        <>
          <div className="tp__sum">
            {nothing ? (
              <span className="muted">Nic nevybráno</span>
            ) : (
              <>
                <strong>
                  {effective.map((id) => allTables.find((t) => t.id === id)?.label).filter(Boolean).join(", ")}
                  {extra && `${effective.length ? " + " : ""}přídavný stůl`}
                </strong>
                <span className={tooSmall ? "text-warn" : "muted"}>
                  {" "}
                  · místa {capacity}
                  {extra ? "+" : ""} / hostů {partySize}
                </span>
              </>
            )}
          </div>
          <button className="btn btn--ghost btn--lg" onClick={onClose} disabled={busy}>
            Zrušit
          </button>
          <button
            className="btn btn--primary btn--lg"
            disabled={busy || !data || nothing}
            onClick={() => onConfirm({ tableIds: effective, extraTable: extra, extraZoneId: extra ? extraZoneId : null, startMin: start })}
          >
            {busy ? "Ukládám…" : confirmLabel}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="tp__time">
          <label htmlFor="tp-slider">
            <strong>{hhmm(start)}</strong> – {hhmm(end)}
            <span className="muted"> · {date.split("-").reverse().map(Number).join(". ")}</span>
          </label>
          <input
            id="tp-slider"
            className="slider"
            type="range"
            min={SLIDER_MIN}
            max={SLIDER_MAX}
            step={30}
            value={Math.min(Math.max(start, SLIDER_MIN), SLIDER_MAX)}
            disabled={lockTime}
            onChange={(e) => setStart(Number(e.target.value))}
            aria-label="Čas rezervace"
          />
          <div className="tp__ticks" aria-hidden>
            <span>08:00</span>
            <span>12:00</span>
            <span>16:00</span>
            <span>21:00</span>
          </div>
        </div>

        {loadError && <p className="alert alert--error">{loadError}</p>}
        {!data && !loadError && <p className="muted">Načítám obsazenost stolů…</p>}

        {data && (
          <>
            <div className="tabs" role="tablist">
              {zones.map((z) => (
                <button key={z.id} role="tab" aria-selected={zone?.id === z.id} className={`tab ${zone?.id === z.id ? "is-active" : ""}`} onClick={() => setZoneId(z.id)}>
                  {z.name}
                  <span className="tab__count">{z.tables.filter((t) => effective.includes(t.id)).length || ""}</span>
                </button>
              ))}
              <span className="tabs__spacer" />
              <button className="btn btn--ghost" onClick={toggleZone}>
                {zone && zone.tables.filter((t) => !busyBy.has(t.id)).every((t) => effective.includes(t.id)) && zone.tables.some((t) => !busyBy.has(t.id))
                  ? "Zrušit celou zónu"
                  : "Vybrat celou zónu"}
              </button>
            </div>

            <div className="tp__tables" role="group" aria-label={`Stoly – ${zone?.name ?? ""}`}>
              {zone?.tables.map((t) => {
                const busy = busyBy.get(t.id);
                const selected = effective.includes(t.id);
                const notes = notesByTable.get(t.id) ?? 0;
                const who = busy?.map((b) => `${b.guestName} (${hhmm(b.startMin)}–${hhmm(b.endMin)})`).join(", ");
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`tbl tbl--${t.shape} ${busy ? "is-busy" : "is-free"} ${selected ? "is-selected" : ""}`}
                    onClick={() => toggle(t.id)}
                    aria-pressed={selected}
                    aria-disabled={Boolean(busy)}
                    title={busy ? `Obsazeno: ${who}` : `Volný stůl ${t.label}, ${t.capacity} míst`}
                  >
                    <span className="tbl__label">{t.label}</span>
                    <span className="tbl__cap">{t.capacity} míst</span>
                    {busy && (
                      <span className="tbl__who">
                        do {hhmm(Math.max(...busy.map((b) => b.endMin)))} · {busy[0].guestName}
                      </span>
                    )}
                    {notes > 0 && <span className="tbl__notes" title="Poznámky u rezervací na tomto stole">✎ {notes}</span>}
                  </button>
                );
              })}
              {zone && zone.tables.length === 0 && <p className="muted">V této zóně zatím nejsou žádné stoly.</p>}
            </div>

            <div className={`tp__extra ${extra ? "is-on" : ""}`}>
              <button type="button" className="btn btn--ghost" onClick={toggleExtra} aria-pressed={extra}>
                {extra ? "✓ Přídavný stůl přidán" : "+ Přídavný dočasný stůl"}
              </button>
              {extra && (
                <>
                  <label className="field field--inline">
                    <span>Kam</span>
                    <select value={extraZoneId ?? ""} onChange={(e) => setExtraZoneId(e.target.value)}>
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {extraZone && <p className="muted">Do interní poznámky se zapíše: „{extraMarker(extraZone.name)}“</p>}
                </>
              )}
            </div>
          </>
        )}
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

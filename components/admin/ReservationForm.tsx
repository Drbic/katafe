"use client";

import { useState } from "react";
import { saveReservationAction, type Selection } from "@/app/actions/reservations";
import {
  DEFAULT_DURATION,
  DURATION_OPTIONS,
  staffNoteWithoutMarker,
  type ReservationDTO,
  type ReservationInput,
} from "@/lib/reservation-types";
import { DatePicker, Modal, TimeSelect } from "./ui";

/** Údaje nové rezervace před výběrem stolu. */
export type DraftInput = Omit<ReservationInput, "tableIds" | "extraTable" | "extraZoneId">;

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Při úpravě existující rezervace. */
  reservation?: ReservationDTO | null;
  /** Výchozí datum nové rezervace. */
  defaultDate: string;
  isAdmin?: boolean;
  /** Předvyplnění nové rezervace z označení v kalendáři (čas, délka a stůl). */
  preset?: { startMin: number; durationMin?: number; tableIds: string[] } | null;
  /** Rozpracovaná nová rezervace (návrat z výběru stolu v kalendáři). */
  draft?: DraftInput | null;
  /** Nová rezervace bez stolu pokračuje výběrem stolu v kalendáři. */
  onContinue?: (input: DraftInput) => void;
};

type Form = {
  guestName: string; phone: string; email: string; partySize: string; date: string; startMin: number;
  durationMin: number; guestNote: string; staffNote: string; sel: Selection;
};

const emptySel: Selection = { tableIds: [], extraTable: false, extraZoneId: null };

function initial(r: ReservationDTO | null | undefined, defaultDate: string, preset?: Props["preset"], draft?: Props["draft"]): Form {
  if (!r) {
    if (draft) {
      return {
        guestName: draft.guestName, phone: draft.phone, email: draft.email, partySize: String(draft.partySize), date: draft.date,
        startMin: draft.startMin, durationMin: draft.durationMin, guestNote: draft.guestNote, staffNote: staffNoteWithoutMarker(draft.staffNote),
        sel: emptySel,
      };
    }
    return {
      guestName: "", phone: "", email: "", partySize: "2", date: defaultDate, startMin: preset?.startMin ?? 12 * 60,
      durationMin: preset?.durationMin ?? DEFAULT_DURATION, guestNote: "", staffNote: "",
      sel: preset ? { tableIds: preset.tableIds, extraTable: false, extraZoneId: null } : emptySel,
    };
  }
  return {
    guestName: r.guestName, phone: r.phone, email: r.email, partySize: String(r.partySize), date: r.date,
    startMin: r.startMin, durationMin: r.durationMin,
    guestNote: r.guestNote, staffNote: staffNoteWithoutMarker(r.staffNote),
    sel: { tableIds: r.tables.map((t) => t.id), extraTable: r.extraTable, extraZoneId: r.extraZoneId },
  };
}

export default function ReservationForm(props: Props) {
  // Obsah se vytváří až při otevření, takže se formulář pokaždé začíná s čistými hodnotami.
  return props.open ? <FormInner {...props} /> : null;
}

function FormInner({ onClose, onSaved, reservation, defaultDate, preset, draft, onContinue }: Props) {
  const editing = Boolean(reservation);
  const [f, setF] = useState<Form>(() => initial(reservation, defaultDate, preset, draft));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const durationOptions = DURATION_OPTIONS.some((o) => o.value === f.durationMin)
    ? DURATION_OPTIONS
    : [...DURATION_OPTIONS, { value: f.durationMin, label: `${f.durationMin} minut` }].sort((a, b) => (a.value === -1 ? 1 : b.value === -1 ? -1 : a.value - b.value));
  const hasTables = f.sel.tableIds.length > 0 || f.sel.extraTable;

  const draftInput = (): DraftInput => ({
    guestName: f.guestName,
    phone: f.phone,
    email: f.email,
    partySize: Number(f.partySize),
    date: f.date,
    startMin: f.startMin,
    // "Celý den" se pro výběr v kalendáři přepočítá na konkrétní konec.
    durationMin: f.durationMin === -1 ? Math.max(30, 1320 - f.startMin) : f.durationMin,
    guestNote: f.guestNote,
    staffNote: f.staffNote,
  });

  async function save() {
    setBusy(true);
    setError(null);
    const input: ReservationInput = {
      ...draftInput(),
      durationMin: f.durationMin,
      tableIds: f.sel.tableIds,
      extraTable: f.sel.extraTable,
      extraZoneId: f.sel.extraZoneId,
    };
    const res = await saveReservationAction(reservation?.id ?? null, input);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onSaved();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.guestName.trim()) return setError("Vyplňte jméno hosta.");
    if (!Number(f.partySize) || Number(f.partySize) < 1) return setError("Zadejte počet osob.");
    if (!f.date) return setError("Vyberte datum.");
    if (editing || hasTables) return void save();
    // Nová rezervace bez stolu: stůl se vybere přímo v kalendáři.
    if (onContinue) return onContinue(draftInput());
    setError("Stůl vyberte v kalendáři.");
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Upravit rezervaci" : "Nová rezervace"}
      size="md"
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn--ghost btn--lg" onClick={onClose} disabled={busy}>
            Zrušit
          </button>
          <button type="submit" form="res-form" className="btn btn--primary btn--lg" disabled={busy}>
            {busy ? "Ukládám…" : editing ? "Uložit změny" : hasTables ? "Vytvořit rezervaci" : "Dál – vybrat stůl"}
          </button>
        </>
      }
    >
      <form id="res-form" className="form-grid" onSubmit={submit} noValidate>
        <label className="field span-2">
          <span>Jméno hosta</span>
          <input value={f.guestName} onChange={(e) => set("guestName", e.target.value)} autoComplete="off" maxLength={120} required autoFocus={!editing} />
        </label>
        <label className="field">
          <span>
            Telefon <em className="field__hint">(doporučeno)</em>
          </span>
          <input value={f.phone} onChange={(e) => set("phone", e.target.value)} type="tel" inputMode="tel" autoComplete="off" maxLength={40} />
        </label>
        <label className="field">
          <span>
            E-mail <em className="field__hint">(nepovinný)</em>
          </span>
          <input value={f.email} onChange={(e) => set("email", e.target.value)} type="email" autoComplete="off" maxLength={160} />
        </label>
        <div className="field">
          <span>Datum</span>
          <DatePicker value={f.date} onChange={(d) => set("date", d)} />
        </div>
        <div className="field">
          <span>Čas příchodu</span>
          <TimeSelect value={f.startMin} onChange={(m) => set("startMin", m ?? f.startMin)} label="Čas příchodu" />
        </div>
        <label className="field">
          <span>Počet osob</span>
          <input value={f.partySize} onChange={(e) => set("partySize", e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" required />
        </label>
        <label className="field">
          <span>Délka rezervace</span>
          <select value={f.durationMin} onChange={(e) => set("durationMin", Number(e.target.value))}>
            {durationOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field span-2">
          <span>Poznámka hosta</span>
          <textarea rows={2} value={f.guestNote} onChange={(e) => set("guestNote", e.target.value)} maxLength={1000} placeholder="Co host napsal (alergie, oslava, kočárek…)" />
        </label>
        <label className="field span-2">
          <span>Interní poznámka obsluhy</span>
          <textarea rows={2} value={f.staffNote} onChange={(e) => set("staffNote", e.target.value)} maxLength={1900} placeholder="Vidí jen obsluha" />
        </label>

        {error && (
          <p className="alert alert--error span-2" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

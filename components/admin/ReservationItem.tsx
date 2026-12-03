"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { approveAction, deleteReservationAction, reassignAction, rejectAction, statusAction } from "@/app/actions/reservations";
import {
  SOURCE_LABEL,
  TRANSITIONS,
  durationLabel,
  extraMarker,
  staffNoteWithoutMarker,
  timeRange,
  type ReservationDTO,
} from "@/lib/reservation-types";
import ReservationForm from "./ReservationForm";
import TablePicker from "./TablePicker";
import { ConfirmDialog, Modal, StatusBadge, formatDateCz } from "./ui";

const REJECT_REASONS = ["Kapacita vyčerpána", "Soukromá akce", "Mimo otevírací dobu"];

type Props = {
  r: ReservationDTO;
  isAdmin: boolean;
  /** Zobrazit datum v hlavičce (v seznamech přes více dní). */
  showDate?: boolean;
  defaultDate: string;
  /** Zavolá se po úspěšné akci (např. zavření okna s detailem v kalendáři). */
  onDone?: () => void;
  /** Schválení čekající žádosti se stolem se místo okna s výběrem provede v kalendáři. */
  onPlace?: (r: ReservationDTO) => void;
  /** Přeřazení stolu se místo okna s výběrem provede přetažením v kalendáři. */
  onMove?: (r: ReservationDTO) => void;
};

export default function ReservationItem({ r, isAdmin, showDate, defaultDate, onDone, onPlace, onMove }: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<null | "edit" | "approve" | "reassign" | "cancel" | "reject" | "delete" | "seat">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [custom, setCustom] = useState("");

  const close = () => {
    setDialog(null);
    setError(null);
    setBusy(false);
  };
  const done = () => {
    close();
    router.refresh();
    onDone?.();
  };

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Nepovedlo se.");
    done();
  }

  const staffText = staffNoteWithoutMarker(r.staffNote);
  const next = TRANSITIONS[r.status];
  const canSeat = next.includes("seated");
  const canCancel = next.includes("cancelled");
  const hasTable = r.status === "confirmed" || r.status === "seated";
  const zoneNames = [...new Set(r.tables.map((t) => t.zoneName))];
  const extraZone = r.extraZoneName ?? "";

  return (
    <article className={`res res--${r.status}`}>
      <div className="res__time">
        <strong>{timeRange(r.startMin, r.endMin)}</strong>
        <span className="muted">{durationLabel(r.durationMin)}</span>
        {showDate && <span className="res__date">{formatDateCz(r.date)}</span>}
      </div>

      <div className="res__main">
        <div className="res__head">
          <h3 className="res__name">{r.guestName}</h3>
          <span className="res__party">{r.partySize} {r.partySize === 1 ? "osoba" : r.partySize >= 2 && r.partySize <= 4 ? "osoby" : "osob"}</span>
          <StatusBadge status={r.status} />
          {r.source === "web" && <span className="chip">z webu</span>}
        </div>

        <div className="res__meta">
          {r.phone && (
            <a className="res__tel" href={`tel:${r.phone.replace(/[^\d+]/g, "")}`}>
              {r.phone}
            </a>
          )}
          {r.email && (
            <a className="res__mail" href={`mailto:${r.email}`}>
              {r.email}
            </a>
          )}
          <span className="res__tables">
            {r.tables.length > 0 ? (
              <>
                Stůl {r.tables.map((t) => t.label).join(", ")} · {zoneNames.join(", ")}
              </>
            ) : r.extraTable ? null : hasTable || r.status === "pending" ? (
              <span className="muted">Stůl zatím nepřiřazen</span>
            ) : null}
          </span>
        </div>

        {r.extraTable && <p className="res__extra">⚠ {extraMarker(extraZone)}</p>}
        {r.guestNote && (
          <p className="res__note">
            <b>Host:</b> {r.guestNote}
          </p>
        )}
        {staffText && (
          <p className="res__note res__note--staff">
            <b>Obsluha:</b> {staffText}
          </p>
        )}
        {r.rejectReason && (
          <p className="res__note">
            <b>Důvod zamítnutí:</b> {r.rejectReason}
          </p>
        )}
      </div>

      <div className="res__actions">
        {r.status === "pending" && (
          <>
            <button className="btn btn--primary" onClick={() => (onPlace ? onPlace(r) : setDialog("approve"))}>
              Schválit a přiřadit stůl
            </button>
            <button className="btn btn--outline" onClick={() => setDialog("reject")}>
              Zamítnout
            </button>
          </>
        )}
        {canSeat && (
          <button className="btn btn--primary" onClick={() => setDialog("seat")}>
            Usadit hosta
          </button>
        )}
        {r.status === "seated" && (
          <button className="btn btn--outline" onClick={() => run(() => statusAction(r.id, "completed"))} disabled={busy}>
            Dokončit
          </button>
        )}
        {hasTable && (
          <button className="btn btn--outline" onClick={() => (onMove ? onMove(r) : setDialog("reassign"))}>
            Přeřadit stůl
          </button>
        )}
        <button className="btn btn--ghost" onClick={() => setDialog("edit")}>
          Detail / Upravit
        </button>
        {canCancel && r.status !== "pending" && (
          <button className="btn btn--ghost btn--danger-text" onClick={() => setDialog("cancel")}>
            Zrušit
          </button>
        )}
        {isAdmin && (
          <button className="btn btn--ghost btn--danger-text" onClick={() => setDialog("delete")}>
            Smazat
          </button>
        )}
      </div>

      {dialog === "edit" && (
        <ReservationForm open reservation={r} defaultDate={defaultDate} onClose={close} onSaved={done} />
      )}

      <TablePicker
        open={dialog === "approve"}
        onClose={close}
        date={r.date}
        startMin={r.startMin}
        durationMin={r.durationMin}
        partySize={r.partySize}
        excludeId={r.id}
        initial={{ tableIds: [], extraTable: false, extraZoneId: null }}
        lockTime
        title={`Přiřadit stůl – ${r.guestName}`}
        confirmLabel="Schválit rezervaci"
        busy={busy}
        error={dialog === "approve" ? error : null}
        onConfirm={(sel) => run(() => approveAction(r.id, sel))}
      />

      <TablePicker
        open={dialog === "reassign"}
        onClose={close}
        date={r.date}
        startMin={r.startMin}
        durationMin={r.durationMin}
        partySize={r.partySize}
        excludeId={r.id}
        initial={{ tableIds: r.tables.map((t) => t.id), extraTable: r.extraTable, extraZoneId: r.extraZoneId }}
        lockTime
        title={`Přeřadit stůl – ${r.guestName}`}
        confirmLabel="Přeřadit"
        busy={busy}
        error={dialog === "reassign" ? error : null}
        onConfirm={(sel) => run(() => reassignAction(r.id, sel))}
      />

      <ConfirmDialog
        open={dialog === "seat"}
        title="Usadit hosta?"
        text={`${r.guestName}, ${r.partySize} os., ${r.tables.map((t) => t.label).join(", ") || "přídavný stůl"}.`}
        confirmLabel="Ano, usadit"
        busy={busy}
        error={dialog === "seat" ? error : null}
        onClose={close}
        onConfirm={() => run(() => statusAction(r.id, "seated"))}
      />
      <ConfirmDialog
        open={dialog === "cancel"}
        title="Zrušit rezervaci?"
        text={`Rezervace ${r.guestName} (${formatDateCz(r.date)}, ${timeRange(r.startMin, r.endMin)}) se zruší a stůl se uvolní.`}
        confirmLabel="Ano, zrušit"
        danger
        busy={busy}
        error={dialog === "cancel" ? error : null}
        onClose={close}
        onConfirm={() => run(() => statusAction(r.id, "cancelled"))}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        title="Smazat rezervaci natrvalo?"
        text="Rezervace zmizí ze seznamů. V historii zůstane záznam o smazání. Tuto akci nejde vrátit."
        confirmLabel="Smazat natrvalo"
        danger
        busy={busy}
        error={dialog === "delete" ? error : null}
        onClose={close}
        onConfirm={() => run(() => deleteReservationAction(r.id))}
      />

      <Modal
        open={dialog === "reject"}
        onClose={close}
        title={`Zamítnout – ${r.guestName}`}
        size="sm"
        busy={busy}
        footer={
          <>
            <button className="btn btn--ghost btn--lg" onClick={close} disabled={busy}>
              Zpět
            </button>
            <button
              className="btn btn--danger btn--lg"
              disabled={busy}
              onClick={() => {
                const text = reason === "__custom" ? custom.trim() : reason;
                if (!text) return setError("Napište důvod zamítnutí.");
                void run(() => rejectAction(r.id, text));
              }}
            >
              {busy ? "Chvíli strpení…" : "Zamítnout rezervaci"}
            </button>
          </>
        }
      >
        <fieldset className="stack radio-list">
          <legend className="muted">Důvod zamítnutí (uloží se do historie)</legend>
          {[...REJECT_REASONS, "__custom"].map((v) => (
            <label key={v} className="radio">
              <input type="radio" name={`reason-${r.id}`} checked={reason === v} onChange={() => setReason(v)} />
              <span>{v === "__custom" ? "Vlastní důvod" : v}</span>
            </label>
          ))}
          {reason === "__custom" && (
            <textarea rows={3} value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={500} placeholder="Napište důvod" autoFocus />
          )}
          <p className="muted">Zdroj rezervace: {SOURCE_LABEL[r.source]}. E-mail hostovi se zatím neodesílá – kontaktujte ho telefonicky.</p>
          {error && dialog === "reject" && (
            <p className="alert alert--error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </Modal>
    </article>
  );
}

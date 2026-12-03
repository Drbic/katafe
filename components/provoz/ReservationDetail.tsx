"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { rejectAction, statusAction } from "@/app/actions/reservations";
import ReservationForm from "@/components/admin/ReservationForm";
import { ConfirmDialog, Modal, StatusBadge, formatDateCz } from "@/components/admin/ui";
import { durationLabel, staffNoteWithoutMarker, timeRange, type ReservationDTO } from "@/lib/reservation-types";
import { personsLabel } from "./util";

const REASONS = ["Kapacita vyčerpána", "Soukromá akce", "Mimo otevírací dobu"];

const ico = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};
const Icons = {
  edit: <svg {...ico}><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>,
  warn: <svg {...ico}><path d="M12 3.5 2.5 20h19L12 3.5Z" /><path d="M12 10v4.5M12 17.5v.01" /></svg>,
  cancel: <svg {...ico}><circle cx="12" cy="12" r="8.5" /><path d="m9 9 6 6M15 9l-6 6" /></svg>,
  seat: <svg {...ico}><path d="M5 12.5 10 17l9-10" /></svg>,
  undo: <svg {...ico}><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></svg>,
  clock: <svg {...ico} width={18} height={18}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>,
  calendar: <svg {...ico} width={18} height={18}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>,
  people: <svg {...ico} width={18} height={18}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6" /></svg>,
};

type Props = {
  r: ReservationDTO;
  defaultDate: string;
  onClose: () => void;
  /** Čekající žádost: výběr stolu v kalendáři. */
  onPlace: (r: ReservationDTO) => void;
};

type Dialog = null | "edit" | "cancel" | "noshow" | "revert" | "reject";

export default function ReservationDetail({ r, defaultDate, onClose, onPlace }: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const [custom, setCustom] = useState("");

  const closeDialog = () => {
    setDialog(null);
    setError(null);
    setBusy(false);
  };
  async function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Nepovedlo se.");
    setDialog(null);
    router.refresh();
    onClose();
  }

  const staffText = staffNoteWithoutMarker(r.staffNote);
  const zones = [...new Set(r.tables.map((t) => t.zoneName))];
  const tablesText = r.tables.length > 0 ? `Stůl ${r.tables.map((t) => t.label).join(", ")} · ${zones.join(", ")}` : null;
  const active = r.status === "confirmed" || r.status === "seated";

  // Tlačítka mají jednotný vzhled; destruktivní akce jsou červené, hlavní akce zelená.
  const actions: { key: string; label: string; icon: React.ReactNode; tone?: "primary" | "danger"; onClick: () => void }[] = [];
  if (r.status === "pending") {
    actions.push({ key: "place", label: "Posadit ke stolu", icon: Icons.seat, tone: "primary", onClick: () => onPlace(r) });
    actions.push({ key: "edit", label: "Upravit", icon: Icons.edit, onClick: () => setDialog("edit") });
    actions.push({ key: "reject", label: "Zamítnout", icon: Icons.cancel, tone: "danger", onClick: () => setDialog("reject") });
  }
  if (active) {
    actions.push({ key: "edit", label: "Upravit", icon: Icons.edit, onClick: () => setDialog("edit") });
    actions.push({ key: "noshow", label: "Nedorazil", icon: Icons.warn, tone: "danger", onClick: () => setDialog("noshow") });
    actions.push({ key: "cancel", label: "Zrušit rezervaci", icon: Icons.cancel, tone: "danger", onClick: () => setDialog("cancel") });
  }
  if (r.status === "no_show") {
    actions.push({ key: "revert", label: "Přece dorazil", icon: Icons.undo, onClick: () => setDialog("revert") });
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={r.guestName}
        size="md"
        footer={
          actions.length > 0 ? (
            <div className="rd__actions">
              {actions.map((a) => (
                <button key={a.key} className={`rd__btn ${a.tone ? `rd__btn--${a.tone}` : ""}`} onClick={a.onClick}>
                  {a.icon}
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          ) : undefined
        }
      >
        <div className="rd">
          <div className="rd__pills">
            <span className="rd__pill rd__pill--strong">
              {Icons.clock}
              {timeRange(r.startMin, r.endMin)} <small>{durationLabel(r.durationMin)}</small>
            </span>
            <span className="rd__pill">
              {Icons.calendar}
              {formatDateCz(r.date)}
            </span>
            <span className="rd__pill">
              {Icons.people}
              {personsLabel(r.partySize)}
            </span>
            <span className="rd__pill">{r.source === "web" ? "Z webu" : "Obsluha"}</span>
            {r.status !== "confirmed" && r.status !== "seated" && <StatusBadge status={r.status} />}
          </div>

          {/* Jednoduchý seznam: popisek vlevo, hodnota vpravo, řádky pod sebou. */}
          <dl className="rd__list">
            <div>
              <dt>Jméno</dt>
              <dd>{r.guestName}</dd>
            </div>
            <div>
              <dt>Telefon</dt>
              <dd>{r.phone ? <a href={`tel:${r.phone.replace(/[^d+]/g, "")}`}>{r.phone}</a> : <span className="rd__empty">neuveden</span>}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : <span className="rd__empty">neuveden</span>}</dd>
            </div>
            <div>
              <dt>Stůl</dt>
              <dd>{tablesText ?? (r.extraTable ? "Přídavný stůl" : <span className="rd__empty">zatím nepřiřazen</span>)}</dd>
            </div>
            {r.extraTable && (
              <div>
                <dt>Přídavný stůl</dt>
                <dd>Nutno připravit stůl a židle{r.extraZoneName ? ` (${r.extraZoneName})` : ""}</dd>
              </div>
            )}
            {r.guestNote && (
              <div>
                <dt>Poznámka hosta</dt>
                <dd>{r.guestNote}</dd>
              </div>
            )}
            {staffText && (
              <div>
                <dt>Interní poznámka</dt>
                <dd>{staffText}</dd>
              </div>
            )}
            {r.rejectReason && (
              <div>
                <dt>Důvod zamítnutí</dt>
                <dd>{r.rejectReason}</dd>
              </div>
            )}
          </dl>
        </div>
      </Modal>

      {dialog === "edit" && (
        <ReservationForm
          open
          reservation={r}
          defaultDate={defaultDate}
          onClose={closeDialog}
          onSaved={() => {
            setDialog(null);
            router.refresh();
            onClose();
          }}
        />
      )}

      <ConfirmDialog
        open={dialog === "noshow"}
        title="Host nedorazil?"
        text={`${r.guestName} (${formatDateCz(r.date)}, ${timeRange(r.startMin, r.endMin)}) se označí, že nepřišel bez omluvy. Stůl se uvolní a host se zapíše do přehledu v administraci.`}
        confirmLabel="Ano, nedorazil"
        danger
        busy={busy}
        error={dialog === "noshow" ? error : null}
        onClose={closeDialog}
        onConfirm={() => run(() => statusAction(r.id, "no_show"))}
      />
      <ConfirmDialog
        open={dialog === "revert"}
        title="Host přece dorazil?"
        text="Rezervace se vrátí mezi platné a znovu obsadí svůj stůl (pokud je volný)."
        confirmLabel="Ano, vrátit"
        busy={busy}
        error={dialog === "revert" ? error : null}
        onClose={closeDialog}
        onConfirm={() => run(() => statusAction(r.id, "confirmed"))}
      />
      <ConfirmDialog
        open={dialog === "cancel"}
        title="Zrušit rezervaci?"
        text={`Rezervace ${r.guestName} (${formatDateCz(r.date)}, ${timeRange(r.startMin, r.endMin)}) se zruší a stůl se uvolní.`}
        confirmLabel="Ano, zrušit"
        danger
        busy={busy}
        error={dialog === "cancel" ? error : null}
        onClose={closeDialog}
        onConfirm={() => run(() => statusAction(r.id, "cancelled"))}
      />

      <Modal
        open={dialog === "reject"}
        onClose={closeDialog}
        title={`Zamítnout – ${r.guestName}`}
        size="sm"
        busy={busy}
        footer={
          <>
            <button className="btn btn--ghost btn--lg" onClick={closeDialog} disabled={busy}>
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
          {[...REASONS, "__custom"].map((v) => (
            <label key={v} className="radio">
              <input type="radio" name={`rd-reason-${r.id}`} checked={reason === v} onChange={() => setReason(v)} />
              <span>{v === "__custom" ? "Vlastní důvod" : v}</span>
            </label>
          ))}
          {reason === "__custom" && (
            <textarea rows={3} value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={500} placeholder="Napište důvod" autoFocus />
          )}
          {error && dialog === "reject" && (
            <p className="alert alert--error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </Modal>
    </>
  );
}

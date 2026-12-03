"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { rejectAction } from "@/app/actions/reservations";
import { Modal, formatDateCz } from "@/components/admin/ui";
import { timeRange, type ReservationDTO } from "@/lib/reservation-types";
import { personsLabel } from "./util";

const REASONS = ["Kapacita vyčerpána", "Soukromá akce", "Mimo otevírací dobu"];

function ago(iso: string): string {
  const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `před ${min} min`;
  if (min < 48 * 60) return `před ${Math.round(min / 60)} h`;
  return `před ${Math.round(min / 1440)} dny`;
}

type Props = {
  items: ReservationDTO[];
  onClose: () => void;
  onPlace: (r: ReservationDTO) => void;
};

export default function PendingPanel({ items, onClose, onPlace }: Props) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState<ReservationDTO | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reject() {
    if (!rejecting) return;
    const text = reason === "__custom" ? custom.trim() : reason;
    if (!text) return setError("Napište důvod zamítnutí.");
    setBusy(true);
    setError(null);
    const res = await rejectAction(rejecting.id, text);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setRejecting(null);
    router.refresh();
  }

  return (
    <>
      <button className="pv-scrim" aria-label="Zavřít seznam" onClick={onClose} />
      <aside className="pv-drawer" aria-label="Žádosti ke schválení">
        <header className="pv-drawer__head">
          <h2>Ke schválení</h2>
          <button className="btn btn--ghost btn--icon" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </header>

        {items.length === 0 ? (
          <p className="pv-drawer__empty">Všechno vyřízeno. Nové žádosti z webu se tu objeví samy.</p>
        ) : (
          <ul className="pv-drawer__list">
            {items.map((r) => {
              return (
                <li key={r.id} className="pv-req">
                  <div className="pv-req__top">
                    <strong>{r.guestName}</strong>
                    <span>{personsLabel(r.partySize)}</span>
                    <small>{ago(r.createdAt)}</small>
                  </div>
                  <p className="pv-req__when">
                    {formatDateCz(r.date)} · {timeRange(r.startMin, r.endMin)}
                  </p>
                  <p className="pv-req__contact">
                    <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`}>{r.phone}</a>
                    {r.email && <a href={`mailto:${r.email}`}>{r.email}</a>}
                  </p>
                  {r.guestNote && <p className="pv-req__note">{r.guestNote}</p>}
                  <div className="pv-req__actions">
                    <button className="btn btn--primary" onClick={() => onPlace(r)}>
                      Posadit ke stolu
                    </button>
                    <button
                      className="btn btn--outline"
                      onClick={() => {
                        setRejecting(r);
                        setReason(REASONS[0]);
                        setCustom("");
                        setError(null);
                      }}
                    >
                      Zamítnout
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <Modal
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={rejecting ? `Zamítnout – ${rejecting.guestName}` : ""}
        size="sm"
        busy={busy}
        footer={
          <>
            <button className="btn btn--ghost btn--lg" onClick={() => setRejecting(null)} disabled={busy}>
              Zpět
            </button>
            <button className="btn btn--danger btn--lg" disabled={busy} onClick={reject}>
              {busy ? "Chvíli strpení…" : "Zamítnout rezervaci"}
            </button>
          </>
        }
      >
        <fieldset className="stack radio-list">
          <legend className="muted">Důvod zamítnutí (uloží se do historie)</legend>
          {[...REASONS, "__custom"].map((v) => (
            <label key={v} className="radio">
              <input type="radio" name="pv-reason" checked={reason === v} onChange={() => setReason(v)} />
              <span>{v === "__custom" ? "Vlastní důvod" : v}</span>
            </label>
          ))}
          {reason === "__custom" && (
            <textarea rows={3} value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={500} placeholder="Napište důvod" autoFocus />
          )}
          <p className="muted">E-mail hostovi se zatím neodesílá, kontaktujte ho telefonicky.</p>
          {error && (
            <p className="alert alert--error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </Modal>
    </>
  );
}

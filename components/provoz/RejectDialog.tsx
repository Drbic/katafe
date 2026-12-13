"use client";

import { useState } from "react";
import { rejectAction } from "@/app/actions/reservations";
import { Modal, formatDateCz } from "@/components/admin/ui";
import { timeRange, type ReservationDTO } from "@/lib/reservation-types";

type Props = {
  r: ReservationDTO;
  onClose: () => void;
  /** Po úspěšném zamítnutí. */
  onDone: () => void;
};

/**
 * Zamítnutí žádosti: obsluha může hostovi napsat zprávu, která se mu pošle e-mailem,
 * nebo zamítnout bez e-mailu (když už s hostem mluvila po telefonu).
 */
export default function RejectDialog(props: Props) {
  // Okno se vytváří až při otevření, takže začíná vždy s prázdnou zprávou.
  return <RejectInner key={props.r.id} {...props} />;
}

function RejectInner({ r, onClose, onDone }: Props) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<null | "email" | "silent">(null);
  const [error, setError] = useState<string | null>(null);
  const hasEmail = Boolean(r.email);

  async function reject(sendEmail: boolean) {
    if (sendEmail && message.trim().length < 3) return setError("Napište hostovi krátkou zprávu, odešle se mu e-mailem.");
    setBusy(sendEmail ? "email" : "silent");
    setError(null);
    const res = await rejectAction(r.id, message, sendEmail);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Zamítnout – ${r.guestName}`}
      size="md"
      busy={busy !== null}
      footer={
        <div className="rj__actions">
          <button className="rd__btn" onClick={() => reject(false)} disabled={busy !== null}>
            {busy === "silent" ? "Chvíli strpení…" : "Zamítnout bez e-mailu"}
          </button>
          <button className="rd__btn rd__btn--reject" onClick={() => reject(true)} disabled={busy !== null || !hasEmail}>
            {busy === "email" ? "Chvíli strpení…" : "Zamítnout a poslat e-mail"}
          </button>
        </div>
      }
    >
      <div className="rj">
        <p className="rj__what">
          {formatDateCz(r.date)} · {timeRange(r.startMin, r.endMin)} · {r.partySize} os.
        </p>
        <label className="field">
          <span>Zpráva pro hosta</span>
          <textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={1000}
            placeholder="Např. Omlouváme se, v tu dobu máme plno. Zkuste prosím jiný čas."
            autoFocus
          />
        </label>
        <p className="rj__hint">
          {hasEmail ? (
            <>
              Zpráva se pošle na <strong>{r.email}</strong> (e-maily se zatím jen ukládají a začnou odcházet, až je napojíme).
              Pokud jste s hostem mluvili po telefonu, stačí <strong>Zamítnout bez e-mailu</strong>.
            </>
          ) : (
            <>Host nemá e-mail. Kontaktujte ho telefonicky a zamítněte bez e-mailu.</>
          )}
        </p>
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicAnnouncement } from "@/lib/data/hours";

/** Oznámení z administrace: lišta nahoře a/nebo vyskakovací okno. Po konci platnosti zmizí samo. */
export default function Announcements({ items }: { items: PublicAnnouncement[] }) {
  const [now, setNow] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setNow(Date.now());
      try {
        setDismissed(JSON.parse(sessionStorage.getItem("katafe-dismissed") ?? "[]"));
      } catch {
        /* sessionStorage nemusí být dostupné */
      }
    }, 0);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(id);
      clearInterval(tick);
    };
  }, []);

  const live = items.filter((a) => now === null || new Date(a.validTo).getTime() > now);
  const banners = live.filter((a) => a.displayType === "banner");
  const modal = live.find((a) => a.displayType === "modal" && !dismissed.includes(a.id));

  useEffect(() => {
    const el = dialog.current;
    if (modal && el && !el.open && now !== null) el.showModal();
  }, [modal, now]);

  function dismiss(id: string) {
    const next = [...dismissed, id];
    setDismissed(next);
    try {
      sessionStorage.setItem("katafe-dismissed", JSON.stringify(next));
    } catch {
      /* ignorováno */
    }
    dialog.current?.close();
  }

  return (
    <>
      {banners.length > 0 && (
        <div className="notice" role="region" aria-label="Oznámení">
          {banners.map((a) => (
            <p key={a.id} className="notice__item">
              <strong>{a.title}</strong>
              {a.body ? <span> {a.body}</span> : null}
            </p>
          ))}
        </div>
      )}
      {modal && (
        <dialog ref={dialog} className="notice-modal" aria-labelledby="notice-title" onClose={() => dismiss(modal.id)}>
          <div className="notice-modal__panel">
            <h2 id="notice-title" className="notice-modal__title">
              {modal.title}
            </h2>
            {modal.body && <p>{modal.body}</p>}
            <button type="button" className="btn-cta" onClick={() => dismiss(modal.id)}>
              Rozumím
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}

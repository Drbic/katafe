"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicAnnouncement } from "@/lib/data/hours";

/** Oznámení z administrace: vyskakovací okno (případně s obrázkem). Po konci platnosti zmizí samo. */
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

  // Víc oznámení se ukazuje po jednom; po zavření přijde další.
  const current = now === null ? undefined : items.find((a) => new Date(a.validTo).getTime() > now && !dismissed.includes(a.id));

  useEffect(() => {
    const el = dialog.current;
    if (current && el && !el.open) el.showModal();
  }, [current]);

  function dismiss(id: string) {
    setDismissed((cur) => {
      if (cur.includes(id)) return cur;
      const next = [...cur, id];
      try {
        sessionStorage.setItem("katafe-dismissed", JSON.stringify(next));
      } catch {
        /* ignorováno */
      }
      return next;
    });
  }

  if (!current) return null;
  return (
    // key: každé oznámení má vlastní okno, aby zavření jednoho nezavřelo i další
    <dialog key={current.id} ref={dialog} className="notice-modal" aria-labelledby="notice-title" onClose={() => dismiss(current.id)} onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}>
      <div className="notice-modal__panel">
        {current.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="notice-modal__image" src={current.imageUrl} alt="" />
        )}
        <div className="notice-modal__head">
          <h2 id="notice-title" className="notice-modal__title">
            {current.title}
          </h2>
          <button type="button" className="notice-modal__close" onClick={() => dismiss(current.id)} aria-label="Zavřít oznámení">
            ✕
          </button>
        </div>
        {current.body && <p>{current.body}</p>}
      </div>
    </dialog>
  );
}

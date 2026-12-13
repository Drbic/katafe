"use client";

import { addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { cs } from "date-fns/locale";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { hhmm } from "@/lib/time";
import { STATUS_LABEL, type Status } from "@/lib/reservation-types";

// ---------- ikony (tmavé, kontrastní) ----------
export function CalendarIcon() {
  return (
    <svg className="ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}
export function ClockIcon() {
  return (
    <svg className="ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

// ---------- pomůcky pro datum (sdílené se serverem v lib/format.ts) ----------
export { dateToIso, formatDateCz, formatDateLong, isoToDate } from "@/lib/format";
import { dateToIso, formatDateCz, formatDateLong, isoToDate } from "@/lib/format";

// ---------- Modal ----------
type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg";
  busy?: boolean;
};

export function Modal({ open, onClose, title, children, footer, size = "md", busy }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={`modal modal--${size}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current && !busy) onClose();
      }}
    >
      <div className="modal__panel">
        <header className="modal__head">
          <h2 id={titleId} className="modal__title">
            {title}
          </h2>
          <button className="btn btn--ghost btn--icon" onClick={onClose} disabled={busy} aria-label="Zavřít">
            ✕
          </button>
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

// ---------- potvrzení ----------
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  danger,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  text: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      busy={busy}
      footer={
        <>
          <button className="btn btn--ghost btn--lg" onClick={onClose} disabled={busy}>
            Ne, zpět
          </button>
          <button className={`btn btn--lg ${danger ? "btn--danger" : "btn--primary"}`} onClick={onConfirm} disabled={busy}>
            {busy ? "Chvíli strpení…" : confirmLabel}
          </button>
        </>
      }
    >
      <div className="stack">
        <p>{text}</p>
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

// ---------- stavový štítek ----------
export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge badge--${status}`}>{STATUS_LABEL[status]}</span>;
}

// ---------- DatePicker ----------
type DatePickerProps = {
  value: string;
  onChange: (iso: string) => void;
  /** Počty rezervací po dnech (tečka v kalendáři). */
  marks?: Record<string, number>;
  /** Zavolá se při změně zobrazeného měsíce (pro načtení teček). */
  onMonthChange?: (from: string, to: string) => void;
  label?: string;
  min?: string;
  id?: string;
  align?: "left" | "right";
  allowClear?: boolean;
  placeholder?: string;
};

export function DatePicker({ value, onChange, marks, onMonthChange, label, min, id, align = "left", allowClear, placeholder }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(value ? isoToDate(value) : new Date()));
  const wrap = useRef<HTMLDivElement>(null);
  /** Uvnitř okna (dialogu) se kalendář umístí přes obrazovku, aby ho okno neořízlo. */
  const [popStyle, setPopStyle] = useState<React.CSSProperties | undefined>(undefined);

  const notify = useCallback(
    (m: Date) => {
      if (!onMonthChange) return;
      const gridStart = startOfWeek(m, { weekStartsOn: 1 });
      onMonthChange(dateToIso(gridStart), dateToIso(addDays(gridStart, 41)));
    },
    [onMonthChange],
  );

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      const m = startOfMonth(value ? isoToDate(value) : new Date());
      setMonth(m);
      notify(m);
      const el = wrap.current;
      if (el?.closest("dialog")) {
        const btn = el.getBoundingClientRect();
        const width = 330;
        const height = 400;
        const left = Math.max(8, Math.min(align === "right" ? btn.right - width : btn.left, window.innerWidth - width - 8));
        const below = window.innerHeight - btn.bottom;
        // pod polem, když se tam vejde; jinak nad ním
        setPopStyle(
          below >= height || below >= btn.top
            ? { position: "fixed", left, right: "auto", top: btn.bottom + 6 }
            : { position: "fixed", left, right: "auto", top: "auto", bottom: window.innerHeight - btn.top + 6 },
        );
      } else setPopStyle(undefined);
    }
    setOpen((v) => !v);
  }
  function go(delta: number) {
    const m = addMonths(month, delta);
    setMonth(m);
    notify(m);
  }

  const gridStart = startOfWeek(month, { weekStartsOn: 1 });
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const todayIso = dateToIso(new Date());

  return (
    <div className="dp" ref={wrap}>
      <button type="button" id={id} className="dp__btn" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={label}>
        <CalendarIcon />
        <span>{value ? formatDateCz(value) : placeholder ?? "Vyberte datum"}</span>
      </button>
      {open && (
        <div className={`dp__pop dp__pop--${align}`} style={popStyle} role="dialog" aria-label="Kalendář">
          <div className="dp__nav">
            <button type="button" className="btn btn--ghost btn--icon" onClick={() => go(-1)} aria-label="Předchozí měsíc">
              ‹
            </button>
            <strong>{format(month, "LLLL yyyy", { locale: cs })}</strong>
            <button type="button" className="btn btn--ghost btn--icon" onClick={() => go(1)} aria-label="Další měsíc">
              ›
            </button>
          </div>
          <div className="dp__grid dp__grid--head" aria-hidden>
            {["Po", "Út", "St", "Čt", "Pá", "So", "Ne"].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="dp__grid">
            {days.map((d) => {
              const iso = dateToIso(d);
              const count = marks?.[iso] ?? 0;
              const disabled = Boolean(min && iso < min);
              return (
                <button
                  type="button"
                  key={iso}
                  disabled={disabled}
                  className={`dp__day ${isSameMonth(d, month) ? "" : "is-out"} ${iso === value ? "is-selected" : ""} ${iso === todayIso ? "is-today" : ""}`}
                  onClick={() => {
                    onChange(iso);
                    setOpen(false);
                  }}
                  aria-label={`${formatDateLong(iso)}${count ? `, rezervací: ${count}` : ""}`}
                  aria-pressed={iso === value}
                >
                  {format(d, "d")}
                  {count > 0 && <i className="dp__dot" />}
                </button>
              );
            })}
          </div>
          <div className="dp__foot">
            <button type="button" className="btn btn--ghost" onClick={() => { onChange(todayIso); setOpen(false); }}>
              Dnes
            </button>
            {allowClear && value && (
              <button type="button" className="btn btn--ghost" onClick={() => { onChange(""); setOpen(false); }}>
                Zrušit výběr
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- TimeSelect ----------
export function TimeSelect({
  value,
  onChange,
  from = 360,
  to = 1440,
  step = 15,
  id,
  label,
  disabled,
  allowEmpty,
}: {
  value: number | null;
  onChange: (min: number | null) => void;
  from?: number;
  to?: number;
  step?: number;
  id?: string;
  label?: string;
  disabled?: boolean;
  allowEmpty?: boolean;
}) {
  const options: number[] = [];
  for (let t = from; t <= to; t += step) options.push(t);
  if (value !== null && !options.includes(value)) options.push(value);
  options.sort((a, b) => a - b);
  return (
    <span className="ts">
      <ClockIcon />
      <select id={id} aria-label={label} disabled={disabled} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}>
        {allowEmpty && <option value="">—</option>}
        {options.map((t) => (
          <option key={t} value={t}>
            {hhmm(t)}
          </option>
        ))}
      </select>
    </span>
  );
}

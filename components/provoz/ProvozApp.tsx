"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { logoutAction } from "@/app/actions/auth";
import { approveAction, saveReservationAction, searchAction } from "@/app/actions/reservations";
import DaySwitcher from "@/components/admin/DaySwitcher";
import ReservationForm, { type DraftInput } from "@/components/admin/ReservationForm";
import { StatusBadge, formatDateCz } from "@/components/admin/ui";
import type { FloorZone } from "@/lib/data/floor";
import {
  DEFAULT_DURATION,
  STATUS_LABEL,
  durationLabel,
  staffNoteWithoutMarker,
  timeRange,
  type ReservationDTO,
  type ReservationInput,
} from "@/lib/reservation-types";
import { hhmm } from "@/lib/time";
import { BellIcon, SearchIcon, ZoneIcon } from "./icons";
import PendingPanel from "./PendingPanel";
import ReservationDetail from "./ReservationDetail";
import {
  HOLDS_TABLE,
  ROW_PX,
  SLOT_MIN,
  SNAP_MIN,
  computeAxis,
  daypartOf,
  effectiveTableIds,
  isNoopDraft,
  matchesQuery,
  personsLabel,
  slotCount,
  snapMin,
  yOf,
  type Draft,
  type Drafts,
} from "./util";

type Props = {
  user: { name: string; role: "admin" | "staff" };
  date: string;
  today: string;
  nowMin: number;
  generatedAt: string;
  floor: FloorZone[];
  reservations: ReservationDTO[];
  pending: ReservationDTO[];
  day: { closed: boolean; blocks: { from: number; to: number }[]; note: string | null };
};

/** Jeden blok v kalendáři = rezervace v jednom stole (už s neuloženým návrhem změn). */
type Block = { r: ReservationDTO; origTableId: string; tableId: string; start: number; end: number };

/** Rozdělané gesto: tažení rezervace jinam, změna její délky za okraj, nebo označení volného času tažením. */
type Gesture =
  | { kind: "move"; resId: string; origTableId: string; name: string; tableId: string | null; start: number; end: number; ok: boolean; changed: boolean }
  | { kind: "resize"; resId: string; edge: "top" | "bottom"; start: number; end: number; ok: boolean; changed: boolean }
  | { kind: "select"; tableId: string; start: number; end: number; ok: boolean };

/** Rezervace, ke které se právě vybírá stůl v kalendáři (žádost ke schválení, nebo nově zakládaná). */
type Target = { name: string; partySize: number; date: string; startMin: number; endMin: number };

const EXTRA_LANE = "__extra";

function FullscreenIcon({ exit }: { exit: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {exit ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
    </svg>
  );
}

export default function ProvozApp({ user, date, today, nowMin, generatedAt, floor, reservations, pending, day }: Props) {
  const router = useRouter();
  const admin = user.role === "admin";

  const [zoneId, setZoneId] = useState(floor[0]?.id ?? "");
  const zone = floor.find((z) => z.id === zoneId) ?? floor[0];
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<{ q: string; items: ReservationDTO[] } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<null | { preset: { startMin: number; durationMin?: number; tableIds: string[] } | null; draft?: DraftInput | null }>(null);
  /** Označený čas v kalendáři; zůstává vidět, dokud je otevřený formulář nové rezervace. */
  const [selection, setSelection] = useState<null | { tableId: string; start: number; end: number }>(null);
  const [showPending, setShowPending] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => new Set(pending.map((p) => p.id)));
  const [placingId, setPlacingId] = useState<string | null>(null);
  /** Nová rezervace, která čeká na výběr stolu v kalendáři. */
  const [creating, setCreating] = useState<null | { input: DraftInput }>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [extra, setExtra] = useState(false);
  const [staged, setStaged] = useState<{ date: string; map: Drafts }>({ date, map: {} });
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const gestureActive = useRef(false);
  const busyRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const drafts: Drafts = useMemo(() => (staged.date === date ? staged.map : {}), [staged, date]);
  const draftCount = Object.keys(drafts).length;

  // ---------- odvozená data ----------
  const live = useMemo(() => reservations.filter((r) => r.status === "confirmed" || r.status === "seated" || r.status === "completed"), [reservations]);
  const tablesById = useMemo(() => new Map(floor.flatMap((z) => z.tables.map((t) => [t.id, { ...t, zoneName: z.name }] as const))), [floor]);
  const placing = pending.find((p) => p.id === placingId) ?? null;

  const target: Target | null = placing
    ? { name: placing.guestName, partySize: placing.partySize, date: placing.date, startMin: placing.startMin, endMin: placing.endMin }
    : creating
      ? {
          name: creating.input.guestName,
          partySize: creating.input.partySize,
          date: creating.input.date,
          startMin: creating.input.startMin,
          endMin: creating.input.startMin + creating.input.durationMin,
        }
      : null;
  const targetHere = target !== null && target.date === date;
  const tStart = target?.startMin;
  const tEnd = target?.endMin;

  const axis = useMemo(
    () => computeAxis(day, [...live, ...(targetHere && tStart !== undefined && tEnd !== undefined ? [{ startMin: tStart, endMin: tEnd }] : [])]),
    [day, live, targetHere, tStart, tEnd],
  );
  const rows = slotCount(axis);

  const blocks: Block[] = useMemo(
    () =>
      live.flatMap((r) => {
        const d = drafts[r.id];
        return r.tables.map((t) => ({
          r,
          origTableId: t.id,
          tableId: d?.moves[t.id] ?? t.id,
          start: d?.startMin ?? r.startMin,
          end: d?.endMin ?? r.endMin,
        }));
      }),
    [live, drafts],
  );

  function isFree(tableId: string, start: number, end: number, ignoreResId: string | null): boolean {
    return !blocks.some(
      (b) => HOLDS_TABLE(b.r.status) && b.tableId === tableId && b.r.id !== ignoreResId && b.start < end && b.end > start,
    );
  }

  const extraBlocks = zone ? live.filter((r) => r.extraTable && r.extraZoneId === zone.id && r.tables.length === 0) : [];

  const searching = q.trim().length >= 2;
  const lookup = [...reservations, ...pending, ...(remote?.items ?? [])];
  const selected = selectedId ? lookup.find((r) => r.id === selectedId) ?? null : null;
  const zoneCount = (z: FloorZone) =>
    new Set(live.filter((r) => HOLDS_TABLE(r.status) && r.tables.some((t) => z.tables.some((zt) => zt.id === t.id))).map((r) => r.id)).size;

  const fresh = pending.filter((p) => !seen.has(p.id));

  /** Rezervace, jejíž čas už skončil (zobrazí se šedě). */
  const isPastRes = (d: string, endMin: number) => d < today || (d === today && endMin <= nowMin);

  // Rezervace, které v kalendáři zobrazeného dne nejsou vidět (jiné dny, čekající žádosti), se nabízejí v seznamu.
  const onGrid = new Set(live.map((r) => r.id));
  const hitsOnGrid = searching ? live.filter((r) => matchesQuery(r, q)).length : 0;
  const otherResults = remote && remote.q === q.trim() ? remote.items.filter((r) => !onGrid.has(r.id)) : null;

  // ---------- průběžné obnovování ----------
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden || gestureActive.current || busyRef.current) return;
      router.refresh();
    }, 15000);
    return () => clearInterval(id);
  }, [router]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Při otevření dne se kalendář posune na aktuální čas (dnes), na vybíranou rezervaci, nebo na první rezervaci.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const at = target ? target.startMin : date === today ? nowMin : (live[0]?.startMin ?? axis.from);
    el.scrollTop = Math.max(0, yOf(Math.max(axis.from, at - 60), axis));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  function scrollToMin(min: number) {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: Math.max(0, yOf(Math.max(axis.from, min - 60), axis)), behavior: "smooth" });
  }

  // Hledání napříč dny (kromě okamžitého ztlumení rezervací v zobrazeném dni).
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await searchAction(text);
      if (!cancelled && res.ok) setRemote({ q: text, items: res.results });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  // Při tažení se nesmí posouvat stránka (dotyk).
  useEffect(() => {
    const block = (e: TouchEvent) => {
      if (gestureActive.current) e.preventDefault();
    };
    window.addEventListener("touchmove", block, { passive: false });
    return () => window.removeEventListener("touchmove", block);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* prohlížeč celou obrazovku nepovolil */
    }
  }

  const goToDay = (d: string) => router.push(d === today ? "/admin/provoz" : `/admin/provoz?den=${d}`);

  // ---------- výběr stolu v kalendáři: schvalování žádosti, nová rezervace ----------
  function resetPicks() {
    setPicked([]);
    setExtra(false);
  }

  function startPlacing(r: ReservationDTO) {
    setCreating(null);
    setPlacingId(r.id);
    resetPicks();
    setShowPending(false);
    setSelectedId(null);
    setNotice(null);
    setInfo(null);
    setSeen(new Set(pending.map((p) => p.id)));
    if (r.date !== date) goToDay(r.date);
    else scrollToMin(r.startMin);
  }

  /** Nová rezervace z formuláře bez stolu: stůl se vybere v kalendáři. */
  function startCreating(input: DraftInput) {
    setForm(null);
    setSelection(null);
    setPlacingId(null);
    setCreating({ input });
    resetPicks();
    setNotice(null);
    setInfo(null);
    if (input.date !== date) goToDay(input.date);
    else scrollToMin(input.startMin);
  }

  function stopSelecting() {
    setPlacingId(null);
    setCreating(null);
    resetPicks();
  }

  const pickedCapacity = picked.reduce((s, id) => s + (tablesById.get(id)?.capacity ?? 0), 0);

  async function confirmTarget() {
    if (!target || !zone) return;
    if (picked.length === 0 && !extra) return setNotice("Klepněte na volný stůl, ke kterému hosty posadíte.");
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    const sel = { tableIds: picked, extraTable: extra, extraZoneId: extra ? zone.id : null };
    let res: { ok: boolean; error?: string };
    if (placing) {
      res = await approveAction(placing.id, sel);
    } else if (creating) {
      const input: ReservationInput = { ...creating.input, ...sel };
      res = await saveReservationAction(null, input);
    } else {
      res = { ok: false, error: "Nic k uložení." };
    }
    busyRef.current = false;
    setBusy(false);
    if (!res.ok) return setNotice(res.error ?? "Nepovedlo se.");
    stopSelecting();
    router.refresh();
  }

  // ---------- gesta v kalendáři: tažení, změna délky, označení času ----------
  const gesturesAllowed = !target && !busy;

  /** Zapíše změnu do návrhu (uloží se až tlačítkem dole). */
  function stage(r: ReservationDTO, start: number, end: number, move?: { from: string; to: string }) {
    setStaged((cur) => {
      const base = cur.date === date ? cur.map : {};
      const d0: Draft = base[r.id] ?? { startMin: r.startMin, endMin: r.endMin, moves: {} };
      const next: Draft = { startMin: start, endMin: end, moves: move ? { ...d0.moves, [move.from]: move.to } : d0.moves };
      const map = { ...base };
      if (isNoopDraft(r, next)) delete map[r.id];
      else map[r.id] = next;
      return { date, map };
    });
    setNotice(null);
  }

  /** Horní okraj sloupců stolů (všechny sloupce začínají ve stejné výšce). */
  const colTop = () => document.querySelector<HTMLElement>(".pv-scroll [data-col]")?.getBoundingClientRect().top ?? 0;
  const minuteAt = (clientY: number) => axis.from + ((clientY - colTop()) / ROW_PX) * SLOT_MIN;
  const columnAt = (x: number, y: number): string | null => {
    for (const el of document.elementsFromPoint(x, y)) {
      const col = (el as HTMLElement).closest?.("[data-col]") as HTMLElement | null;
      if (col) return col.dataset.col ?? null;
    }
    return null;
  };

  /** U okraje kalendáře se při tažení sám posouvá. */
  function autoScroll(y: number) {
    const el = scrollRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const edge = 70;
    if (y < rect.top + edge) el.scrollTop -= Math.min(7, (rect.top + edge - y) / 8 + 1);
    else if (y > rect.bottom - edge) el.scrollTop += Math.min(7, (y - (rect.bottom - edge)) / 8 + 1);
  }

  function onBlockPointerDown(e: React.PointerEvent, b: Block) {
    if (!gesturesAllowed || !HOLDS_TABLE(b.r.status)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const { r } = b;
    const draft = drafts[r.id];
    const { clientX: sx, clientY: sy, pointerType } = e;
    const length = b.end - b.start;
    const grab = minuteAt(sy) - b.start; // kde v rezervaci jsme ji chytili
    const mine = r.tables.map((t) => draft?.moves[t.id] ?? t.id);
    const currentTable = draft?.moves[b.origTableId] ?? b.origTableId;
    let started = false;
    let timer: number | undefined;
    let ticker: number | undefined;
    let last = { x: sx, y: sy };

    const evaluate = (x: number, y: number): Gesture & { kind: "move" } => {
      const start = Math.min(Math.max(snapMin(minuteAt(y) - grab), axis.from), Math.max(axis.from, axis.to - length));
      const end = start + length;
      const over = columnAt(x, y);
      const changed = over !== null && over !== EXTRA_LANE && (over !== currentTable || start !== b.start);
      let ok = false;
      if (over && over !== EXTRA_LANE) {
        const tables = mine.map((t) => (t === currentTable ? over : t));
        ok = changed && new Set(tables).size === tables.length && tables.every((t) => isFree(t, start, end, r.id));
      }
      return { kind: "move", resId: r.id, origTableId: b.origTableId, name: r.guestName, tableId: over, start, end, ok, changed };
    };
    const begin = () => {
      started = true;
      gestureActive.current = true;
      document.body.classList.add("pv-dragging");
      setGesture(evaluate(last.x, last.y));
      ticker = window.setInterval(() => {
        autoScroll(last.y);
        setGesture(evaluate(last.x, last.y));
      }, 40);
    };
    const cleanup = () => {
      if (timer) window.clearTimeout(timer);
      if (ticker) window.clearInterval(ticker);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.body.classList.remove("pv-dragging");
      gestureActive.current = false;
    };
    function move(ev: PointerEvent) {
      last = { x: ev.clientX, y: ev.clientY };
      if (!started) {
        const dist = Math.hypot(ev.clientX - sx, ev.clientY - sy);
        if (pointerType === "mouse" && dist > 6) begin();
        else if (pointerType !== "mouse" && dist > 10) cleanup(); // prst posouvá kalendář, netáhne rezervaci
        return;
      }
      ev.preventDefault();
      setGesture(evaluate(ev.clientX, ev.clientY));
    }
    function up(ev: PointerEvent) {
      const wasStarted = started;
      cleanup();
      if (!wasStarted) return setSelectedId(r.id);
      const result = evaluate(ev.clientX, ev.clientY);
      setGesture(null);
      if (result.ok && result.tableId) stage(r, result.start, result.end, { from: b.origTableId, to: result.tableId });
      else if (result.changed) setNotice("Tam to nejde, stůl je v tu dobu obsazený.");
    }
    function cancel() {
      cleanup();
      setGesture(null);
    }
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    if (pointerType !== "mouse") timer = window.setTimeout(begin, 350);
  }

  function onGripPointerDown(e: React.PointerEvent, b: Block, edge: "top" | "bottom") {
    e.stopPropagation();
    if (!gesturesAllowed || !HOLDS_TABLE(b.r.status)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const { r } = b;
    const tables = effectiveTableIds(r, drafts[r.id]);
    const edgeMin = edge === "bottom" ? b.end : b.start;
    const offset = edgeMin - minuteAt(e.clientY);
    const sy = e.clientY;
    let started = false;
    let ticker: number | undefined;
    let last = e.clientY;

    const evaluate = (y: number): Gesture & { kind: "resize" } => {
      const m = snapMin(minuteAt(y) + offset);
      let start = b.start;
      let end = b.end;
      if (edge === "bottom") end = Math.min(axis.to, Math.max(m, b.start + SNAP_MIN));
      else start = Math.max(axis.from, Math.min(m, b.end - SNAP_MIN));
      const changed = start !== b.start || end !== b.end;
      const ok = changed && tables.every((t) => isFree(t, start, end, r.id));
      return { kind: "resize", resId: r.id, edge, start, end, ok, changed };
    };
    const begin = () => {
      started = true;
      gestureActive.current = true;
      document.body.classList.add("pv-resizing");
      ticker = window.setInterval(() => {
        autoScroll(last);
        setGesture(evaluate(last));
      }, 40);
    };
    const cleanup = () => {
      if (ticker) window.clearInterval(ticker);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.body.classList.remove("pv-resizing");
      gestureActive.current = false;
    };
    function move(ev: PointerEvent) {
      last = ev.clientY;
      if (!started && Math.abs(ev.clientY - sy) > 3) begin();
      if (started) {
        ev.preventDefault();
        setGesture(evaluate(ev.clientY));
      }
    }
    function up(ev: PointerEvent) {
      const wasStarted = started;
      cleanup();
      setGesture(null);
      if (!wasStarted) return;
      const result = evaluate(ev.clientY);
      if (result.ok) stage(r, result.start, result.end);
      else if (result.changed) setNotice("Takhle dlouho to nejde, stůl je pak obsazený jinou rezervací.");
    }
    function cancel() {
      cleanup();
      setGesture(null);
    }
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }

  /** Dokončené označení času ve sloupci stolu: otevře formulář nové rezervace, nebo upraví čas rozpracované. */
  function finishSelection(tableId: string, start: number, end: number) {
    if (creating) {
      setCreating({ input: { ...creating.input, date, startMin: start, durationMin: end - start } });
      setPicked([tableId]);
      setNotice(null);
      return;
    }
    setSelection({ tableId, start, end });
    setForm({ preset: { startMin: start, durationMin: end - start, tableIds: [tableId] } });
  }

  /** Označení volného času tažením ve sloupci stolu (nebo jednoduché klepnutí = výchozí délka). */
  function onColumnPointerDown(e: React.PointerEvent, tableId: string) {
    if (e.target !== e.currentTarget || busy || placing) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const { clientX: sx, clientY: sy, pointerType } = e;
    const anchor = Math.floor(minuteAt(sy) / SNAP_MIN) * SNAP_MIN;
    let started = false;
    let timer: number | undefined;
    let ticker: number | undefined;
    let last = sy;

    const evaluate = (y: number): Gesture & { kind: "select" } => {
      const m = minuteAt(y);
      let start: number;
      let end: number;
      if (m >= anchor + SNAP_MIN) {
        start = anchor;
        end = Math.ceil(m / SNAP_MIN) * SNAP_MIN;
      } else if (m < anchor) {
        start = Math.floor(m / SNAP_MIN) * SNAP_MIN;
        end = anchor + SNAP_MIN;
      } else {
        start = anchor;
        end = anchor + SNAP_MIN;
      }
      start = Math.max(start, axis.from);
      end = Math.min(end, axis.to);
      return { kind: "select", tableId, start, end, ok: end - start >= SNAP_MIN && isFree(tableId, start, end, null) };
    };
    const begin = () => {
      started = true;
      gestureActive.current = true;
      document.body.classList.add("pv-selecting");
      setGesture(evaluate(last));
      ticker = window.setInterval(() => {
        autoScroll(last);
        setGesture(evaluate(last));
      }, 40);
    };
    const cleanup = () => {
      if (timer) window.clearTimeout(timer);
      if (ticker) window.clearInterval(ticker);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.body.classList.remove("pv-selecting");
      gestureActive.current = false;
    };
    function move(ev: PointerEvent) {
      last = ev.clientY;
      if (!started) {
        const dist = Math.hypot(ev.clientX - sx, ev.clientY - sy);
        if (pointerType === "mouse" && dist > 6) begin();
        else if (pointerType !== "mouse" && dist > 10) cleanup(); // prst posouvá kalendář
        return;
      }
      ev.preventDefault();
      setGesture(evaluate(ev.clientY));
    }
    function up(ev: PointerEvent) {
      const wasStarted = started;
      cleanup();
      if (wasStarted) {
        const result = evaluate(ev.clientY);
        setGesture(null);
        if (result.ok) finishSelection(tableId, result.start, result.end);
        else setNotice("Tady už je jiná rezervace, označte volný čas.");
        return;
      }
      // Jednoduché klepnutí: začátek na půlhodině, výchozí délka, zkrácená před další rezervací.
      const start = Math.floor(minuteAt(sy) / SLOT_MIN) * SLOT_MIN;
      const nextStart = Math.min(
        ...blocks.filter((b) => HOLDS_TABLE(b.r.status) && b.tableId === tableId && b.end > start).map((b) => b.start),
        Infinity,
      );
      const end = Math.min(start + DEFAULT_DURATION, nextStart, axis.to);
      if (end - start < SNAP_MIN) return setNotice("Tady už je jiná rezervace, označte volný čas.");
      finishSelection(tableId, start, end);
    }
    function cancel() {
      cleanup();
      setGesture(null);
    }
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    if (pointerType !== "mouse") timer = window.setTimeout(begin, 350);
  }

  async function saveDrafts() {
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    let remaining = Object.keys(drafts);
    let lastError = "";
    // Dvě rezervace si mohou stoly vyměnit; co se napoprvé nepovede, zkusí se znovu po těch ostatních.
    for (let pass = 0; pass < 3 && remaining.length > 0; pass++) {
      const next: string[] = [];
      for (const id of remaining) {
        const r = reservations.find((x) => x.id === id);
        const d = drafts[id];
        if (!r || !d) continue;
        const input: ReservationInput = {
          guestName: r.guestName,
          phone: r.phone,
          email: r.email,
          partySize: r.partySize,
          date: r.date,
          startMin: d.startMin,
          durationMin: d.endMin - d.startMin,
          guestNote: r.guestNote,
          staffNote: r.staffNote,
          tableIds: effectiveTableIds(r, d),
          extraTable: r.extraTable,
          extraZoneId: r.extraZoneId,
        };
        const res = await saveReservationAction(id, input);
        if (!res.ok) {
          next.push(id);
          lastError = `${r.guestName}: ${res.error}`;
        }
      }
      if (next.length === remaining.length) break;
      remaining = next;
    }
    busyRef.current = false;
    setBusy(false);
    setStaged((cur) => ({ date: cur.date, map: Object.fromEntries(Object.entries(cur.map).filter(([id]) => remaining.includes(id))) }));
    setNotice(remaining.length ? lastError || "Některé změny se nepodařilo uložit." : null);
    router.refresh();
  }

  // ---------- vykreslení ----------
  function renderBlock(b: Block, lane?: boolean) {
    const { r } = b;
    const resizing = gesture?.kind === "resize" && gesture.resId === r.id ? gesture : null;
    const moving = gesture?.kind === "move" && gesture.resId === r.id && gesture.origTableId === b.origTableId;
    const start = resizing?.start ?? b.start;
    const end = resizing?.end ?? b.end;
    const changed = Boolean(drafts[r.id]);
    const dim = searching && !matchesQuery(r, q);
    const hit = searching && matchesQuery(r, q);
    const height = ((end - start) / SLOT_MIN) * ROW_PX - 4;
    const hasNote = Boolean(r.guestNote.trim() || staffNoteWithoutMarker(r.staffNote));
    const past = isPastRes(r.date, end);
    const draggable = HOLDS_TABLE(r.status) && !target && !lane && !past;
    // Při výběru stolu: rezervace mimo vybraný čas ustoupí, ty, které ho zabírají, jsou zvýrazněné.
    const overlapsTarget = targetHere && target ? start < target.endMin && end > target.startMin : null;
    return (
      <div
        key={`${r.id}:${b.origTableId}`}
        role="button"
        tabIndex={0}
        className={[
          "pv-blk",
          `pv-blk--${r.status}`,
          `pv-blk--dp-${daypartOf(start)}`,
          past ? "is-past" : "",
          height >= 84 ? "pv-blk--tall" : "",
          height < 40 ? "pv-blk--tiny" : "",
          hasNote ? "has-note" : "",
          changed ? "is-moved" : "",
          dim ? "is-dim" : "",
          hit ? "is-hit" : "",
          moving ? "is-dragging" : "",
          resizing ? (resizing.ok || !resizing.changed ? "is-resizing" : "is-resizing is-bad") : "",
          draggable ? "is-draggable" : "",
          overlapsTarget === true ? "is-conflict" : overlapsTarget === false ? "is-outside" : "",
        ].join(" ")}
        style={{ top: yOf(start, axis) + 2, height }}
        onPointerDown={draggable ? (e) => onBlockPointerDown(e, b) : undefined}
        onClick={lane || !draggable ? () => setSelectedId(r.id) : undefined}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSelectedId(r.id)}
        aria-label={`${r.guestName}, ${personsLabel(r.partySize)}, ${timeRange(start, end)}, ${STATUS_LABEL[r.status]}`}
      >
        <div className="pv-blk__in">
          {changed && <span className="pv-blk__flag">neuloženo</span>}
          <span className="pv-blk__name">{r.guestName}</span>
          <span className="pv-blk__meta">
            {r.partySize} os. · {hhmm(start)}–{hhmm(end)}
          </span>
          {height >= 60 && r.extraTable && (
            <span className="pv-blk__tags">
              <i className="tag tag--extra">Přídavný stůl</i>
            </span>
          )}
          {hasNote && (
            <span className="pv-blk__noteico" title="Rezervace má poznámku" aria-label="Rezervace má poznámku">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 4h14v12l-5 5H5Z" />
                <path d="M14 21v-5h5M8.5 9h7M8.5 13h4" />
              </svg>
            </span>
          )}
        </div>
        {draggable && (
          <>
            <span className="pv-grip pv-grip--top" onPointerDown={(e) => onGripPointerDown(e, b, "top")} aria-hidden />
            <span className="pv-grip pv-grip--bottom" onPointerDown={(e) => onGripPointerDown(e, b, "bottom")} aria-hidden />
          </>
        )}
        {resizing && (
          <span className={`pv-tip pv-tip--${resizing.edge} ${resizing.ok || !resizing.changed ? "" : "is-bad"}`}>
            {hhmm(start)}–{hhmm(end)} · {durationLabel(end - start)}
          </span>
        )}
      </div>
    );
  }

  /** Náhled ve sloupci: kam se přilepí tažená rezervace, nebo co se právě označuje (a po označení zůstává vidět). */
  function previewFor(id: string): { start: number; end: number; cls: string; title: string; sub: string } | null {
    if (gesture?.kind === "move" && gesture.tableId === id) {
      return { start: gesture.start, end: gesture.end, cls: gesture.ok ? "is-ok" : gesture.changed ? "is-bad" : "is-same", title: `${hhmm(gesture.start)}–${hhmm(gesture.end)}`, sub: gesture.name };
    }
    if (gesture?.kind === "select" && gesture.tableId === id) {
      return {
        start: gesture.start,
        end: gesture.end,
        cls: gesture.ok ? "is-ok" : "is-bad",
        title: `${hhmm(gesture.start)}–${hhmm(gesture.end)}`,
        sub: `${durationLabel(gesture.end - gesture.start)}${gesture.ok ? "" : " · obsazeno"}`,
      };
    }
    if (!gesture && selection && selection.tableId === id) {
      return { start: selection.start, end: selection.end, cls: "is-ok", title: `${hhmm(selection.start)}–${hhmm(selection.end)}`, sub: "Nová rezervace" };
    }
    return null;
  }

  function renderColumn(id: string, header: React.ReactNode, items: React.ReactNode, tableId: string | null) {
    const free = tableId && targetHere && target ? isFree(tableId, target.startMin, target.endMin, null) : null;
    const isPicked = tableId ? picked.includes(tableId) : false;
    const preview = previewFor(id);
    return (
      <div className="pv-colwrap" key={id}>
        <div className="pv-colhead">{header}</div>
        <div
          className="pv-col"
          data-col={id}
          style={{ height: rows * ROW_PX }}
          // Ref se čte až v obsluze události (při tažení), ne při vykreslování.
          // eslint-disable-next-line react-hooks/refs
          onPointerDown={tableId ? (e) => onColumnPointerDown(e, tableId) : undefined}
        >
          {items}
          {preview && (
            <div
              className={`pv-preview ${preview.cls}`}
              style={{ top: yOf(preview.start, axis) + 2, height: ((preview.end - preview.start) / SLOT_MIN) * ROW_PX - 4 }}
            >
              <strong>{preview.title}</strong>
              <span>{preview.sub}</span>
            </div>
          )}
          {tableId && target && targetHere && (
            <button
              type="button"
              disabled={!free}
              className={`pv-target ${free ? "is-free" : "is-busy"} ${isPicked ? "is-picked" : ""}`}
              style={{ top: yOf(target.startMin, axis) + 2, height: ((target.endMin - target.startMin) / SLOT_MIN) * ROW_PX - 4 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setPicked((cur) => (cur.includes(tableId) ? cur.filter((x) => x !== tableId) : [...cur, tableId]))}
              aria-pressed={isPicked}
              aria-label={`Stůl ${tablesById.get(tableId)?.label ?? ""}`}
            >
              {free ? (isPicked ? "✓ Posadit sem" : "+ Volný") : "Obsazeno"}
            </button>
          )}
        </div>
      </div>
    );
  }

  const showNow = date === today && nowMin >= axis.from && nowMin <= axis.to;

  const changeLines = Object.entries(drafts).map(([id, d]) => {
    const r = reservations.find((x) => x.id === id);
    if (!r) return { id, text: "?" };
    const parts: string[] = [];
    const warnings: string[] = [];
    for (const t of r.tables) {
      const to = d.moves[t.id] ?? t.id;
      if (to !== t.id) {
        const tgt = tablesById.get(to);
        parts.push(`stůl ${t.label} → ${tgt?.label ?? "?"}`);
        if (tgt && tgt.capacity < r.partySize) warnings.push(`⚠ stůl ${tgt.label} má jen ${tgt.capacity} míst pro ${r.partySize} os.`);
      }
    }
    if (d.startMin !== r.startMin || d.endMin !== r.endMin) parts.push(`${timeRange(r.startMin, r.endMin)} → ${timeRange(d.startMin, d.endMin)}`);
    return { id, text: `${r.guestName}: ${parts.join(", ")}${warnings.length ? ` (${warnings.join(" ")})` : ""}` };
  });

  return (
    <div className="pv-app">
      <header className="pv-head">
        <div className="pv-head__left">
          <button
            className={`pv-pending ${pending.length > 0 ? "has-items" : ""} ${fresh.length > 0 ? "is-fresh" : ""}`}
            onClick={() => {
              setShowPending(true);
              setSeen(new Set(pending.map((p) => p.id)));
            }}
            aria-label={`Ke schválení: ${pending.length}`}
          >
            <BellIcon />
            <span>Ke schválení</span>
            <b>{pending.length}</b>
          </button>
        </div>
        <h1 className="pv-logo">
          {/* Nápis KATAFE (bez symbolu kola) ze souboru loga na webu. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wordmark.png" alt="KATAFE" width={1985} height={236} />
        </h1>
        <div className="pv-head__right">
          <button className="btn btn--primary btn--lg btn--hero" onClick={() => setForm({ preset: null })}>
            + Nová rezervace
          </button>
        </div>
      </header>

      <div className="pv-body">
        <nav className="pv-rail" aria-label="Sekce podniku">
          {floor.map((z) => (
            <button
              key={z.id}
              className={`pv-rail__btn ${z.id === zone?.id ? "is-active" : ""}`}
              onClick={() => setZoneId(z.id)}
              aria-pressed={z.id === zone?.id}
              title={z.name}
            >
              <ZoneIcon name={z.name} />
              <span className="sr-only">{z.name}</span>
              {zoneCount(z) > 0 && <i className="pv-rail__count">{zoneCount(z)}</i>}
            </button>
          ))}
          <div className="pv-rail__spacer" />
          <button className="pv-rail__btn pv-rail__btn--small" onClick={toggleFullscreen} aria-label="Celá obrazovka" title="Celá obrazovka">
            <FullscreenIcon exit={fullscreen} />
          </button>
          <div className="pv-account">
            <button className="pv-rail__btn pv-rail__btn--small pv-avatar" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-label="Účet" title={user.name}>
              {user.name.trim().charAt(0).toUpperCase() || "?"}
            </button>
            {menu && (
              <div className="pv-menu" role="menu">
                <p>
                  <strong>{user.name}</strong>
                  <small>{admin ? "Správce" : "Obsluha"}</small>
                </p>
                <form action={logoutAction}>
                  <button type="submit" role="menuitem">
                    Odhlásit se
                  </button>
                </form>
              </div>
            )}
          </div>
        </nav>

        <section className="pv-card" aria-label="Kalendář stolů">
          <div className="pv-bar">
            <DaySwitcher date={date} today={today} basePath="/admin/provoz">
              <div className="pv-search">
                <SearchIcon />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setQ("")}
                  placeholder="Hledat hosta podle jména nebo telefonu…"
                  autoComplete="off"
                  aria-label="Hledat hosta"
                />
                {searching && (
                  <div className="pv-search__results" role="listbox">
                    {hitsOnGrid > 0 && (
                      <p className="pv-search__hint">
                        V kalendáři svítí {hitsOnGrid === 1 ? "1 rezervace" : `${hitsOnGrid} rezervací`}, klepněte na ni pro detail.
                      </p>
                    )}
                    {otherResults !== null ? (
                      otherResults.length === 0 ? (
                        hitsOnGrid === 0 && <p className="muted">Nikdo takový nenalezen.</p>
                      ) : (
                        otherResults.map((r) => (
                          <button
                            key={r.id}
                            className="pv-search__item"
                            role="option"
                            aria-selected={false}
                            onClick={() => {
                              setSelectedId(r.id);
                              setQ("");
                              if (r.date !== date) goToDay(r.date);
                            }}
                          >
                            <strong>{r.guestName}</strong>
                            <span>
                              {formatDateCz(r.date)} · {timeRange(r.startMin, r.endMin)} · {personsLabel(r.partySize)}
                            </span>
                            <StatusBadge status={r.status} />
                          </button>
                        ))
                      )
                    ) : (
                      <p className="muted">Hledám…</p>
                    )}
                  </div>
                )}
              </div>
            </DaySwitcher>
            {(day.closed || day.note) && (
              <span className={`pv-live ${day.closed ? "is-closed" : ""}`} title={`Aktualizováno ${new Date(generatedAt).toLocaleTimeString("cs-CZ")}`}>
                {day.closed ? `Zavřeno${day.note ? ` · ${day.note}` : ""}` : day.note}
              </span>
            )}
          </div>

          {target && (
            <div className="pv-banner pv-banner--place" role="status">
              <div>
                <strong>
                  {placing ? "Posadit" : "Nová rezervace"}: {target.name || "bez jména"} · {personsLabel(target.partySize)}
                </strong>
                <span>
                  {formatDateCz(target.date)} · {timeRange(target.startMin, target.endMin)}
                  {targetHere
                    ? picked.length > 0
                      ? ` · stůl ${picked.map((id) => tablesById.get(id)?.label).join(", ")} (kapacita ${pickedCapacity})`
                      : creating
                        ? " · klepněte na volný stůl, nebo označte jiný čas tažením ve sloupci stolu"
                        : " · klepněte na volný stůl (můžete i víc)"
                    : " · přepínám na den rezervace…"}
                </span>
              </div>
              <div className="pv-banner__actions">
                {creating && (
                  <button className="btn btn--ghost" onClick={() => setForm({ preset: null, draft: creating.input })} disabled={busy}>
                    Upravit údaje
                  </button>
                )}
                <button className={`btn ${extra ? "btn--primary" : "btn--outline"}`} onClick={() => setExtra((v) => !v)} aria-pressed={extra}>
                  {extra ? "✓ Přídavný stůl" : "+ Přídavný stůl"}
                </button>
                <button className="btn btn--ghost" onClick={stopSelecting} disabled={busy}>
                  Zrušit
                </button>
                <button className="btn btn--primary btn--lg" onClick={confirmTarget} disabled={busy || !targetHere || (picked.length === 0 && !extra)}>
                  {busy ? "Ukládám…" : placing ? "Schválit a posadit" : "Vytvořit rezervaci"}
                </button>
              </div>
            </div>
          )}

          {notice && (
            <p className="pv-notice" role="alert">
              {notice}
              <button onClick={() => setNotice(null)} aria-label="Zavřít">
                ✕
              </button>
            </p>
          )}
          {info && (
            <p className="pv-notice is-info" role="status">
              {info}
              <button onClick={() => setInfo(null)} aria-label="Zavřít">
                ✕
              </button>
            </p>
          )}

          <div className="pv-calwrap">
            <div className="pv-scroll" ref={scrollRef}>
              {!zone || zone.tables.length === 0 ? (
                <p className="empty">Tato sekce zatím nemá žádné stoly. Přidá je správce v administraci.</p>
              ) : (
                <div className="pv-grid" style={{ ["--cols" as string]: zone.tables.length + (extraBlocks.length ? 1 : 0) }}>
                  <div className="pv-times">
                    <div className="pv-colhead pv-colhead--corner" />
                    <div className="pv-times__body" style={{ height: rows * ROW_PX }}>
                      {Array.from({ length: rows }, (_, i) => {
                        const min = axis.from + i * SLOT_MIN;
                        return (
                          <span key={min} className={`${min % 60 === 0 ? "is-hour" : ""} ${i === 0 ? "is-first" : ""}`} style={{ top: i * ROW_PX }}>
                            {hhmm(min)}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {zone.tables.map((t) =>
                    renderColumn(
                      t.id,
                      <>
                        <strong>{t.label}</strong>
                        <small>{t.capacity} míst</small>
                      </>,
                      blocks.filter((b) => b.tableId === t.id).map((b) => renderBlock(b)),
                      t.id,
                    ),
                  )}
                  {extraBlocks.length > 0 &&
                    renderColumn(
                      EXTRA_LANE,
                      <>
                        <strong>＋</strong>
                        <small>přídavný</small>
                      </>,
                      extraBlocks.map((r) => renderBlock({ r, origTableId: EXTRA_LANE, tableId: EXTRA_LANE, start: r.startMin, end: r.endMin }, true)),
                      null,
                    )}

                  {showNow && <div className="pv-now" style={{ top: 64 + yOf(nowMin, axis) }} aria-hidden />}
                </div>
              )}
            </div>
          </div>

                    {draftCount > 0 && (
            <div className="pv-savebar" role="status">
              <div>
                <strong>Neuložené změny ({draftCount})</strong>
                <span>{changeLines.map((l) => l.text).join(" · ")}</span>
              </div>
              <div className="pv-banner__actions">
                <button className="btn btn--ghost btn--lg" onClick={() => setStaged({ date, map: {} })} disabled={busy}>
                  Zrušit změny
                </button>
                <button className="btn btn--primary btn--lg" onClick={saveDrafts} disabled={busy}>
                  {busy ? "Ukládám…" : "Uložit změny"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {fresh.length > 0 && !showPending && (
        <div className="pv-toast" role="status">
          <BellIcon />
          <div>
            <strong>{fresh.length === 1 ? "Nová žádost o rezervaci" : `Nové žádosti: ${fresh.length}`}</strong>
            <span>
              {fresh[0].guestName} · {personsLabel(fresh[0].partySize)} · {formatDateCz(fresh[0].date)} {hhmm(fresh[0].startMin)}
            </span>
          </div>
          <button className="btn btn--primary" onClick={() => startPlacing(fresh[0])}>
            Posadit
          </button>
          <button className="btn btn--ghost btn--icon" onClick={() => setSeen(new Set(pending.map((p) => p.id)))} aria-label="Skrýt">
            ✕
          </button>
        </div>
      )}

      {showPending && <PendingPanel items={pending} onClose={() => setShowPending(false)} onPlace={startPlacing} />}

      {selected && (
        <ReservationDetail
          key={selected.id}
          r={selected}
          defaultDate={date}
          onClose={() => setSelectedId(null)}
          onPlace={(r) => startPlacing(r)}
        />
      )}

      <ReservationForm
        open={form !== null}
        defaultDate={date}
        isAdmin={admin}
        preset={form?.preset ?? null}
        draft={form?.draft ?? null}
        onContinue={startCreating}
        onClose={() => {
          setForm(null);
          setSelection(null);
        }}
        onSaved={() => {
          setForm(null);
          setSelection(null);
          router.refresh();
        }}
      />
    </div>
  );
}

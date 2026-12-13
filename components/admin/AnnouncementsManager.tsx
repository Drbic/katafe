"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAnnouncementAction, saveAnnouncementAction, toggleAnnouncementAction } from "@/app/actions/admin";
import type { AnnouncementDTO, AnnouncementState } from "@/lib/data/announcements";
import { ConfirmDialog, DatePicker, Modal, formatDateCz } from "./ui";

const STATE_LABEL: Record<AnnouncementState, string> = {
  active: "Právě se zobrazuje",
  scheduled: "Naplánováno",
  expired: "Skončilo",
  disabled: "Vypnuto",
};

type Draft = {
  id?: string; title: string; body: string; blocksReservations: boolean; active: boolean; manual: boolean;
  fromDate: string; toDate: string;
  /** Stávající obrázek (adresa), nový (data URL), nebo null = bez obrázku. */
  preview: string | null;
  image?: { data: string } | "remove";
};

const blank = (today: string): Draft => ({
  title: "", body: "", blocksReservations: false, active: true, manual: true,
  fromDate: today, toDate: today, preview: null,
});

const toDraft = (a: AnnouncementDTO, today: string): Draft => ({
  id: a.id, title: a.title, body: a.body, blocksReservations: a.blocksReservations, active: a.active, manual: a.manual,
  fromDate: a.manual ? today : a.fromDate,
  toDate: a.manual ? today : a.toDate,
  preview: a.imageUrl,
});

/** Zmenší obrázek v prohlížeči (max 1400 px, JPEG), aby se rychle nahrál i zobrazil na webu. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let side = 1400;
  for (let attempt = 0; attempt < 4; attempt++) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#f4f1e9"; // průhledná místa PNG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.84 - attempt * 0.1);
    if (url.length < 1_200_000) return url;
    side = Math.round(side * 0.75);
  }
  throw new Error("Obrázek je moc velký.");
}

export default function AnnouncementsManager({ items, today }: { items: AnnouncementDTO[]; today: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [del, setDel] = useState<AnnouncementDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const url = await shrink(file);
      setDraft((d) => (d ? { ...d, preview: url, image: { data: url.slice(url.indexOf(",") + 1) } } : d));
    } catch {
      setError("Tenhle soubor se nepodařilo načíst. Zkuste obrázek JPG nebo PNG.");
    }
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    const { preview, ...input } = draft;
    void preview;
    const res = await saveAnnouncementAction(input);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDraft(null);
    router.refresh();
  }
  async function toggle(a: AnnouncementDTO) {
    const res = await toggleAnnouncementAction(a.id, !a.active);
    if (res.ok) router.refresh();
  }
  async function remove() {
    if (!del) return;
    setBusy(true);
    const res = await deleteAnnouncementAction(del.id);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDel(null);
    router.refresh();
  }

  const when = (a: AnnouncementDTO) =>
    a.manual
      ? "Bez termínu – dokud ho nevypnete"
      : a.fromDate === a.toDate
        ? `Jen ${formatDateCz(a.fromDate)}`
        : `Od ${formatDateCz(a.fromDate)} do ${formatDateCz(a.toDate)}`;

  return (
    <div className="stack stack--lg">
      <div className="page__head">
        <h1 className="adm-title">Oznámení a uzavírky</h1>
        <button className="btn btn--primary btn--lg" onClick={() => { setError(null); setDraft(blank(today)); }}>
          + Nové oznámení
        </button>
      </div>
      <p className="muted">
        Oznámení vyskočí hostům na webu jako okno. S termínem od–do můžete zároveň zablokovat online rezervace; hosté pak uvidí důvod.
      </p>

      {items.length === 0 && <p className="empty">Zatím žádná oznámení.</p>}
      <div className="stack">
        {items.map((a) => (
          <article key={a.id} className={`item an ${a.state === "expired" || a.state === "disabled" ? "item--off" : ""}`}>
            <div className="an__main">
              <div className="item__head">
                <h3 className="item__title">{a.title}</h3>
                <span className={`state state--${a.state}`}>{STATE_LABEL[a.state]}</span>
              </div>
              {a.body && <p>{a.body}</p>}
              <p className="muted">
                {when(a)}
                {a.blocksReservations && " · blokuje online rezervace"}
              </p>
              <div className="item__actions">
                <button className="btn btn--outline" onClick={() => { setError(null); setDraft(toDraft(a, today)); }}>
                  Upravit
                </button>
                {a.state !== "expired" && (
                  <button className="btn btn--outline" onClick={() => toggle(a)}>
                    {a.active ? "Vypnout" : "Zapnout"}
                  </button>
                )}
                <button className="btn btn--outline an__delete" onClick={() => { setError(null); setDel(a); }}>
                  Smazat
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <Modal
        open={Boolean(draft)}
        onClose={() => setDraft(null)}
        title={draft?.id ? "Upravit oznámení" : "Nové oznámení"}
        busy={busy}
        size="md"
        footer={
          <>
            <button className="btn btn--outline btn--lg" onClick={() => setDraft(null)} disabled={busy}>
              Zrušit
            </button>
            <button className="btn btn--primary btn--lg" onClick={save} disabled={busy}>
              {busy ? "Ukládám…" : "Uložit"}
            </button>
          </>
        }
      >
        {draft && (
          <div className="an-form">
            <div className="an-form__col">
            <label className="field">
              <span>Titulek</span>
              <input value={draft.title} onChange={(e) => set("title", e.target.value)} maxLength={160} autoFocus />
            </label>
            <label className="field">
              <span>Popis</span>
              <textarea rows={2} value={draft.body} onChange={(e) => set("body", e.target.value)} maxLength={2000} />
            </label>

            <div className="field">
              <span>Obrázek (nepovinný)</span>
              <div className="an__upload">
                {draft.preview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={draft.preview} alt="Náhled obrázku" />
                )}
                <label className="btn btn--outline">
                  {draft.preview ? "Vyměnit obrázek" : "Nahrát obrázek"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      void pickImage(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {draft.preview && (
                  <button type="button" className="btn btn--outline an__delete" onClick={() => setDraft((d) => (d ? { ...d, preview: null, image: "remove" } : d))}>
                    Odebrat
                  </button>
                )}
              </div>
            </div>

            </div>

            <div className="an-form__col">
            <div className="field">
              <span>Jak dlouho se má zobrazovat?</span>
              <div className="an__mode" role="group" aria-label="Jak dlouho se má zobrazovat">
                <button type="button" aria-pressed={draft.manual} onClick={() => set("manual", true)}>
                  Dokud ho nevypnu
                </button>
                <button type="button" aria-pressed={!draft.manual} onClick={() => set("manual", false)}>
                  Jen v termínu od – do
                </button>
              </div>
            </div>

            {!draft.manual && (
              <>
                <div className="an-form__dates">
                <div className="field">
                  <span>Zobrazovat od</span>
                  <DatePicker value={draft.fromDate} onChange={(d) => setDraft((c) => (c ? { ...c, fromDate: d, toDate: c.toDate < d ? d : c.toDate } : c))} />
                </div>
                <div className="field">
                  <span>Zobrazovat do (včetně)</span>
                  <DatePicker value={draft.toDate} onChange={(d) => set("toDate", d)} min={draft.fromDate} align="right" />
                </div>
                </div>
                <label className="checkbox">
                  <input type="checkbox" checked={draft.blocksReservations} onChange={(e) => set("blocksReservations", e.target.checked)} />
                  <span>Zároveň v tomto termínu zablokovat online rezervace</span>
                </label>
              </>
            )}

            <label className="checkbox">
              <input type="checkbox" checked={draft.active} onChange={(e) => set("active", e.target.checked)} />
              <span>Zapnuté</span>
            </label>
            {error && (
              <p className="alert alert--error" role="alert">
                {error}
              </p>
            )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(del)}
        title="Smazat oznámení?"
        text={`„${del?.title ?? ""}“ zmizí z administrace i z webu.`}
        confirmLabel="Smazat"
        danger
        busy={busy}
        error={del ? error : null}
        onClose={() => setDel(null)}
        onConfirm={remove}
      />
    </div>
  );
}

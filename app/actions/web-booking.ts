"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { bookableStarts, closureFor, getClosures, getExceptions, getWeeklyHours, resolveDay, PUBLIC_DAYS } from "@/lib/data/hours";
import { countOpenByPhone, createWebReservation } from "@/lib/data/reservations";
import { isPreviewPassword, PREVIEW_COOKIE, siteLocked } from "@/lib/site-lock";
import { addDays, hhmm, isIsoDate, parseHM, pragueNow } from "@/lib/time";

export type WebBookingInput = {
  guests: number;
  guestsPlus: boolean;
  date: string;
  time: string; // HH:MM
  name: string;
  phone: string;
  email: string;
  note: string;
  /** Návnada pro roboty – skutečný host ji nevyplní. */
  website?: string;
};

export type WebBookingResult = { ok: true } | { ok: false; error: string };

const LEAD_MINUTES = 85; // veřejný formulář nabízí časy od +90 min; tolerance na rozdíl hodin
const MAX_GUESTS = 8;
const MAX_OPEN_PER_PHONE = 3;

/** Žádost z veřejného webu: vždy vzniká jako "čeká na schválení", stůl přiřazuje obsluha. */
export async function submitWebReservation(input: WebBookingInput): Promise<WebBookingResult> {
  // Roboty nechceme informovat, že selhaly – tváříme se, že se vše povedlo.
  if (input.website && input.website.trim()) return { ok: true };

  // Pojistka k proxy: se zamčeným webem se rezervace nepřijímají ani mimo formulář.
  if (siteLocked() && !isPreviewPassword((await cookies()).get(PREVIEW_COOKIE)?.value)) {
    return { ok: false, error: "Online rezervace zatím nejsou spuštěné." };
  }

  const name = String(input.name ?? "").trim();
  const phone = String(input.phone ?? "").trim();
  const email = String(input.email ?? "").trim();
  const note = String(input.note ?? "").trim();
  if (!name || name.length > 120) return { ok: false, error: "Vyplňte prosím jméno." };
  if (phone.replace(/\D/g, "").length < 9 || phone.length > 40) return { ok: false, error: "Zadejte prosím platný telefon." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return { ok: false, error: "Zadejte prosím platný e-mail." };
  if (note.length > 500) return { ok: false, error: "Poznámka je příliš dlouhá (max 500 znaků)." };
  const guests = Number(input.guests);
  if (!Number.isInteger(guests) || guests < 1 || guests > MAX_GUESTS) return { ok: false, error: "Zvolte počet hostů." };
  if (!isIsoDate(input.date)) return { ok: false, error: "Vyberte prosím datum." };
  const start = parseHM(String(input.time ?? ""));
  if (start === null) return { ok: false, error: "Vyberte prosím čas." };

  const now = pragueNow();
  const last = addDays(now.date, PUBLIC_DAYS - 1);
  if (input.date < now.date || input.date > last) return { ok: false, error: "Na toto datum se online rezervovat nedá." };
  if (input.date === now.date && start < now.minutes + LEAD_MINUTES) {
    return { ok: false, error: "Tento čas je už příliš blízko. Vyberte prosím pozdější, nebo nám zavolejte." };
  }

  try {
    // Hodnoty se ověřují znovu proti databázi, nikdy se nevěří tomu, co poslal prohlížeč.
    const [weekly, exceptions, closures] = await Promise.all([
      getWeeklyHours(),
      getExceptions(input.date, input.date),
      getClosures([input.date]),
    ]);
    const day = resolveDay(input.date, weekly, exceptions);
    if (day.closed) return { ok: false, error: "V tento den máme zavřeno." };
    if (!bookableStarts(day).includes(start)) {
      return { ok: false, error: `V ${hhmm(start)} se online rezervovat nedá. Vyberte prosím jiný čas.` };
    }
    const closed = closureFor(closures, input.date, start);
    if (closed) return { ok: false, error: `V tomto čase je zavřeno: ${closed}.` };

    if ((await countOpenByPhone(phone)) >= MAX_OPEN_PER_PHONE) {
      return { ok: false, error: "Na toto číslo už máme několik rezervací. Zavolejte nám prosím." };
    }

    const durationMin = start < 13 * 60 ? 60 : 90;
    const result = await createWebReservation({
      guestName: name,
      phone,
      email,
      partySize: guests,
      date: input.date,
      startMin: start,
      durationMin,
      guestNote: [input.guestsPlus ? "Skupina 8 a více osob." : "", note].filter(Boolean).join(" "),
    });
    if (!result.ok) return { ok: false, error: result.error };
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    console.error("[web-booking]", err);
    return { ok: false, error: "Rezervaci se teď nepodařilo odeslat. Zavolejte nám prosím." };
  }
}

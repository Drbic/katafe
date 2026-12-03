// Formátování dat pro čtení (česky). Bez "use client", takže funguje na serveru i v prohlížeči.
import { format, parse } from "date-fns";
import { cs } from "date-fns/locale";

export const isoToDate = (iso: string) => parse(iso, "yyyy-MM-dd", new Date());
export const dateToIso = (d: Date) => format(d, "yyyy-MM-dd");
export const formatDateCz = (iso: string) => format(isoToDate(iso), "d. M. yyyy", { locale: cs });
export const formatDateLong = (iso: string) => format(isoToDate(iso), "EEEE d. MMMM", { locale: cs });

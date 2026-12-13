// České státní svátky (dny pracovního klidu). Pohyblivé svátky se každý rok přepočítají z data Velikonoc,
// takže se nic nemusí ručně zadávat dopředu.
import { addDays, toIso } from "@/lib/time";

export type Holiday = { date: string; name: string; movable: boolean };

/** Datum Velikonoční neděle (gregoriánský kalendář, algoritmus Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toIso(year, month, day);
}

export function czechHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  const fixed = (m: number, d: number, name: string): Holiday => ({ date: toIso(year, m, d), name, movable: false });
  return [
    fixed(1, 1, "Nový rok"),
    { date: addDays(easter, -2), name: "Velký pátek", movable: true },
    { date: addDays(easter, 1), name: "Velikonoční pondělí", movable: true },
    fixed(5, 1, "Svátek práce"),
    fixed(5, 8, "Den vítězství"),
    fixed(7, 5, "Den slovanských věrozvěstů Cyrila a Metoděje"),
    fixed(7, 6, "Den upálení mistra Jana Husa"),
    fixed(9, 28, "Den české státnosti"),
    fixed(10, 28, "Den vzniku samostatného československého státu"),
    fixed(11, 17, "Den boje za svobodu a demokracii"),
    fixed(12, 24, "Štědrý den"),
    fixed(12, 25, "1. svátek vánoční"),
    fixed(12, 26, "2. svátek vánoční"),
  ].sort((x, y) => x.date.localeCompare(y.date));
}

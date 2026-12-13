import { requireAdmin } from "@/lib/auth/dal";
import AnalyticsPeriod, { type PeriodMode } from "@/components/admin/AnalyticsPeriod";
import AreaChart from "@/components/admin/AreaChart";
import { getAnalytics, type Stat } from "@/lib/data/analytics";
import { addDays, daysBetween, MAX_DAYS } from "@/lib/data/analytics-range";
import { formatDateCz } from "@/lib/format";
import { isIsoDate, pragueNow } from "@/lib/time";

export const metadata = { title: "Analytika" };
export const dynamic = "force-dynamic";

const WEEKDAYS = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];

function Delta({ stat, badUp }: { stat: Stat; badUp?: boolean }) {
  const { value, prev } = stat;
  if (prev === 0) return <span className="an-delta">{value === 0 ? "Beze změny oproti minulému období" : "Minulé období bez rezervací"}</span>;
  const pct = Math.round(((value - prev) / prev) * 100);
  if (pct === 0) return <span className="an-delta">Beze změny oproti minulému období</span>;
  const up = pct > 0;
  const good = badUp ? !up : up;
  return (
    <span className={`an-delta ${good ? "is-good" : "is-bad"}`}>
      {up ? "↑" : "↓"} {Math.abs(pct)} % oproti minulému období
    </span>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ obdobi?: string; od?: string; do?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const today = pragueNow().date;

  let mode: PeriodMode = "30";
  let from = addDays(today, -29);
  let to = today;
  if (sp.obdobi === "7" || sp.obdobi === "90") {
    mode = sp.obdobi;
    from = addDays(today, -(Number(sp.obdobi) - 1));
  } else if (sp.obdobi === "vlastni") {
    mode = "custom";
    if (isIsoDate(sp.od)) from = sp.od;
    if (isIsoDate(sp.do)) to = sp.do;
    if (to < from) to = from;
    if (daysBetween(from, to) > MAX_DAYS) to = addDays(from, MAX_DAYS - 1);
  }
  const a = await getAnalytics(from, to);

  const sizeMax = Math.max(1, ...a.sizes.map((s) => s.value));
  const sourceTotal = a.sources.reduce((n, s) => n + s.value, 0);
  const periodText = mode === "custom" ? `${formatDateCz(a.from)} – ${formatDateCz(a.to)}` : mode === "7" ? "posledních 7 dní" : mode === "90" ? "poslední 3 měsíce" : "posledních 30 dní";

  return (
    <div className="an">
      <div className="page__head an-head">
        <div className="stack">
          <h1 className="adm-title">Analytika</h1>
          <p className="muted">Přehled rezervací za {periodText}.</p>
        </div>
        <AnalyticsPeriod mode={mode} from={a.from} to={a.to} />
      </div>

      <div className="an-stats">
        <section className="an-card">
          <h2>Rezervace</h2>
          <p className="an-big">{a.stats.booked.value}</p>
          <Delta stat={a.stats.booked} />
        </section>
        <section className="an-card">
          <h2>Hosté</h2>
          <p className="an-big">{a.stats.guests.value}</p>
          <Delta stat={a.stats.guests} />
        </section>
        <section className="an-card">
          <h2>Nedorazili</h2>
          <p className="an-big">{a.stats.noShow.value}</p>
          <span className="an-delta">{a.stats.noShowRate} % rezervací</span>
        </section>
        <section className="an-card">
          <h2>Zrušené a odmítnuté</h2>
          <p className="an-big">{a.stats.cancelled.value}</p>
          <Delta stat={a.stats.cancelled} badUp />
        </section>
      </div>

      <div className="an-row">
        <section className="an-card an-card--fill">
          <h2>Rezervace {a.barsByWeek ? "po týdnech" : "po dnech"}</h2>
          <p className="muted an-sub">{a.barsByWeek ? "Každý bod je jeden týden." : "Každý bod je jeden den."} Najeď myší na graf pro přesné číslo.</p>
          <AreaChart key={`${a.from}-${a.to}`} points={a.bars} label="Počet rezervací v čase" />
        </section>

        <section className="an-card">
          <h2>Velikost skupin</h2>
          <p className="muted an-sub">Kolik rezervací bylo na kolik hostů.</p>
          {a.sizes.length === 0 ? (
            <p className="muted">Zatím žádná data.</p>
          ) : (
            <ul className="an-list">
              {a.sizes.map((s) => (
                <li key={s.label}>
                  <span>{s.label}</span>
                  <strong>{s.value}×</strong>
                  <i style={{ width: `${(s.value / sizeMax) * 100}%` }} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="an-card an-card--fill">
          <h2>Rezervace podle dne v týdnu</h2>
          <p className="muted an-sub">Který den chodí nejvíc rezervací (součet za období).</p>
          <AreaChart key={`wd-${a.from}-${a.to}`} points={a.byWeekday} label="Počet rezervací podle dne v týdnu" />
        </section>

        <section className="an-card">
          <h2>Odkud rezervace přišly</h2>
          <p className="muted an-sub">Web nebo zadané obsluhou.</p>
          <ul className="an-list">
            {a.sources.map((s) => (
              <li key={s.label}>
                <span>{s.label}</span>
                <strong>
                  {sourceTotal ? Math.round((s.value / sourceTotal) * 100) : 0} % · {s.value}×
                </strong>
                <i style={{ width: `${sourceTotal ? (s.value / sourceTotal) * 100 : 0}%` }} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="an-card">
        <h2>Vytíženost</h2>
        <p className="muted an-sub">Kolik hostů přišlo v jaký den a hodinu (podle začátku rezervace). Tmavší = víc lidí.</p>
        {a.heat.max === 0 ? (
          <p className="muted">Zatím žádná data.</p>
        ) : (
          <div className="an-heat" style={{ gridTemplateColumns: `44px repeat(${a.heat.hours.length}, minmax(0, 1fr))` }}>
            <span />
            {a.heat.hours.map((h) => (
              <span key={h} className="an-heat__hour">
                {h}
              </span>
            ))}
            {a.heat.rows.map((row) => (
              <HeatRow key={row.weekday} row={row} hours={a.heat.hours} max={a.heat.max} />
            ))}
          </div>
        )}
      </section>

      <section className="an-card">
        <h2>Nejčastější hosté</h2>
        <p className="muted an-sub">Podle počtu rezervací za zvolené období.</p>
        {a.topGuests.length === 0 ? (
          <p className="muted">Zatím žádná data.</p>
        ) : (
          <table className="an-table">
            <thead>
              <tr>
                <th>Host</th>
                <th>Telefon</th>
                <th>Rezervací</th>
                <th>Nedorazil</th>
              </tr>
            </thead>
            <tbody>
              {a.topGuests.map((g, i) => (
                <tr key={i}>
                  <td>{g.name}</td>
                  <td>{g.phone || "–"}</td>
                  <td>{g.count}×</td>
                  <td className={g.noShow > 0 ? "text-warn" : "muted"}>{g.noShow > 0 ? `${g.noShow}×` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function HeatRow({ row, hours, max }: { row: { weekday: number; cells: number[] }; hours: number[]; max: number }) {
  return (
    <>
      <span className="an-heat__day">{WEEKDAYS[row.weekday]}</span>
      {row.cells.map((n, i) => (
        <span
          key={i}
          className="an-heat__cell"
          style={n > 0 ? { background: `rgba(41, 73, 53, ${0.12 + (n / max) * 0.88})`, color: n / max > 0.5 ? "#fff" : "var(--a-text)" } : undefined}
          title={`${WEEKDAYS[row.weekday]} ${hours[i]}:00 – ${n} hostů`}
        >
          {n > 0 ? n : ""}
        </span>
      ))}
    </>
  );
}

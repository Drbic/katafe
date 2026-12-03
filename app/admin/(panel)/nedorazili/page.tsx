import { requireAdmin } from "@/lib/auth/dal";
import { getNoShows } from "@/lib/data/reservations";
import { formatDateCz } from "@/lib/format";
import { hhmm } from "@/lib/time";

export const metadata = { title: "Nedorazili" };
export const dynamic = "force-dynamic";

const times = (n: number) => (n === 1 ? "1×" : `${n}×`);

export default async function NoShowPage() {
  await requireAdmin();
  const people = await getNoShows();

  return (
    <div className="stack stack--lg">
      <div className="page__head">
        <div className="stack">
          <h1 className="adm-title">Nedorazili</h1>
          <p className="muted">
            Hosté, které obsluha v Provozu označila tlačítkem „Nedorazil“ (nepřišli bez omluvy). Seskupeno podle telefonu, jinak podle e-mailu nebo jména.
          </p>
        </div>
      </div>

      {people.length === 0 ? (
        <p className="empty">Zatím nikdo. Jakmile obsluha nahlásí hosta, který nepřišel, objeví se tady.</p>
      ) : (
        <ul className="ns-list">
          {people.map((p) => (
            <li key={p.key} className={`ns ${p.count >= 2 ? "ns--repeat" : ""}`}>
              <div className="ns__who">
                <strong>{p.name}</strong>
                <span className="ns__contact">
                  {p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a>}
                  {p.email && <a href={`mailto:${p.email}`}>{p.email}</a>}
                  {!p.phone && !p.email && <span className="muted">bez kontaktu</span>}
                </span>
              </div>
              <span className="ns__count" title="Kolikrát nedorazil">
                {times(p.count)} nedorazil
              </span>
              <ul className="ns__visits">
                {p.visits.map((v, i) => (
                  <li key={i}>
                    {formatDateCz(v.date)} v {hhmm(v.startMin)} · {v.partySize} os.
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

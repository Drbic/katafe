import Link from "next/link";

/** Nová rezervace se zakládá v Provozu (výběr stolu přímo v kalendáři); tlačítko jen tam odkazuje. */
export default function NewReservationButton() {
  return (
    <Link className="btn btn--primary btn--lg btn--hero" href="/admin/provoz">
      + Nová rezervace
    </Link>
  );
}

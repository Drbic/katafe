import Link from "next/link";

export const metadata = { title: "Stránka nenalezena · KATAFE" };

/** Jednoduchá 404 pro celý web. */
export default function NotFound() {
  return (
    <main className="nf">
      <p className="nf__code">404</p>
      <h1 className="nf__title">Jejda, tady nic není.</h1>
      <Link href="/" className="btn-cta nf__btn">
        Zpět na hlavní stránku
      </Link>
    </main>
  );
}

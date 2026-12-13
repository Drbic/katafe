import type { Metadata } from "next";
import { Wordmark } from "@/components/Logo";
import "./vystavba.css";

export const metadata: Metadata = {
  title: "KATAFE — web je ve výstavbě",
  description: "Web kavárny KATAFE připravujeme.",
  robots: { index: false, follow: false },
};

export default async function UnderConstruction({
  searchParams,
}: {
  searchParams: Promise<{ heslo?: string }>;
}) {
  const wrong = (await searchParams).heslo === "spatne";
  return (
    <main className="soon">
      <div className="soon__main">
        <Wordmark className="soon__logo" />
        <h1 className="soon__title">Web je ve výstavbě</h1>
        <p className="soon__text">O spuštění se brzy dozvíte.</p>
      </div>
      <details className="soon__lock" open={wrong}>
        <summary>Vstup s heslem</summary>
        <form method="post" action="/ve-vystavbe/odemknout" className="soon__form">
          <input type="password" name="heslo" aria-label="Heslo" placeholder="Heslo" autoComplete="current-password" required />
          <button type="submit">Vstoupit</button>
        </form>
        {wrong && <p className="soon__error" role="alert">Heslo nesouhlasí.</p>}
      </details>
    </main>
  );
}

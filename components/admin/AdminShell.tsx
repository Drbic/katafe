"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logoutAction } from "@/app/actions/auth";

type Props = {
  user: { name: string; role: "admin" | "staff" };
  pending: number;
  locked: boolean;
  children: React.ReactNode;
};

const NAV: { href: string; label: string; admin?: boolean; badge?: boolean }[] = [
  { href: "/admin/provoz", label: "Provoz (tablet)" },
  { href: "/admin", label: "Přehled dne" },
  { href: "/admin/cekajici", label: "Ke schválení", badge: true },
  { href: "/admin/rezervace", label: "Rezervace" },
  { href: "/admin/plan", label: "Plán stolů" },
  { href: "/admin/oznameni", label: "Oznámení a uzavírky", admin: true },
  { href: "/admin/oteviraci-doba", label: "Otevírací doba", admin: true },
  { href: "/admin/historie", label: "Historie" },
  { href: "/admin/nedorazili", label: "Nedorazili", admin: true },
  { href: "/admin/uzivatele", label: "Uživatelé", admin: true },
];

function FullscreenIcon({ exit }: { exit: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {exit ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
    </svg>
  );
}

export default function AdminShell({ user, pending, locked, children }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* prohlížeč celou obrazovku nepovolil */
    }
  }

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));
  const initial = user.name.trim().charAt(0).toUpperCase() || "?";

  return (
    <div className={`shell ${open ? "shell--open" : ""}`}>
      <aside className="side" aria-label="Hlavní navigace">
        <Link href="/admin" className="side__brand" onClick={() => setOpen(false)}>
          KATAFE
          <span>administrace</span>
        </Link>
        {!locked && (
          <nav className="side__nav">
            {NAV.filter((n) => !n.admin || user.role === "admin").map((n) => (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setOpen(false)}
                className={`side__link ${isActive(n.href) ? "is-active" : ""}`}
                aria-current={isActive(n.href) ? "page" : undefined}
              >
                {n.label}
                {n.badge && pending > 0 && <b className="side__badge">{pending}</b>}
              </Link>
            ))}
          </nav>
        )}

        <div className="side__account">
          <Link href="/admin/profil" className="side__me" onClick={() => setOpen(false)} title="Můj profil a heslo">
            <span className="side__avatar" aria-hidden>
              {initial}
            </span>
            <span className="side__who">
              <strong>{user.name}</strong>
              <small>{user.role === "admin" ? "Správce" : "Obsluha"}</small>
            </span>
          </Link>
          <form action={logoutAction}>
            <button className="side__logout" type="submit" aria-label="Odhlásit se" title="Odhlásit se">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
              </svg>
            </button>
          </form>
        </div>
      </aside>
      {open && <button className="shell__scrim" aria-label="Zavřít menu" onClick={() => setOpen(false)} />}

      <button className="menu-fab" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Menu">
        ☰
      </button>

      <main className="page">{children}</main>

      <button
        className="fs-fab"
        onClick={toggleFullscreen}
        aria-label={fullscreen ? "Ukončit celou obrazovku" : "Celá obrazovka"}
        title={fullscreen ? "Ukončit celou obrazovku" : "Celá obrazovka (tablet za barem)"}
      >
        <FullscreenIcon exit={fullscreen} />
      </button>
    </div>
  );
}

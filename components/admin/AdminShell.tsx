"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logoutAction } from "@/app/actions/auth";

type Props = {
  user: { name: string; role: "admin" | "staff" };
  pending: number;
  locked: boolean;
  children: React.ReactNode;
};

// Administrace je jen pro správce (majitele). Rezervace se obsluhují v Provozu, uživatele spravujeme v kódu.
const NAV: { href: string; label: string; admin?: boolean; badge?: boolean }[] = [
  { href: "/provoz", label: "Provoz (tablet)" },
  { href: "/admin", label: "Analytika" },
  { href: "/admin/plan", label: "Plán stolů" },
  { href: "/admin/oznameni", label: "Oznámení a uzavírky" },
  { href: "/admin/oteviraci-doba", label: "Otevírací doba" },
  { href: "/admin/historie", label: "Historie" },
  { href: "/admin/nedorazili", label: "Nedorazili" },
];

export default function AdminShell({ user, pending, locked, children }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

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
    </div>
  );
}

import type { Metadata, Viewport } from "next";
import "../admin/admin.css";
import "./provoz.css";

// Provoz (tablet za barem) je samostatná část webu s vlastním přihlášením. S administrací sdílí jen vzhled
// ovládacích prvků; do administrace se odsud obsluha nedostane (hlídá to role na serveru).
export const metadata: Metadata = {
  title: { default: "Provoz", template: "%s · KATAFE provoz" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#f4f1e9", width: "device-width", initialScale: 1 };

export default function ProvozLayout({ children }: { children: React.ReactNode }) {
  return <div className="adm">{children}</div>;
}

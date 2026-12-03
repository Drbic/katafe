// Ikony sekcí podniku. Podle názvu sekce se vybere ikona (kavárna uvnitř, mlýnské kolo, zahrádka).

const base = {
  width: 28,
  height: 28,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function HouseIcon() {
  return (
    <svg {...base}>
      <path d="M3.5 11 12 4l8.5 7" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M10 20v-5.5h4V20" />
    </svg>
  );
}

export function WheelIcon() {
  return (
    <svg {...base}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="1.8" />
      <path d="M12 3.5v6.7M12 13.8v6.7M3.5 12h6.7M13.8 12h6.7M6 6l4.7 4.7M13.3 13.3 18 18M18 6l-4.7 4.7M10.7 13.3 6 18" />
    </svg>
  );
}

export function TreeIcon() {
  return (
    <svg {...base}>
      <path d="M12 21v-6" />
      <path d="M12 15c-3.6 0-6-2.4-6-5.2 0-1.6.8-3 2-3.9C8.5 4.2 10 3 12 3s3.5 1.2 4 2.9c1.2.9 2 2.3 2 3.9 0 2.8-2.4 5.2-6 5.2Z" />
      <path d="M8 21h8" />
    </svg>
  );
}

export function ZoneIcon({ name }: { name: string }) {
  const n = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/kolo|mlyn/.test(n)) return <WheelIcon />;
  if (/zahr|venk|terasa|dvor/.test(n)) return <TreeIcon />;
  return <HouseIcon />;
}

export function BellIcon() {
  return (
    <svg {...base} width={24} height={24}>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" />
      <path d="M10 21h4" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg {...base} width={20} height={20}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

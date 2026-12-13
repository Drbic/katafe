"use client";

import { useId, useState } from "react";

export type ChartPoint = { label: string; value: number; title: string; guests: number };

/** Souřadnice y v procentech výšky grafu: 0 je nahoře. Nahoře i dole zůstává malá rezerva. */
const yOf = (v: number, max: number) => 94 - (v / max) * 82;

/** Plynulá křivka bez překmitů pod nulu (monotónní kubická interpolace). */
function smoothPath(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M0 ${pts[0].y} L100 ${pts[0].y}`;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1].y - pts[i].y) / (pts[i + 1].x - pts[i].x));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  let path = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const h = pts[i + 1].x - pts[i].x;
    path += ` C${pts[i].x + h / 3} ${pts[i].y + (m[i] * h) / 3} ${pts[i + 1].x - h / 3} ${pts[i + 1].y - (m[i + 1] * h) / 3} ${pts[i + 1].x} ${pts[i + 1].y}`;
  }
  return path;
}

/** Plošný graf se zeleným přechodem; při načtení se postupně dokreslí, najetím myší se ukáže hodnota. */
export default function AreaChart({ points, label }: { points: ChartPoint[]; label: string }) {
  const gradId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const n = points.length;
  const max = Math.max(1, ...points.map((p) => p.value));
  const xOf = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const coords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.value, max) }));
  const line = smoothPath(coords);
  const area = n === 0 ? "" : `${line} L${coords[n - 1].x} 100 L${coords[0].x} 100 Z`;
  const active = hover ?? n - 1;
  const ap = points[active];
  const ac = coords[active];
  const labelStep = Math.ceil(n / 8);
  const side = ac && ac.x < 18 ? "left" : ac && ac.x > 82 ? "right" : "mid";

  return (
    <div className="ac" role="img" aria-label={label}>
      <div className="ac__plot" onMouseLeave={() => setHover(null)}>
        {[0, 25, 50, 75, 100].map((g) => (
          <span key={g} className="ac__grid" style={{ top: `${g}%` }} />
        ))}
        <svg className="ac__svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#294935" stopOpacity="0.32" />
              <stop offset="1" stopColor="#294935" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${gradId})`} />
          <path d={line} className="ac__line" />
        </svg>
        {ap && ac && (
          <>
            <span className="ac__guide" style={{ left: `${ac.x}%` }} />
            <span className="ac__dot" style={{ left: `${ac.x}%`, top: `${ac.y}%` }} />
            <div className={`ac__tip ac__tip--${side}`} style={{ left: `${ac.x}%`, top: `${ac.y}%` }}>
              <span>{ap.title}</span>
              <strong>{ap.value} rezervací</strong>
              <span>{ap.guests} hostů</span>
            </div>
          </>
        )}
        {points.map((p, i) => (
          <span
            key={i}
            className="ac__hit"
            style={{ left: `${n <= 1 ? 0 : ((i - 0.5) / (n - 1)) * 100}%`, width: `${n <= 1 ? 100 : 100 / (n - 1)}%` }}
            onMouseEnter={() => setHover(i)}
            title={`${p.title}: ${p.value} rezervací, ${p.guests} hostů`}
          />
        ))}
      </div>
      <div className="ac__axis" aria-hidden>
        {points.map((p, i) =>
          i % labelStep === 0 ? (
            <span key={i} className={`ac__label${i === 0 ? " is-first" : i === n - 1 ? " is-last" : ""}`} style={{ left: `${xOf(i)}%` }}>
              {p.label}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

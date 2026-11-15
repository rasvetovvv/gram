"use client";

import { useId, type ReactNode } from "react";
import { NAME_MARK_BY_SLUG, knownNameMarks } from "@/lib/name-marks";

/**
 * GRAM's special check-marks, drawn rather than borrowed from an emoji font: a twelve-point
 * rounded starburst in the mark's colour, lit from above, with a white line glyph in the middle.
 * Everything sits on a 24×24 grid so a mark stays crisp from 12px beside a chat name to 40px in
 * the picker.
 */

/** The seal: alternating peaks and valleys joined by curves, so every point is rounded. */
function starburst(points: number, outer: number, inner: number) {
  const corners = Array.from({ length: points * 2 }, (_, index) => {
    const radius = index % 2 ? inner : outer;
    const angle = (Math.PI * index) / points - Math.PI / 2;
    return [12 + radius * Math.cos(angle), 12 + radius * Math.sin(angle)] as const;
  });
  const mid = (a: readonly [number, number], b: readonly [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const fmt = (value: number) => value.toFixed(2);
  const start = mid(corners[corners.length - 1], corners[0]);
  let d = `M${fmt(start[0])} ${fmt(start[1])}`;
  corners.forEach((corner, index) => {
    const next = mid(corner, corners[(index + 1) % corners.length]);
    d += `Q${fmt(corner[0])} ${fmt(corner[1])} ${fmt(next[0])} ${fmt(next[1])}`;
  });
  return `${d}Z`;
}

const SEAL = starburst(12, 11.6, 9.7);

/** A hex colour moved toward black (0) or white (255) — plain rgb, so it works in any SVG attribute. */
function mix(hex: string, toward: number, amount: number) {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 255) * (1 - amount) + toward * amount);
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

const line = { fill: "none", stroke: "#ffffff", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const solid = { fill: "#ffffff" } as const;

/** Each glyph, drawn on the seal's grid. `ink` is the seal's own dark tone, for cut-outs. */
const GLYPHS: Record<string, (ink: string) => ReactNode> = {
  breeze: () => <path {...line} d="M6.8 9.6h6.6a1.8 1.8 0 1 0-1.8-1.8M6.8 12.6h9.1a1.9 1.9 0 1 1-1.9 1.9M6.8 15.6h4" />,
  messenger: () => <path {...line} d="M6.6 11.8 17.3 7.3l-3.7 9.8-2.3-3.8Zm4.7 1.5 6-6" />,
  crown: () => (
    <>
      <path {...solid} d="M7.1 15.2 6.4 9l3.3 2.5L12 7.5l2.3 4L17.6 9l-.7 6.2Z" />
      <path {...line} d="M7.5 16.9h9" />
    </>
  ),
  gem: () => <path {...line} strokeWidth={1.4} d="M8.7 7.9h6.6l2.4 3.1L12 17.3 6.3 11Zm-2.4 3.1h11.4M10.2 7.9 9.3 11l2.7 6.3 2.7-6.3-.9-3.1" />,
  hundred: () => (
    <text x="12" y="12.4" textAnchor="middle" dominantBaseline="central" fill="#ffffff" fontSize="7" fontWeight="900" fontFamily="system-ui, sans-serif" letterSpacing="-0.4">
      100
    </text>
  ),
  alien: (ink) => (
    <>
      <path {...solid} d="M12 6.6c3 0 5 2.2 5 5.1 0 3.4-3 6-5 6s-5-2.6-5-6c0-2.9 2-5.1 5-5.1Z" />
      <ellipse cx="9.9" cy="12" rx="1.5" ry=".9" transform="rotate(32 9.9 12)" fill={ink} />
      <ellipse cx="14.1" cy="12" rx="1.5" ry=".9" transform="rotate(-32 14.1 12)" fill={ink} />
    </>
  ),
  heart: () => <path {...solid} d="M12 17.2s-5.3-3.2-5.3-6.9A2.9 2.9 0 0 1 12 8.7a2.9 2.9 0 0 1 5.3 1.6c0 3.7-5.3 6.9-5.3 6.9Z" />,
  snow: () => <path {...line} strokeWidth={1.5} d="M12 6.4v11.2M7.2 9.2l9.6 5.6M7.2 14.8l9.6-5.6M10.4 7.2 12 8.6l1.6-1.4M10.4 16.8l1.6-1.4 1.6 1.4" />,
  mask: (ink) => (
    <>
      <path {...solid} d="M6.4 10c1.9-.9 3.7-.9 5.6.3 1.9-1.2 3.7-1.2 5.6-.3-.1 3.5-1.7 5.4-3.7 5.4-1 0-1.5-.8-1.9-1.6-.4.8-.9 1.6-1.9 1.6-2 0-3.6-1.9-3.7-5.4Z" />
      <ellipse cx="9.5" cy="11.7" rx="1.25" ry=".8" fill={ink} />
      <ellipse cx="14.5" cy="11.7" rx="1.25" ry=".8" fill={ink} />
    </>
  ),
  skull: (ink) => (
    <>
      <path {...solid} d="M12 6.6c-3 0-5 2-5 4.8 0 1.6.8 2.7 1.9 3.3v1.6c0 .6.4 1 1 1h4.2c.6 0 1-.4 1-1v-1.6c1.1-.6 1.9-1.7 1.9-3.3 0-2.8-2-4.8-5-4.8Z" />
      <circle cx="10" cy="11.6" r="1.25" fill={ink} />
      <circle cx="14" cy="11.6" r="1.25" fill={ink} />
      <path d="M11 15.3v1.2M13 15.3v1.2" stroke={ink} strokeWidth=".9" strokeLinecap="round" />
    </>
  ),
  flame: () => <path {...solid} d="M12 6.3c.6 2.5 4 3.9 4 7.3a4 4 0 0 1-8 0c0-1.8.9-2.9 1.8-3.7.1 1.3.7 2.2 1.6 2.5-.5-2.3-.2-4.4.6-6.1Z" />,
  bolt: () => <path {...solid} d="M13.3 6.3 7.9 13.2h3.7l-.9 4.5 5.4-6.9h-3.7Z" />,
  ghost: (ink) => (
    <>
      <path {...solid} d="M12 6.6a4.7 4.7 0 0 0-4.7 4.7v6.3l1.6-1.1 1.5 1.1 1.6-1.1 1.6 1.1 1.5-1.1 1.6 1.1v-6.3A4.7 4.7 0 0 0 12 6.6Z" />
      <ellipse cx="10.3" cy="11.3" rx=".9" ry="1.2" fill={ink} />
      <ellipse cx="13.7" cy="11.3" rx=".9" ry="1.2" fill={ink} />
    </>
  ),
  trophy: () => (
    <>
      <path {...solid} d="M9 6.9h6v3.7a3 3 0 0 1-6 0Z" />
      <path {...line} strokeWidth={1.4} d="M9 8.2H7.3a1.8 1.8 0 0 0 1.9 2.7M15 8.2h1.7a1.8 1.8 0 0 1-1.9 2.7M12 13.6v2.3M9.6 17.1h4.8" />
    </>
  ),
  cat: (ink) => (
    <>
      <path {...solid} d="M7 7.2 9.3 9.5a6 6 0 0 1 5.4 0L17 7.2l.2 5.2c0 2.8-2.3 4.8-5.2 4.8s-5.2-2-5.2-4.8Z" />
      <circle cx="10.1" cy="12.4" r=".85" fill={ink} />
      <circle cx="13.9" cy="12.4" r=".85" fill={ink} />
      <path d="M11.3 14.3h1.4l-.7.7Z" fill={ink} />
    </>
  ),
  frog: (ink) => (
    <>
      <path {...solid} d="M8.9 7.5a2 2 0 0 1 1.9 1.6 7 7 0 0 1 2.4 0 2 2 0 1 1 3.1 1.9c.6.7.9 1.6.9 2.5 0 2.5-2.4 4.1-5.2 4.1s-5.2-1.6-5.2-4.1c0-.9.3-1.8.9-2.5a2 2 0 0 1 1.2-3.5Z" />
      <circle cx="8.9" cy="9.5" r=".75" fill={ink} />
      <circle cx="15.1" cy="9.5" r=".75" fill={ink} />
      <path d="M9.7 14.1q2.3 1.4 4.6 0" fill="none" stroke={ink} strokeWidth="1" strokeLinecap="round" />
    </>
  ),
  sigma: () => <path {...line} strokeWidth={1.9} d="M15.6 7.6H8.4l4.2 4.4-4.2 4.4h7.2" />,
  nerd: () => <path {...line} strokeWidth={1.5} d="M11.5 12.3a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Zm5.4 0a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Zm-5.4-.2h1M7.1 11.6l-.8-.9m11.4.9.8-.9" />,
  eye: () => (
    <>
      <path {...line} strokeWidth={1.5} d="M6.3 12s2.1-3.9 5.7-3.9 5.7 3.9 5.7 3.9-2.1 3.9-5.7 3.9S6.3 12 6.3 12Z" />
      <circle cx="12" cy="12" r="1.8" fill="#ffffff" />
    </>
  ),
  rocket: (ink) => (
    <>
      <path {...solid} d="M15 6.9c-2.6.3-5 2.4-6.3 5.4l3 3c3-1.3 5.1-3.7 5.4-6.3.1-1.2-.9-2.2-2.1-2.1Z" />
      <path {...line} strokeWidth={1.4} d="M9.3 11.5 7.4 11.3l-.8 1.7 2 .5m3.4 2 .2 1.9-1.7.8-.5-2" />
      <circle cx="13.7" cy="10.3" r="1" fill={ink} />
    </>
  ),
  money: () => <path {...line} d="M14.5 9.3c-.5-.9-1.4-1.3-2.5-1.3-1.4 0-2.4.7-2.4 1.8 0 2.6 5 1.3 5 4 0 1.1-1.1 1.9-2.6 1.9-1.1 0-2.1-.5-2.6-1.4M12 6.6v10.8" />,
  sparkles: () => (
    <>
      <path {...solid} d="M11 6.2c.5 3 1.8 4.3 4.8 4.8-3 .5-4.3 1.8-4.8 4.8-.5-3-1.8-4.3-4.8-4.8 3-.5 4.3-1.8 4.8-4.8Z" />
      <path {...solid} d="M16 13.6c.3 1.3.8 1.8 2 2-1.2.3-1.7.8-2 2.1-.3-1.3-.8-1.8-2-2.1 1.2-.2 1.7-.7 2-2Z" />
    </>
  ),
  smile: () => <path {...line} strokeWidth={1.5} d="M17.2 12a5.2 5.2 0 1 1-10.4 0 5.2 5.2 0 0 1 10.4 0Zm-7.4 1.4q2.2 2 4.4 0M10 10.4v.1m4-.1v.1" />,
  camera: () => (
    <>
      <path {...line} strokeWidth={1.5} d="M8.4 9h7.2a1.8 1.8 0 0 1 1.8 1.8v4a1.8 1.8 0 0 1-1.8 1.8H8.4a1.8 1.8 0 0 1-1.8-1.8v-4A1.8 1.8 0 0 1 8.4 9Zm1.6 0 .9-1.6h2.2L14 9" />
      <circle {...line} strokeWidth={1.5} cx="12" cy="12.8" r="2" />
    </>
  ),
  leaf: (ink) => (
    <>
      <path {...solid} d="M7.2 16.8c0-5.7 3.6-9.3 9.6-9.5.1 6-3.7 9.5-9.6 9.5Z" />
      <path d="M7.6 16.4 13 11" stroke={ink} strokeWidth="1.1" strokeLinecap="round" />
    </>
  ),
  airplane: () => <path {...solid} d="M17 7c.5.5.4 1.3-.2 1.9l-2.3 2.2 1.3 5.4-1.1 1.1-2.4-4.3-2 1.9.2 1.6-.8.8-1.1-2.1-2.1-1.1.8-.8 1.6.2 1.9-2-4.3-2.4 1.1-1.1 5.4 1.3 2.2-2.3c.6-.6 1.4-.7 1.9-.2Z" />,
  book: () => <path {...line} strokeWidth={1.5} d="M12 9.1c-1.4-1.1-3.1-1.5-5.1-1.4v8.1c2-.1 3.7.3 5.1 1.4 1.4-1.1 3.1-1.5 5.1-1.4V7.7c-2-.1-3.7.3-5.1 1.4Zm0 0v8.1" />,
  dumbbell: () => <path {...line} strokeWidth={2} d="M9 12h6M9 9.1v5.8M15 9.1v5.8M6.9 10.4v3.2M17.1 10.4v3.2" />,
  chef: () => (
    <>
      <path {...solid} d="M8.8 14.4V12a2.6 2.6 0 0 1 .7-5.1 2.9 2.9 0 0 1 5 0 2.6 2.6 0 0 1 .7 5.1v2.4Z" />
      <rect x="8.8" y="15.3" width="6.4" height="1.7" rx=".6" fill="#ffffff" />
    </>
  ),
  flask: () => <path {...line} strokeWidth={1.5} d="M10.2 6.9h3.6M10.8 6.9v3.7l-3.3 5.3c-.5.7.1 1.7.9 1.7h7.2c.8 0 1.4-1 .9-1.7l-3.3-5.3V6.9M8.9 14.1h6.2" />,
  brain: () => <path {...line} strokeWidth={1.4} d="M12 7.6c-.6-.8-1.6-1.1-2.6-.8-1 .3-1.6 1.2-1.5 2.2-1 .4-1.6 1.4-1.4 2.5.1.7.5 1.3 1.1 1.6-.3 1 .1 2.1 1 2.6.8.5 1.9.4 2.6-.2.4.5 1 .7 1.6.7m0-8.6c.6-.8 1.6-1.1 2.6-.8 1 .3 1.6 1.2 1.5 2.2 1 .4 1.6 1.4 1.4 2.5-.1.7-.5 1.3-1.1 1.6.3 1-.1 2.1-1 2.6-.8.5-1.9.4-2.6-.2-.4.5-1 .7-1.6.7m0-8.6v8.6M9.6 10.6c.8 0 1.5.6 1.5 1.4m3.3-1.4c-.8 0-1.5.6-1.5 1.4" />,
  coin: () => (
    <>
      <circle {...line} strokeWidth={1.4} cx="12" cy="12" r="5.3" />
      <path {...line} strokeWidth={1.3} d="M10.6 9.5h2.2a1.2 1.2 0 0 1 0 2.5h-2.2m0 0h2.6a1.2 1.2 0 0 1 0 2.5h-2.6m0-5v5m1-5.9v.9m0 5v.9" />
    </>
  ),
  code: () => <path {...line} d="M9.5 9 6.7 12l2.8 3M14.5 9l2.8 3-2.8 3M12.8 8.1l-1.6 7.8" />,
  gamepad: (ink) => (
    <>
      <path {...solid} d="M8.6 9h6.8a3 3 0 0 1 2.9 2.3l.7 3a1.7 1.7 0 0 1-2.9 1.5l-1.4-1.4H9.3l-1.4 1.4A1.7 1.7 0 0 1 5 14.3l.7-3A3 3 0 0 1 8.6 9Z" />
      <path d="M8.7 11v2M7.7 12h2" stroke={ink} strokeWidth="1" strokeLinecap="round" />
      <circle cx="14.6" cy="11.4" r=".65" fill={ink} />
      <circle cx="15.9" cy="12.6" r=".65" fill={ink} />
    </>
  ),
  music: () => (
    <>
      <path {...line} strokeWidth={1.5} d="M10.4 15.3V8.6l6-1.4v6.6" />
      <circle cx="8.9" cy="15.5" r="1.6" fill="#ffffff" />
      <circle cx="14.9" cy="14" r="1.6" fill="#ffffff" />
    </>
  ),
  palette: (ink) => (
    <>
      <path {...solid} d="M12 6.6a5.4 5.4 0 0 0 0 10.8c.9 0 1.3-.5 1.3-1.1 0-.7-.6-1-.6-1.6 0-.6.5-1 1.1-1h1.4a2.6 2.6 0 0 0 2.6-2.6c0-2.3-2.6-4.5-5.8-4.5Z" />
      <circle cx="9.3" cy="11.3" r=".85" fill={ink} />
      <circle cx="10.9" cy="8.9" r=".85" fill={ink} />
      <circle cx="13.7" cy="9" r=".85" fill={ink} />
    </>
  ),
  film: () => <path {...line} strokeWidth={1.5} d="M7.9 10.4h8.2a1.2 1.2 0 0 1 1.2 1.2v4a1.2 1.2 0 0 1-1.2 1.2H7.9a1.2 1.2 0 0 1-1.2-1.2v-4a1.2 1.2 0 0 1 1.2-1.2Zm-1.2 0 9.4-2.7.5 1.7M9.6 9.8l1-2.1m2.3 1.2 1-2.1" />,
  paw: () => (
    <>
      <ellipse cx="12" cy="14.6" rx="2.7" ry="2.2" fill="#ffffff" />
      <circle cx="8.5" cy="11.4" r="1.15" fill="#ffffff" />
      <circle cx="10.6" cy="9.1" r="1.25" fill="#ffffff" />
      <circle cx="13.4" cy="9.1" r="1.25" fill="#ffffff" />
      <circle cx="15.5" cy="11.4" r="1.15" fill="#ffffff" />
    </>
  ),
  coffee: () => <path {...line} strokeWidth={1.5} d="M7.3 10.4h7.4v3.4a3 3 0 0 1-3 3h-1.4a3 3 0 0 1-3-3Zm7.4.8h.8a1.5 1.5 0 0 1 0 3h-.8M9.6 6.9v1.5M12 6.6v1.8" />
};

/** One mark: the seal in its colour with its glyph. Unknown slugs draw nothing. */
export function NameMark({ slug, size = 16 }: { slug: string; size?: number }) {
  // A gradient needs a document-unique id; useId's punctuation is not safe inside url(#…).
  const id = `nm-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const mark = NAME_MARK_BY_SLUG[slug];
  const glyph = GLYPHS[slug];
  if (!mark || !glyph) return null;
  const ink = mix(mark.tone, 0, 0.4);
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={mark.label} className="name-mark inline-block shrink-0 align-middle">
      <title>{mark.label}</title>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={mix(mark.tone, 255, 0.24)} />
          <stop offset="1" stopColor={mix(mark.tone, 0, 0.24)} />
        </linearGradient>
      </defs>
      <path d={SEAL} fill={`url(#${id})`} />
      {glyph(ink)}
    </svg>
  );
}

/** Every mark a person wears, in their order; nothing at all when they wear none. */
export function NameMarks({ marks, size = 16 }: { marks?: string[] | null; size?: number }) {
  const shown = knownNameMarks(marks);
  if (!shown.length) return null;
  return (
    <span className="name-marks inline-flex shrink-0 items-center" style={{ gap: Math.max(1, Math.round(size / 8)) }}>
      {shown.map((slug) => (
        <NameMark key={slug} slug={slug} size={size} />
      ))}
    </span>
  );
}

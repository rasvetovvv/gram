"use client";

import { useId } from "react";
import { NAME_MARK_BY_SLUG } from "@/lib/name-marks";
import { SCALLOP } from "./verified-mark";

/**
 * One special check-mark: the verification badge's own scalloped seal, filled in the mark's
 * colour, with its glyph in the middle — so it reads as a check-mark, not as an emoji pasted on.
 */
export function NameMark({ slug, size = 16 }: { slug: string; size?: number }) {
  // A gradient needs a document-unique id; useId's punctuation is not safe inside url(#…).
  const id = `nm-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const mark = NAME_MARK_BY_SLUG[slug];
  if (!mark) return null;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={mark.label} className="name-mark inline-block shrink-0 align-middle">
      <title>{mark.label}</title>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${mark.tone} 82%, #ffffff)` }} />
          <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${mark.tone} 70%, #000000)` }} />
        </linearGradient>
      </defs>
      <path d={SCALLOP} fill={`url(#${id})`} />
      <text x="12" y="12.9" textAnchor="middle" dominantBaseline="central" fontSize="13.5">
        {mark.glyph}
      </text>
    </svg>
  );
}

/** Every mark a person wears, in their order; nothing at all when they wear none. */
export function NameMarks({ marks, size = 16 }: { marks?: string[] | null; size?: number }) {
  if (!marks?.length) return null;
  return (
    <span className="name-marks inline-flex shrink-0 items-center" style={{ gap: Math.max(1, Math.round(size / 8)) }}>
      {marks.map((slug) => (
        <NameMark key={slug} slug={slug} size={size} />
      ))}
    </span>
  );
}

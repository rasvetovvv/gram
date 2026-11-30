"use client";

import { useLocale } from "@/lib/i18n";

export const OFFER_HOURS = [6, 12, 24, 36, 48, 72] as const;
export type OfferHours = (typeof OFFER_HOURS)[number];

/**
 * How long the owner has to answer an offer — the reference's 6 to 72 hours, a day by default.
 * The stars stay held for exactly that long.
 */
export function OfferLengthPicker({
  value,
  onChange
}: {
  value: OfferHours;
  onChange: (next: OfferHours) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="mt-2.5">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Offer valid for")}>
        {OFFER_HOURS.map((hours) => (
          <button
            key={hours}
            type="button"
            role="radio"
            aria-checked={value === hours}
            onClick={() => onChange(hours)}
            className={`min-h-8 rounded-full px-3 text-[12.5px] font-bold transition-colors ${
              value === hours ? "bg-white text-black" : "bg-[#1a1a1f] text-[var(--muted)] hover:bg-[#24242a]"
            }`}
          >
            {hours} {t("h")}
          </button>
        ))}
      </div>
      <p className="mb-0 mt-2 text-[12.5px] leading-[18px] text-[var(--muted)]">
        {t("Stars are held until the owner answers. If the offer is declined, withdrawn or expires, they come back.")}
      </p>
    </div>
  );
}

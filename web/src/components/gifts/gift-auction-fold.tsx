"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Gavel, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Gift } from "@/lib/types";

const DURATIONS = [1, 6, 12, 24, 48, 72] as const;

/**
 * «Аукцион» in a gift's window. The owner of an upgraded gift sets a start price and a time;
 * a gift already on the block links to its lot instead, for the owner and everyone else.
 */
export function GiftAuctionFold({ gift, mine }: { gift: Gift; mine: boolean }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [price, setPrice] = useState("");
  const [hours, setHours] = useState<(typeof DURATIONS)[number]>(24);
  const start = useMutation({
    mutationFn: () => api.startGiftAuction(gift.id, Number(price), hours),
    onSuccess: async () => {
      await Promise.all(
        ["gifts", "gift", "gift-auctions"].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))
      );
    }
  });

  if (gift.auction_id) {
    return (
      <section className="gift-fold">
        <h3 className="gift-fold-title">
          <Gavel size={17} className="text-[var(--stars)]" />
          {t("On auction")}
        </h3>
        <Link href={`/gift/auction/${gift.auction_id}`} className="gift-outline-button mt-3 flex items-center justify-center">
          {mine ? t("Open the lot") : t("Open the lot and bid")}
        </Link>
      </section>
    );
  }
  if (!mine || !gift.upgraded || gift.is_listed) return null;
  const value = Number(price);
  const valid = Number.isSafeInteger(value) && value >= 1 && value <= 1_000_000;
  return (
    <section className="gift-fold">
      <h3 className="gift-fold-title">
        <Gavel size={17} className="text-[var(--stars)]" />
        {t("Put up for auction")}
      </h3>
      <p className="gift-popup-hint mt-1.5">
        {t("The highest bid when the time runs out takes the gift. Each bid is at least 5% higher.")}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Auction length")}>
        {DURATIONS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={hours === value}
            onClick={() => setHours(value)}
            className={`min-h-8 rounded-full px-3 text-[12.5px] font-bold transition-colors ${
              hours === value ? "bg-white text-black" : "bg-[#1a1a1f] text-[var(--muted)] hover:bg-[#24242a]"
            }`}
          >
            {value} {t("h")}
          </button>
        ))}
      </div>
      <div className="mt-2.5 flex gap-2">
        <label className="field flex min-w-0 flex-1 items-center gap-2 px-3">
          <Star size={17} className="text-[var(--stars)]" weight="fill" />
          <input
            type="number"
            min={1}
            value={price}
            placeholder={t("Starting bid")}
            onChange={(event) => setPrice(event.target.value)}
            aria-label={t("Starting bid in stars")}
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <button type="button" className="gold-button" disabled={!valid || start.isPending} onClick={() => start.mutate()}>
          {start.isPending ? "…" : t("Start")}
        </button>
      </div>
      {start.error ? <p className="gift-popup-error">{start.error.message}</p> : null}
    </section>
  );
}

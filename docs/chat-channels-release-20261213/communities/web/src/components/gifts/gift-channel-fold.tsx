"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Megaphone } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Gift } from "@/lib/types";

/**
 * «В канале»: which channel shows this gift. The owner can put it on one of their channels or
 * take it off; anyone else just sees where it is shown.
 */
export function GiftChannelFold({ gift, mine }: { gift: Gift; mine: boolean }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const channels = useQuery({ queryKey: ["my-communities"], queryFn: api.myCommunities, enabled: mine });
  const own = channels.data ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const target = picked ?? own[0]?.slug ?? null;
  const update = useMutation({
    mutationFn: (slug: string | null) => api.setGiftChannel(gift.id, slug),
    onSuccess: async (_next, slug) => {
      await Promise.all(
        [["gifts"], ["gift", gift.id], ["community-gifts"], ...(slug ? [["community-gifts", slug]] : [])].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey })
        )
      );
    }
  });

  if (gift.community_slug) {
    return (
      <section className="gift-fold">
        <h3 className="gift-fold-title">
          <Megaphone size={17} className="text-[var(--link)]" />
          {t("Shown in the community")}
        </h3>
        <div className="mt-2.5 flex items-center gap-2">
          <Link href={`/c/${gift.community_slug}`} className="min-w-0 flex-1 truncate font-semibold text-[var(--link)]">
            {gift.community_title ?? `@${gift.community_slug}`}
          </Link>
          {mine ? (
            <button
              type="button"
              className="gift-outline-button !mt-0 !w-auto px-4"
              disabled={update.isPending}
              onClick={() => update.mutate(null)}
            >
              {update.isPending ? "…" : t("Take off")}
            </button>
          ) : null}
        </div>
        {update.error ? <p className="gift-popup-error">{update.error.message}</p> : null}
      </section>
    );
  }
  if (!mine || !own.length) return null;
  return (
    <section className="gift-fold">
      <h3 className="gift-fold-title">
        <Megaphone size={17} className="text-[var(--link)]" />
        {t("Show in a community")}
      </h3>
      <p className="gift-popup-hint mt-1.5">
        {t("The gift appears in the community while you own it.")}
      </p>
      {own.length > 1 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Community")}>
          {own.map((channel) => (
            <button
              key={channel.slug}
              type="button"
              role="radio"
              aria-checked={target === channel.slug}
              onClick={() => setPicked(channel.slug)}
              className={`min-h-8 rounded-full px-3 text-[12.5px] font-bold transition-colors ${
                target === channel.slug ? "bg-white text-black" : "bg-[#1a1a1f] text-[var(--muted)] hover:bg-[#24242a]"
              }`}
            >
              {channel.title ?? channel.name}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="gift-outline-button mt-3"
        disabled={!target || update.isPending}
        onClick={() => target && update.mutate(target)}
      >
        {update.isPending
          ? "…"
          : own.length === 1
            ? `${t("Show in")} «${own[0].title ?? own[0].name}»`
            : t("Display in this community")}
      </button>
      {update.error ? <p className="gift-popup-error">{update.error.message}</p> : null}
    </section>
  );
}

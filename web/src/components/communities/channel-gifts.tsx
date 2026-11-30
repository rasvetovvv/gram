"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Gift as GiftIcon } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { GiftBackdrop } from "../gifts/gift-art";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import styles from "../gifts/gift-auction.module.css";

/**
 * A channel's «Подарки»: what was sent to the channel and what its owner put on show here,
 * each tile opening that gift's page. A channel cannot own things, so these stay its owner's.
 */
export function ChannelGifts({
  slug,
  isOwner,
  onGift
}: {
  slug: string;
  isOwner: boolean;
  onGift?: () => void;
}) {
  const { t, locale } = useLocale();
  const gifts = useQuery({ queryKey: ["community-gifts", slug], queryFn: () => api.communityGifts(slug) });
  const fmt = (value: number) => value.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");

  if (gifts.isPending) {
    return (
      <div className={`${styles.grid} px-5 pb-4`} aria-busy="true">
        {[0, 1, 2].map((index) => <span key={index} className={`skeleton ${styles.tileSkeleton}`} />)}
      </div>
    );
  }
  const list = gifts.data ?? [];
  if (!list.length) {
    return (
      <div className="empty-state">
        <GiftIcon className="mx-auto mb-3 text-[var(--stars)]" />
        <p className="font-bold text-white">{t("No gifts yet")}</p>
        <p className="text-sm">
          {isOwner
            ? t("Gifts sent to the channel appear here. You can also show your own from a gift's window.")
            : t("Be the first to send a gift to the channel.")}
        </p>
        {onGift ? (
          <button type="button" className="signal-button mt-3" onClick={onGift}>
            <GiftIcon size={17} />
            {t("Send a gift")}
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="px-5 pb-4">
      <div className={styles.grid}>
        {list.map((gift) => (
          <Link key={gift.id} href={`/gift/${gift.id}`} className={styles.tile} aria-label={`${gift.name} #${gift.serial_number}`}>
            <GiftBackdrop
              design={gift.design_slug ?? gift.slug.replace(/-\d+$/, "")}
              pattern={gift.upgraded === false ? null : gift.symbol ?? gift.pattern ?? null}
              accent={gift.accent}
              backdropEdge={gift.backdrop_edge}
              tile={24}
              className={styles.tileBackdrop}
            >
              <span className={styles.ribbon}>#{fmt(gift.serial_number)}</span>
              <GiftImage {...giftArtProps(gift)} bare rounded="" size={76} animate="hover" />
              <span className={styles.from}>
                <span className="max-w-[90px] truncate">{gift.model ?? gift.name}</span>
              </span>
            </GiftBackdrop>
          </Link>
        ))}
      </div>
      {onGift ? (
        <button type="button" className="signal-button mt-4 w-full justify-center" onClick={onGift}>
          <GiftIcon size={17} />
          {t("Send a gift")}
        </button>
      ) : null}
    </div>
  );
}

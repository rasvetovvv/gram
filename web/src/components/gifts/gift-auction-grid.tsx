"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Gavel, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { GiftBackdrop } from "./gift-art";
import { GiftImage, giftArtProps } from "./gift-image";
import styles from "./gift-auction.module.css";

/** The «Аукционы» tab: running lots with their number and «от N», ending soonest first. */
export function GiftAuctionGrid({ onLeave }: { onLeave?: () => void }) {
  const { t, locale } = useLocale();
  const auctions = useQuery({ queryKey: ["gift-auctions"], queryFn: api.giftAuctions, refetchInterval: 30_000 });
  const releases = useQuery({ queryKey: ["gift-releases"], queryFn: api.giftReleases, refetchInterval: 30_000 });
  const fmt = (value: number) => value.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");

  if (auctions.isPending || releases.isPending) {
    return (
      <div className={styles.grid} aria-busy="true">
        {[0, 1, 2, 3, 4, 5].map((index) => <span key={index} className={`skeleton ${styles.tileSkeleton}`} />)}
      </div>
    );
  }
  if (auctions.isError) {
    return (
      <div className="empty-state">
        <p className="font-bold text-white">{t("Couldn't load the auctions")}</p>
        <button type="button" className="quiet-button mt-3" onClick={() => void auctions.refetch()}>{t("Retry")}</button>
      </div>
    );
  }
  const rounds = releases.data ?? [];
  if (!auctions.data.length && !rounds.length) {
    return (
      <div className="empty-state">
        <Gavel className="mx-auto mb-3 text-[var(--stars)]" />
        <p className="font-bold text-white">{t("No auctions right now")}</p>
        <p className="text-sm">{t("Put up your own upgraded gift from its window in your collection.")}</p>
      </div>
    );
  }
  return (
    <div className={styles.grid}>
      {/* GRAM's own round releases first, gold like the reference's, «скоро» until they start. */}
      {rounds.map((release) => (
        <Link
          key={release.id}
          href={`/gift/release/${release.id}`}
          className={styles.tile}
          onClick={onLeave}
          aria-label={`${release.title} · ${t("from")} ${release.min_bid} ★`}
        >
          <span className={`${styles.tileBackdrop} ${styles.releaseHero}`}>
            <span className={`${styles.ribbon} ${release.status === "scheduled" ? styles.soon : styles.round}`}>
              {release.status === "scheduled" ? t("soon") : `${release.current_round}/${release.rounds}`}
            </span>
            <GiftImage {...giftArtProps(release.design)} upgraded={false} bare rounded="" size={76} animate="hover" />
            <span className={styles.from}>
              <Star size={14} weight="fill" />
              <span>
                <small>{t("from")}</small>
                {fmt(Math.max(release.min_bid, release.cutoff ?? 0))}
              </span>
            </span>
          </span>
        </Link>
      ))}
      {auctions.data.map((auction) => (
        <Link
          key={auction.id}
          href={`/gift/auction/${auction.id}`}
          className={styles.tile}
          onClick={onLeave}
          aria-label={`${auction.lot.name} #${auction.lot.serial_number} · ${t("from")} ${auction.next_min_bid} ★`}
        >
          <GiftBackdrop
            design={auction.lot.design_slug}
            pattern={auction.lot.symbol}
            accent={auction.lot.accent}
            backdropEdge={auction.lot.backdrop_edge}
            tile={24}
            className={styles.tileBackdrop}
          >
            <span className={styles.ribbon}>#{fmt(auction.lot.serial_number)}</span>
            <GiftImage {...giftArtProps(auction.lot)} bare rounded="" size={76} animate="hover" />
            <span className={styles.from}>
              <Star size={14} weight="fill" />
              <span>
                <small>{t("from")}</small>
                {fmt(auction.next_min_bid)}
              </span>
            </span>
          </GiftBackdrop>
        </Link>
      ))}
    </div>
  );
}

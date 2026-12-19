"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Gavel, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftAuction } from "@/lib/types";
import { UserAvatar } from "../user-avatar";
import { GiftBackdrop } from "./gift-art";
import { GiftImage, giftArtProps } from "./gift-image";
import styles from "./gift-auction.module.css";

/** «2:48:47» — hours run past a day, as the reference shows a long lot. */
function countdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

/**
 * One lot, after the reference: a hero in the gift's own colours with the timer, the numbers,
 * quick bids, the bid list and how it works. Bids are paid on the spot and returned when beaten.
 */
export function GiftAuctionView({ id }: { id: string }) {
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const auction = useQuery({
    queryKey: ["gift-auction", id],
    queryFn: () => api.giftAuction(id),
    refetchInterval: 10_000
  });
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const item = auction.data;
  const active = item?.status === "active";
  const now = useNow(active);
  const left = item ? new Date(item.ends_at).getTime() - now : 0;
  // The timer ran out on this screen: ask the server once, which settles the lot on read.
  const expired = active && left <= 0;
  const { refetch } = auction;
  useEffect(() => {
    if (expired) void refetch();
  }, [expired, refetch]);

  if (auction.isPending) {
    return (
      <main className={styles.page}>
        <div className={`skeleton ${styles.heroSkeleton}`} />
      </main>
    );
  }
  if (auction.isError || !item) {
    return (
      <main className={styles.page}>
        <div className="empty-state">
          <p className="font-bold text-white">{t("Couldn't open the lot")}</p>
          <p className="text-sm">{auction.error?.message}</p>
          <Link href="/gifts" className="quiet-button mt-3">{t("Back to gifts")}</Link>
        </div>
      </main>
    );
  }

  const fmt = (value: number) => value.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");
  const started = new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(item.started_at));
  const balance = me.data?.stars_balance ?? 0;

  return (
    <main className={styles.page}>
      <GiftBackdrop
        design={item.lot.design_slug}
        pattern={item.lot.symbol}
        accent={item.lot.accent}
        backdropEdge={item.lot.backdrop_edge}
        className={styles.hero}
      >
        <Link href="/gifts" className={styles.back} aria-label={t("Back to gifts")}>
          <ArrowLeft size={20} />
        </Link>
        <GiftImage {...giftArtProps(item.lot)} bare rounded="" size={168} animate="always" />
        <h1 className={styles.title}>
          {item.lot.name} #{fmt(item.lot.serial_number)}
        </h1>
        <p className={styles.sub}>
          {item.lot.model ? `${item.lot.model} · ` : ""}
          {t("sold by")} <Link href={`/u/${item.seller.username}`}>@{item.seller.username}</Link>
        </p>
        <div className={styles.timer}>
          {active ? (
            <>
              <strong>{countdown(left)}</strong>
              <span>{t("until the auction ends")}</span>
            </>
          ) : (
            <>
              <strong>{item.status === "sold" ? t("Sold") : item.status === "cancelled" ? t("Cancelled") : t("No bids")}</strong>
              <span>{t("auction finished")}</span>
            </>
          )}
        </div>
      </GiftBackdrop>

      <dl className={styles.table}>
        <div><dt>{t("Started")}</dt><dd>{started}</dd></div>
        <div><dt>{t("Starting bid")}</dt><dd><Stars value={fmt(item.start_price)} /></dd></div>
        <div>
          <dt>{t("Current bid")}</dt>
          <dd>{item.current_bid ? <Stars value={fmt(item.current_bid)} /> : t("no bids")}</dd>
        </div>
        {active ? (
          <div><dt>{t("Next bid from")}</dt><dd><Stars value={fmt(item.next_min_bid)} /></dd></div>
        ) : item.winner ? (
          <div>
            <dt>{t("Winner")}</dt>
            <dd><Link href={`/u/${item.winner.username}`}>@{item.winner.username}</Link></dd>
          </div>
        ) : null}
      </dl>

      {active ? (
        item.is_mine ? (
          <SellerPanel auction={item} onChange={(next) => queryClient.setQueryData(["gift-auction", id], next)} />
        ) : (
          <BidPanel
            key={item.next_min_bid}
            auction={item}
            balance={balance}
            onBid={async (next) => {
              queryClient.setQueryData(["gift-auction", id], next);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["me"] }),
                queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
                queryClient.invalidateQueries({ queryKey: ["gift-auctions"] })
              ]);
            }}
          />
        )
      ) : null}

      <section className={styles.section}>
        <h2 className={styles.caps}>
          {t("Bids")} · {item.bids_count}
        </h2>
        {item.bids.length ? (
          <ul className={styles.bids}>
            {item.bids.map((bid, index) => (
              <li key={bid.id}>
                <UserAvatar src={bid.bidder.avatar_url} name={bid.bidder.display_name} size={36} ringColor="transparent" />
                <span className="min-w-0 flex-1">
                  <Link href={`/u/${bid.bidder.username}`} className="block truncate font-semibold">
                    {bid.bidder.display_name}
                  </Link>
                  <span className="block text-[12.5px] text-[var(--muted)]">
                    {new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(bid.created_at))}
                    {index === 0 && item.current_bid === bid.amount ? ` · ${active ? t("leading") : t("won")}` : ""}
                  </span>
                </span>
                <Stars value={fmt(bid.amount)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.note}>{t("No bids yet — be the first.")}</p>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.howTitle}><Gavel size={17} /> {t("How it works")}</h2>
        <p className={styles.rule}><b>{t("One lot.")}</b> {t("The gift goes to the highest bid when the timer ends.")}</p>
        <p className={styles.rule}><b>{t("5% step.")}</b> {t("Each new bid is at least 5% higher than the current one; a bid in the last minute extends the lot.")}</p>
        <p className={styles.rule}><b>{t("Refund.")}</b> {t("An outbid bid comes back at once and in full.")}</p>
      </section>
    </main>
  );
}

function Stars({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1 font-semibold">
      <Star size={15} weight="fill" className="text-[var(--stars)]" />
      {value}
    </span>
  );
}

function BidPanel({
  auction,
  balance,
  onBid
}: {
  auction: GiftAuction;
  balance: number;
  onBid: (next: GiftAuction) => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const min = auction.next_min_bid;
  // The reference's four quick sums: the minimum, then a quarter, a half and double above it.
  const quick = [...new Set([min, Math.ceil(min * 1.25), Math.ceil(min * 1.5), min * 2])];
  const [amount, setAmount] = useState(String(min));
  const value = Number(amount);
  const valid = Number.isSafeInteger(value) && value >= min;
  const bid = useMutation({
    mutationFn: () => api.bidGiftAuction(auction.id, value),
    onSuccess: onBid
  });
  const fmt = (n: number) => n.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");
  // Raising your own leading bid only costs the difference: the old bid comes back first.
  const held = auction.leading ? auction.current_bid ?? 0 : 0;
  const short = valid && value > balance + held;
  return (
    <section className={styles.section}>
      <h2 className={styles.caps}>{t("Place a bid")}</h2>
      {auction.leading ? <p className={styles.leading}>{t("Your bid is leading.")}</p> : null}
      <div className={styles.quick}>
        {quick.map((sum) => (
          <button key={sum} type="button" aria-pressed={value === sum} onClick={() => setAmount(String(sum))}>
            {fmt(sum)} <Star size={13} weight="fill" />
          </button>
        ))}
      </div>
      <label className={styles.input}>
        <Star size={17} weight="fill" className="text-[var(--stars)]" />
        <input
          type="number"
          inputMode="numeric"
          min={min}
          value={amount}
          aria-label={t("Your bid in stars")}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      <p className={styles.note}>
        {t("Stars are held until the lot ends. If you are outbid, they come back at once.")} {t("Balance")}: {fmt(balance)} ★.
      </p>
      <button
        type="button"
        className={styles.primary}
        disabled={!valid || short || bid.isPending}
        onClick={() => bid.mutate()}
      >
        {bid.isPending ? t("Placing…") : `${t("Bid")} ${valid ? fmt(value) : fmt(min)} ★`}
      </button>
      {!valid && amount ? <p className={styles.error}>{t("The bid must be at least")} {fmt(min)} ★</p> : null}
      {short ? <p className={styles.error}>{t("Not enough stars in your balance.")}</p> : null}
      {bid.error ? <p className={styles.error} role="alert">{bid.error.message}</p> : null}
    </section>
  );
}

function SellerPanel({ auction, onChange }: { auction: GiftAuction; onChange: (next: GiftAuction) => void }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api.cancelGiftAuction(auction.id),
    onSuccess: async (next) => {
      onChange(next);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-auctions"] })
      ]);
    }
  });
  return (
    <section className={styles.section}>
      <p className={styles.note}>
        {auction.bids_count
          ? t("This is your lot. It can't be withdrawn once someone has bid.")
          : t("This is your lot. While nobody has bid, you can take it back.")}
      </p>
      {auction.bids_count ? null : (
        <button type="button" className={styles.secondary} disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          {cancel.isPending ? t("Cancelling…") : t("Cancel the auction")}
        </button>
      )}
      {cancel.error ? <p className={styles.error} role="alert">{cancel.error.message}</p> : null}
    </section>
  );
}

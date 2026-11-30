"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Gavel, Star, Trophy } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftRelease } from "@/lib/types";
import { UserAvatar } from "../user-avatar";
import { GiftImage, giftArtProps } from "./gift-image";
import styles from "./gift-auction.module.css";

/** «1 д 21:24:23» past a day, «2:48:47» under it. */
function countdown(ms: number, dayLabel: string) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const rest = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return days ? `${days} ${dayLabel} ${String(hours).padStart(2, "0")}:${rest}` : `${hours}:${rest}`;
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
 * A round release, after the reference: a gold hero with the gift, how many it gives and how,
 * a timer to the start or to the round's end, the numbers, a bid form, the bids and the rules.
 */
export function GiftReleaseView({ id }: { id: string }) {
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const release = useQuery({
    queryKey: ["gift-release", id],
    queryFn: () => api.giftRelease(id),
    refetchInterval: 10_000
  });
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const item = release.data;
  const open = item?.status === "scheduled" || item?.status === "active";
  const now = useNow(Boolean(open));
  const target = item?.status === "scheduled" ? item.starts_at : item?.round_ends_at;
  const left = target ? new Date(target).getTime() - now : 0;
  // The clock ran out on this screen: ask once; the server advances the release on read.
  const expired = open && left <= 0;
  const { refetch } = release;
  useEffect(() => {
    if (expired) void refetch();
  }, [expired, refetch]);

  if (release.isPending) {
    return (
      <main className={styles.page}>
        <div className={`skeleton ${styles.heroSkeleton}`} />
      </main>
    );
  }
  if (release.isError || !item) {
    return (
      <main className={styles.page}>
        <div className="empty-state">
          <p className="font-bold text-white">{t("Couldn't open the release")}</p>
          <p className="text-sm">{release.error?.message}</p>
          <Link href="/gifts" className="quiet-button mt-3">{t("Back to gifts")}</Link>
        </div>
      </main>
    );
  }

  const ru = locale === "ru";
  const fmt = (value: number) => value.toLocaleString(ru ? "ru-RU" : "en-US");
  const started = new Intl.DateTimeFormat(ru ? "ru-RU" : "en-US", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(item.starts_at));
  const summary = ru
    ? `${item.total_gifts} ${plural(item.total_gifts, "подарок", "подарка", "подарков")} за ${item.rounds} ${plural(item.rounds, "раунд", "раунда", "раундов")} — лучшим ${item.per_round} ${plural(item.per_round, "ставке", "ставкам", "ставкам")} каждого раунда`
    : `${item.total_gifts} gifts over ${item.rounds} rounds — to the best ${item.per_round} bids of each round`;

  return (
    <main className={styles.page}>
      <section className={`${styles.hero} ${styles.releaseHero}`}>
        <Link href="/gifts" className={styles.back} aria-label={t("Back to gifts")}>
          <ArrowLeft size={20} />
        </Link>
        <GiftImage {...giftArtProps(item.design)} upgraded={false} bare rounded="" size={150} animate="always" />
        <h1 className={styles.title}>{item.title}</h1>
        <p className={styles.sub}>{summary}</p>
        {item.description ? <p className={styles.releaseNote}>{item.description}</p> : null}
        <div className={styles.timer}>
          {open ? (
            <>
              <strong>{countdown(left, ru ? "д" : "d")}</strong>
              <span>{item.status === "scheduled" ? t("until the start") : t("until the round ends")}</span>
            </>
          ) : (
            <>
              <strong>{item.status === "cancelled" ? t("Cancelled") : t("Finished")}</strong>
              <span>{t("release closed")}</span>
            </>
          )}
        </div>
      </section>

      <dl className={styles.table}>
        <div><dt>{t("Starts at")}</dt><dd>{started}</dd></div>
        <div>
          <dt>{t("Current round")}</dt>
          <dd>{Math.max(item.current_round, 1)} {t("of")} {item.rounds}</dd>
        </div>
        <div>
          <dt>{t("Round")}</dt>
          <dd>
            {item.round_minutes} {t("min")}
            {item.extension_seconds ? ` + ${item.extension_seconds} ${t("s for late bids in top")}-${item.per_round}` : ""}
          </dd>
        </div>
        <div><dt>{t("Gifts left")}</dt><dd>{item.gifts_left} {t("of")} {item.total_gifts}</dd></div>
        <div><dt>{t("Minimum bid")}</dt><dd><Stars value={fmt(item.min_bid)} /></dd></div>
        {item.cutoff ? (
          <div><dt>{t("Winning places from")}</dt><dd><Stars value={fmt(item.cutoff)} /></dd></div>
        ) : null}
      </dl>

      {open ? (
        <ReleaseBidForm
          key={`${item.my_bid ?? 0}-${item.min_bid}`}
          release={item}
          balance={me.data?.stars_balance ?? 0}
          onBid={async (next) => {
            queryClient.setQueryData(["gift-release", id], next);
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ["me"] }),
              queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
              queryClient.invalidateQueries({ queryKey: ["gift-releases"] })
            ]);
          }}
        />
      ) : null}
      {item.my_won ? (
        <p className={styles.leading}>
          <Trophy size={15} className="mr-1 inline" />
          {t("You won")} {item.my_won} · <Link href="/gifts" className="underline">{t("open your gifts")}</Link>
        </p>
      ) : null}

      <section className={styles.section}>
        <h2 className={styles.caps}>{t("Bids")} · {item.bids_count}</h2>
        {item.bids.length ? (
          <ul className={styles.bids}>
            {item.bids.map((bid, index) => (
              <li key={bid.id}>
                <span className={styles.rank}>{bid.status === "active" ? index + 1 : "·"}</span>
                <UserAvatar src={bid.bidder.avatar_url} name={bid.bidder.display_name} size={36} ringColor="transparent" />
                <span className="min-w-0 flex-1">
                  <Link href={`/u/${bid.bidder.username}`} className="block truncate font-semibold">
                    {bid.bidder.display_name}
                  </Link>
                  <span className="block text-[12.5px] text-[var(--muted)]">
                    {bid.status === "won"
                      ? `${t("won in round")} ${bid.won_round}`
                      : bid.status === "refunded"
                        ? t("returned")
                        : index < Math.min(item.per_round, item.gifts_left)
                          ? t("in the winning places")
                          : t("carries over")}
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
        <p className={styles.rule}>
          <b>{t("Top")}-{item.per_round}.</b> {t("At the end of each round the gifts go to the")} {item.per_round} {t("highest bids.")}
        </p>
        <p className={styles.rule}>
          <b>{t("Carry-over.")}</b> {t("A bid that falls out of the top automatically takes part in the next round.")}
        </p>
        <p className={styles.rule}>
          <b>{t("Refund.")}</b> {t("Didn't win after the last round — the stars come back in full.")}
        </p>
      </section>
    </main>
  );
}

function plural(count: number, one: string, few: string, many: string) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

function Stars({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1 font-semibold">
      <Star size={15} weight="fill" className="text-[var(--stars)]" />
      {value}
    </span>
  );
}

function ReleaseBidForm({
  release,
  balance,
  onBid
}: {
  release: GiftRelease;
  balance: number;
  onBid: (next: GiftRelease) => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const base = Math.max(release.min_bid, (release.my_bid ?? 0) + 1);
  // The reference's four sums: the minimum, then a quarter, a half and double above it.
  const quick = [...new Set([base, Math.ceil(release.min_bid * 1.25), Math.ceil(release.min_bid * 1.5), release.min_bid * 2])]
    .filter((sum) => sum >= base)
    .slice(0, 4);
  const [amount, setAmount] = useState(String(base));
  const value = Number(amount);
  const valid = Number.isSafeInteger(value) && value >= base;
  const cost = valid ? value - (release.my_bid ?? 0) : 0;
  const short = cost > balance;
  const bid = useMutation({ mutationFn: () => api.bidGiftRelease(release.id, value), onSuccess: onBid });
  const fmt = (n: number) => n.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");
  const heading = release.my_bid
    ? t("Raise your bid")
    : release.status === "scheduled"
      ? t("Early bid")
      : t("Place a bid");
  return (
    <section className={styles.section}>
      <h2 className={styles.caps}>{heading}</h2>
      {release.my_bid ? (
        <p className={styles.leading}>
          {t("Your bid")}: {fmt(release.my_bid)} ★ · {t("place")} {release.my_rank}
        </p>
      ) : null}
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
          min={base}
          value={amount}
          aria-label={t("Your bid in stars")}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      <p className={styles.note}>
        {t("If your bid falls out of the top, it moves to the next round. Didn't win after the final — the stars come back in full.")}{" "}
        {t("Balance")}: {fmt(balance)} ★.
      </p>
      <button type="button" className={styles.primary} disabled={!valid || short || bid.isPending} onClick={() => bid.mutate()}>
        {bid.isPending
          ? t("Placing…")
          : release.my_bid
            ? `${t("Raise to")} ${fmt(valid ? value : base)} ★`
            : `${t("Bid")} ${fmt(valid ? value : base)} ★`}
      </button>
      {release.my_bid && valid ? <p className={styles.note}>{t("You pay only the difference")}: {fmt(cost)} ★</p> : null}
      {!valid && amount ? <p className={styles.error}>{t("The bid must be at least")} {fmt(base)} ★</p> : null}
      {short ? <p className={styles.error}>{t("Not enough stars in your balance.")}</p> : null}
      {bid.error ? <p className={styles.error} role="alert">{bid.error.message}</p> : null}
    </section>
  );
}

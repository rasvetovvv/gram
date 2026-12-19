"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, Share2, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";
import styles from "./invite.module.css";

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * «Пригласить друзей», after the reference: what both sides get, this month's «Перевези друзей»
 * with its prizes and table, my numbers, my link, how it works and who came by it.
 */
export function InviteView() {
  const { t, locale } = useLocale();
  const { notify } = useToast();
  const invites = useQuery({ queryKey: ["invites"], queryFn: api.invites });
  const now = useNow();
  const [copied, setCopied] = useState(false);
  const data = invites.data;
  const ru = locale === "ru";
  const fmt = (value: number) => value.toLocaleString(ru ? "ru-RU" : "en-US");
  const link = data && typeof window !== "undefined" ? `${window.location.origin}/register?ref=${data.code}` : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      notify(t("Couldn't copy the link"), { variant: "error" });
    }
  }
  async function share() {
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "GRAM", text: t("Join me in GRAM"), url: link });
      } else {
        await copy();
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) notify(t("Couldn't share the link"), { variant: "error" });
    }
  }

  const left = data ? Math.max(0, new Date(data.contest_ends_at).getTime() - now) : 0;
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  const ends = data
    ? new Intl.DateTimeFormat(ru ? "ru-RU" : "en-US", { day: "numeric", month: "long" }).format(
        new Date(new Date(data.contest_ends_at).getTime() - 1)
      )
    : "";

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <Link href="/" className={styles.back} aria-label={t("Back")}>
          <ArrowLeft size={20} />
        </Link>
        <h1>{t("Invite friends")}</h1>
      </header>

      <section className={styles.hero}>
        <span className={styles.star} aria-hidden>
          <Star size={64} weight="fill" />
        </span>
        <h2>{t("Bring your people")}</h2>
        <p>
          {ru
            ? `Друг освоится — вам обоим по ${data?.reward_days ?? 3} дня Premium. И ${data?.share_percent ?? 20}% с каждой его покупки звёзд — бессрочно.`
            : `When a friend settles in, you both get ${data?.reward_days ?? 3} days of Premium. And ${data?.share_percent ?? 20}% of every Stars purchase they make — forever.`}
        </p>
      </section>

      {invites.isPending ? (
        <div className={`skeleton ${styles.skeleton}`} />
      ) : invites.isError || !data ? (
        <div className="empty-state">
          <p className="font-bold text-white">{t("Couldn't load your invites")}</p>
          <button type="button" className="quiet-button mt-3" onClick={() => void invites.refetch()}>{t("Retry")}</button>
        </div>
      ) : (
        <>
          <section className={styles.contest}>
            <p className={styles.caps}>
              {t("Contest")} · {ru ? `ещё ${days} д ${hours} ч` : `${days} d ${hours} h left`}
            </p>
            <h3>🚚 {t("Move your friends to GRAM")}</h3>
            <p className={styles.muted}>
              {t("Invite friends by your link. A friend counts once they visit on 3 days and do something — and you both get another 3 days of Premium.")}
            </p>
            <dl className={styles.prizes}>
              {data.prizes.map((prize) => (
                <div key={prize.places}>
                  <dt>{prize.places} {t("place")}</dt>
                  <dd>
                    {prize.stars ? <>{fmt(prize.stars)} <Star size={13} weight="fill" className="text-[var(--stars)]" /> + </> : null}
                    {t("Premium for a month")}
                  </dd>
                </div>
              ))}
            </dl>
            <p className={styles.muted}>
              {ru
                ? `Приз — от ${data.contest_min_friends} засчитанных друзей. Итоги ${ends}.`
                : `A prize needs at least ${data.contest_min_friends} friends who settled in. Results on ${ends}.`}
            </p>
            <ol className={styles.leaders}>
              {data.leaders.map((leader) => (
                <li key={leader.user.id} data-me={leader.place === data.my_place}>
                  <span className={styles.place}>{leader.place}</span>
                  <UserAvatar src={leader.user.avatar_url} name={leader.user.display_name} size={32} ringColor="transparent" />
                  <Link href={`/u/${leader.user.username}`} className="min-w-0 flex-1 truncate font-semibold">
                    {leader.user.display_name}
                  </Link>
                  <b>{leader.qualified}</b>
                  {leader.pending ? <small>+{leader.pending} {t("waiting")}</small> : null}
                </li>
              ))}
            </ol>
            {data.my_place ? null : <p className={styles.muted}>{t("You're not in the table yet — invite your first friend")}</p>}
          </section>

          <section className={styles.stats}>
            <div><b>{fmt(data.came)}</b><span>{t("Came")}</span></div>
            <div><b>{fmt(data.qualified)}</b><span>{t("Settled in")}</span></div>
            <div><b>{fmt(data.earned_stars)}</b><span>{t("Earned")}</span></div>
          </section>

          <section className={styles.card}>
            <p className={styles.caps}>{t("Your link")}</p>
            <p className={styles.link}>{link}</p>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} onClick={() => void copy()}>
                {copied ? <Check size={17} /> : <Copy size={17} />}
                {copied ? t("Copied") : t("Copy")}
              </button>
              <button type="button" className={styles.secondary} onClick={() => void share()}>
                <Share2 size={17} />
                {t("Share")}
              </button>
            </div>
          </section>

          <section className={styles.card}>
            <h3 className={styles.howTitle}>{t("How it works")}</h3>
            <ol className={styles.steps}>
              <li>{t("Your friend opens your link and creates an account.")}</li>
              <li>
                {ru
                  ? `Заходит ${3} дня и пишет, ставит лайки или выкладывает пост — и вам обоим приходит по ${data.reward_days} дня Premium.`
                  : `They visit on 3 days and write, like or post — and you both get ${data.reward_days} days of Premium.`}
              </li>
              <li>
                {ru
                  ? `Когда друг покупает звёзды, ${data.share_percent}% от покупки приходит вам. С каждой, сколько бы их ни было.`
                  : `When your friend buys Stars, ${data.share_percent}% of the purchase comes to you. Every time.`}
              </li>
            </ol>
            <p className={styles.muted}>
              {ru
                ? `Premium не дают за тех, кто так и не начал пользоваться. До ${data.monthly_cap} наград в месяц — в этом месяце ${data.rewards_this_month}.`
                : `No Premium for friends who never start using GRAM. Up to ${data.monthly_cap} rewards a month — ${data.rewards_this_month} this month.`}
            </p>
          </section>

          {data.friends.length ? (
            <section className={styles.card}>
              <p className={styles.caps}>{t("Your friends")} · {data.friends.length}</p>
              <ul className={styles.friends}>
                {data.friends.map((friend) => (
                  <li key={friend.user.id}>
                    <UserAvatar src={friend.user.avatar_url} name={friend.user.display_name} size={40} ringColor="transparent" />
                    <span className="min-w-0 flex-1">
                      <Link href={`/u/${friend.user.username}`} className="block truncate font-semibold">{friend.user.display_name}</Link>
                      <span className="block text-[12.5px] text-[var(--muted)]">
                        {friend.qualified ? t("Settled in") : t("Getting started")}
                        {friend.earned_stars ? ` · +${fmt(friend.earned_stars)} ★` : ""}
                      </span>
                    </span>
                    {friend.qualified ? <Check size={18} className="text-[var(--online)]" /> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </main>
  );
}

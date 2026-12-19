"use client";

import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Crown, Gift, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { nickStyle } from "@/lib/profile-color";
import type { CrownRaceEntry } from "@/lib/types";
import { UserAvatar } from "../user-avatar";

const PLACE_TONE = ["#ffd24b", "#d7dbe6", "#e09a5f"];

/** "3 d 4 h" / "5 h 12 min" until the given moment; empty until the clock has ticked once. */
function useCountdown(until: string | undefined) {
  const { t } = useLocale();
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  if (!until || !now) return "";
  const left = Math.max(0, new Date(until).getTime() - now);
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  const minutes = Math.floor((left % 3_600_000) / 60_000);
  return days ? `${days} ${t("d")} ${hours} ${t("h")}` : `${hours} ${t("h")} ${minutes} ${t("min")}`;
}

function RaceRow({ entry, mine, index }: { entry: CrownRaceEntry; mine: boolean; index: number }) {
  const { t, locale } = useLocale();
  const reduceMotion = useReducedMotion();
  const tone = PLACE_TONE[entry.rank - 1];
  return (
    <motion.li
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: Math.min(index, 12) * 0.03, ease: [0.22, 1, 0.36, 1] }}
      className="border-b border-[var(--line)] last:border-b-0"
      data-mine={mine ? "true" : "false"}
    >
      <Link href={`/u/${entry.user.username}`} className="race-row flex items-center gap-3 px-3.5 py-3">
        <span className="grid w-7 flex-none place-items-center text-[15px] font-bold" style={{ color: tone ?? "var(--muted)" }}>
          {entry.rank === 1 ? <Crown size={20} weight="fill" /> : entry.rank}
        </span>
        <span className="relative flex-none">
          <UserAvatar src={entry.user.avatar_url} name={entry.user.display_name} size={44} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold" style={nickStyle(entry.user)}>
            {entry.user.display_name}
            {mine ? <span className="ml-1.5 text-[12px] font-semibold text-[var(--muted)]">{t("you")}</span> : null}
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-[12.5px] text-[var(--muted)]">
            <Gift size={12} weight="fill" className="text-[#ff7aa2]" />
            {t("Purchases")}: {entry.purchases}
          </span>
        </span>
        <span className="flex flex-none items-center gap-1 text-[15px] font-extrabold">
          <Star size={14} weight="fill" className="text-[var(--stars)]" />
          {entry.stars.toLocaleString(locale === "ru" ? "ru-RU" : "en-US")}
        </span>
      </Link>
    </motion.li>
  );
}

/**
 * The weekly race for the crown: whoever puts the most Stars into gifts this week wears a crown
 * by their name all of next week. Last week's champion, the clock to the finish, my own place and
 * the field.
 */
export function CrownRace() {
  const { t, locale } = useLocale();
  const race = useQuery({ queryKey: ["crown-race"], queryFn: api.crownRace, staleTime: 30_000 });
  const left = useCountdown(race.data?.week_end);
  const champion = race.data?.champion;
  const entries = race.data?.entries ?? [];
  const me = race.data?.me;
  const date = (value: string) =>
    new Date(value).toLocaleDateString(locale === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "long" });

  return (
    <div className="mt-5 grid gap-3">
      <section className="crown-hero">
        <span className="crown-hero-glow" aria-hidden />
        <Crown size={34} weight="fill" className="crown-hero-icon" />
        <h2 className="m-0 text-[22px] font-black tracking-[-0.02em]">{t("Race for the crown")}</h2>
        <p className="m-0 mt-1 max-w-[440px] text-[13.5px] leading-[1.45] text-white/70">
          {t("Whoever puts the most Stars into gifts this week — buying, giving, upgrading — wears the crown all of next week.")}
        </p>
        <span className="crown-hero-clock">
          {t("Finish in")} <b className="tabular">{left || "…"}</b>
        </span>
      </section>

      {champion ? (
        <Link href={`/u/${champion.user.username}`} className="crown-champion">
          <span className="relative flex-none">
            <Crown size={20} weight="fill" className="forbes-crown absolute -top-4 left-1/2 -translate-x-1/2 text-[#ffd24b]" />
            <span className="block rounded-full p-[3px]" style={{ background: "linear-gradient(160deg, #ffd24b, #9a6a12)" }}>
              <UserAvatar src={champion.user.avatar_url} name={champion.user.display_name} size={56} ringColor="var(--canvas)" />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-[#ffd24b]">{t("Last week's champion")}</span>
            <span className="block truncate text-[17px] font-extrabold" style={nickStyle(champion.user)}>{champion.user.display_name}</span>
            <span className="block text-[12.5px] text-[var(--muted)]">
              {t("Wears the crown until")} {date(champion.until)}
            </span>
          </span>
          <span className="flex flex-none items-center gap-1 text-[15px] font-extrabold">
            <Star size={14} weight="fill" className="text-[var(--stars)]" />
            {champion.stars.toLocaleString(locale === "ru" ? "ru-RU" : "en-US")}
          </span>
        </Link>
      ) : (
        <p className="crown-note">{t("The crown is free: last week nobody won it.")}</p>
      )}

      {race.data?.hidden ? (
        <p className="crown-note">{t("Your balance is hidden, so you are not in the race. Show it in settings to take part.")}</p>
      ) : me ? (
        <p className="crown-note crown-note-me">
          {t("You are")} <b>#{me.rank}</b> · <Star size={13} weight="fill" className="inline text-[var(--stars)]" /> {me.stars.toLocaleString(locale === "ru" ? "ru-RU" : "en-US")}
          {entries[0] && entries[0].user.id !== me.user.id ? (
            <> · {t("to the lead")} <b>{(entries[0].stars - me.stars + 1).toLocaleString(locale === "ru" ? "ru-RU" : "en-US")} ★</b></>
          ) : null}
        </p>
      ) : race.data ? (
        <Link href="/gifts" className="crown-note crown-note-cta">
          <Gift size={16} weight="fill" className="text-[#ff7aa2]" />
          {t("You are not in the race yet — send someone a gift")}
        </Link>
      ) : null}

      {race.isLoading ? (
        <p className="mt-6 text-center text-[var(--muted)]">{t("Loading…")}</p>
      ) : entries.length ? (
        <ol className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-0 overflow-hidden rounded-[20px] bg-[var(--surface)] p-0 shadow-[inset_0_0_0_1px_var(--line)]">
          {entries.map((entry, index) => (
            <RaceRow key={entry.user.id} entry={entry} mine={entry.user.id === me?.user.id} index={index} />
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-center text-[var(--muted)]">{t("Nobody has started this week yet.")}</p>
      )}
    </div>
  );
}

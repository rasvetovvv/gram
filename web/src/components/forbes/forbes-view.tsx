"use client";

import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import { Crown, Gift, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { nickStyle } from "@/lib/profile-color";
import type { ForbesEntry } from "@/lib/types";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import { starsInUsd } from "../profile/balance-card";
import { UserAvatar } from "../user-avatar";
import { CrownRace } from "./crown-race";

/** Thousands as "172 тыс." / "4,3 млн", the way the reference abbreviates a fortune. */
function short(value: number, locale: string) {
  return new Intl.NumberFormat(locale === "ru" ? "ru-RU" : "en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}

/** Each title wears its own colour, so a line is read before its number. */
const TITLE_TONE: Record<string, string> = {
  "Олигарх": "#ffd24b",
  "Магнат": "#7fd1ff",
  "Кит": "#6ea8ff",
  "Акула": "#9aa7ff",
  "Инвестор": "#7ee0a6",
  "Новичок": "#a3a3b5"
};

function TitlePill({ title }: { title: string }) {
  const tone = TITLE_TONE[title] ?? "#a3a3b5";
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-[2px] text-[11.5px] font-bold"
      style={{ color: tone, background: `color-mix(in srgb, ${tone} 16%, transparent)` }}
    >
      {title}
    </span>
  );
}

function GiftStack({ entry, size = 22 }: { entry: ForbesEntry; size?: number }) {
  if (!entry.top_gifts.length) return null;
  return (
    <span className="flex items-center">
      {entry.top_gifts.map((gift, index) => (
        <span
          key={gift.id}
          className="grid place-items-center overflow-hidden rounded-full bg-[var(--surface-raised)] shadow-[0_0_0_2px_var(--canvas)]"
          style={{ width: size + 4, height: size + 4, marginLeft: index ? -6 : 0, zIndex: 3 - index }}
        >
          <GiftImage {...giftArtProps(gift)} size={size} bare />
        </span>
      ))}
      {entry.gifts_count > entry.top_gifts.length ? (
        <span className="ml-1.5 text-[12px] font-semibold text-[var(--muted)]">+{entry.gifts_count - entry.top_gifts.length}</span>
      ) : null}
    </span>
  );
}

/** One of the three on the podium: the first raised in the middle with a crown. */
function PodiumPlace({ entry, place, delay }: { entry: ForbesEntry; place: 1 | 2 | 3; delay: number }) {
  const { locale } = useLocale();
  const reduceMotion = useReducedMotion();
  const tone = place === 1 ? "#ffd24b" : place === 2 ? "#d7dbe6" : "#e09a5f";
  return (
    <motion.div
      className="flex min-w-0 flex-1 flex-col items-center"
      initial={reduceMotion ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 220, damping: 22, delay }}
    >
      <Link href={`/u/${entry.user.username}`} className="flex min-w-0 max-w-full flex-col items-center gap-1 text-center">
        <span className="relative">
          {place === 1 ? (
            <Crown size={22} weight="fill" className="forbes-crown absolute -top-5 left-1/2 -translate-x-1/2 text-[#ffd24b]" />
          ) : null}
          <span className="block rounded-full p-[3px]" style={{ background: `linear-gradient(160deg, ${tone}, color-mix(in srgb, ${tone} 40%, #000))` }}>
            <UserAvatar src={entry.user.avatar_url} name={entry.user.display_name} size={place === 1 ? 76 : 62} ringColor="var(--canvas)" />
          </span>
        </span>
        <span className="mt-1 max-w-full truncate text-[14px] font-bold" style={nickStyle(entry.user)}>{entry.user.display_name}</span>
        <span className="flex items-center gap-1 text-[15px] font-extrabold">
          <Star size={14} weight="fill" className="text-[var(--stars)]" />
          {short(entry.total, locale)}
        </span>
        <TitlePill title={entry.title} />
        <GiftStack entry={entry} size={20} />
      </Link>
      <span
        className="forbes-step mt-2 grid w-full place-items-center rounded-t-[16px] text-[28px] font-black"
        data-place={place}
        style={{ color: tone, boxShadow: `inset 0 2px 0 ${tone}` }}
      >
        {place}
      </span>
    </motion.div>
  );
}

/**
 * The wealth ranking: Stars on the wallet plus what the collection is worth.
 *
 * The top three stand on a podium, the rest follow as a list; every line names its title,
 * the gifts that make up most of the value and the total in Stars and in dollars.
 */
export function ForbesView({ initialTab = "fortune" }: { initialTab?: "fortune" | "race" }) {
  const { t, locale } = useLocale();
  const reduceMotion = useReducedMotion();
  const [tab, setTab] = useState(initialTab);
  const ranking = useQuery({ queryKey: ["forbes"], queryFn: api.forbes, staleTime: 60_000, enabled: tab === "fortune" });
  const choose = (next: "fortune" | "race") => {
    setTab(next);
    // The tab lives in the address too, so a link to the race opens the race.
    window.history.replaceState(null, "", next === "race" ? "/forbes?tab=race" : "/forbes");
  };
  const entries = ranking.data?.entries ?? [];
  const [first, second, third] = entries;
  const rest = entries.slice(3);

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 pb-16 pt-6">
      <p className="m-0 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[#ffd24b]">GRAM · {t("Wealth ranking")}</p>
      <h1 className="m-0 mt-1 text-[2.1rem] font-black tracking-[-0.03em]">{t("Forbes")}</h1>

      <div className="forbes-tabs" role="tablist" aria-label={t("Forbes")}>
        <button type="button" role="tab" aria-selected={tab === "fortune"} onClick={() => choose("fortune")}>
          <Star size={14} weight="fill" />
          {t("Fortune")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "race"} onClick={() => choose("race")}>
          <Crown size={14} weight="fill" />
          {t("Race for the crown")}
        </button>
      </div>

      {tab === "race" ? (
        <CrownRace />
      ) : (
      <>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-[18px] bg-[var(--surface)] p-3.5 shadow-[inset_0_0_0_1px_var(--line)]">
          <span className="block text-[12.5px] text-[var(--muted)]">{t("Top-100 fortune")}</span>
          <span className="mt-1 flex items-center gap-1.5 text-[20px] font-extrabold">
            <Star size={18} weight="fill" className="text-[var(--stars)]" />
            {short(ranking.data?.total_top ?? 0, locale)}
          </span>
        </div>
        <div className="rounded-[18px] bg-[var(--surface)] p-3.5 shadow-[inset_0_0_0_1px_var(--line)]">
          <span className="block text-[12.5px] text-[var(--muted)]">{t("In dollars")}</span>
          <span className="mt-1 block text-[20px] font-extrabold">≈ {starsInUsd(ranking.data?.total_top ?? 0)}</span>
        </div>
      </div>

      {ranking.isLoading ? (
        <p className="mt-10 text-center text-[var(--muted)]">{t("Loading…")}</p>
      ) : !entries.length ? (
        <p className="mt-10 text-center text-[var(--muted)]">{t("Nobody here yet.")}</p>
      ) : (
        <>
          <div className="mt-10 flex items-end gap-2">
            {second ? <PodiumPlace entry={second} place={2} delay={0.08} /> : <span className="flex-1" />}
            {first ? <PodiumPlace entry={first} place={1} delay={0} /> : null}
            {third ? <PodiumPlace entry={third} place={3} delay={0.16} /> : <span className="flex-1" />}
          </div>

          <ol className="m-0 mt-4 grid list-none gap-0 overflow-hidden rounded-[20px] bg-[var(--surface)] p-0 shadow-[inset_0_0_0_1px_var(--line)]">
            {rest.map((entry, index) => (
              <motion.li
                key={entry.user.id}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: Math.min(index, 12) * 0.03, ease: [0.22, 1, 0.36, 1] }}
                className="border-b border-[var(--line)] last:border-b-0"
              >
                <Link href={`/u/${entry.user.username}`} className="forbes-row flex items-center gap-3 px-3.5 py-3">
                  <span className="w-6 flex-none text-center text-[15px] font-bold text-[var(--muted)]">{entry.rank}</span>
                  <UserAvatar src={entry.user.avatar_url} name={entry.user.display_name} size={46} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold" style={nickStyle(entry.user)}>{entry.user.display_name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <TitlePill title={entry.title} />
                      <GiftStack entry={entry} />
                    </span>
                    <span className="mt-0.5 flex items-center gap-2 text-[12px] text-[var(--muted)]">
                      <span className="inline-flex items-center gap-0.5"><Star size={11} weight="fill" className="text-[var(--stars)]" />{short(entry.stars, locale)}</span>
                      <span className="inline-flex items-center gap-0.5"><Gift size={11} weight="fill" className="text-[#ff7aa2]" />{short(entry.gifts_value, locale)}</span>
                    </span>
                  </span>
                  <span className="flex-none text-right">
                    <span className="flex items-center justify-end gap-1 text-[15px] font-extrabold">
                      <Star size={14} weight="fill" className="text-[var(--stars)]" />
                      {short(entry.total, locale)}
                    </span>
                    <span className="block text-[12px] text-[var(--muted)]">≈ {starsInUsd(entry.total)}</span>
                  </span>
                </Link>
              </motion.li>
            ))}
          </ol>
        </>
      )}
      </>
      )}
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check, Crown, Gift as GiftIcon, Lock, Snowflake, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { PassReward } from "@/lib/types";
import { useToast } from "../ui/toast";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import styles from "./pass.module.css";

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * Winter Pass, after the reference: a winter hero with the top reward and the price, the time
 * left, the season's passes, the level track, a present for a friend, Lite, what it all comes
 * to, and the tasks that move you along.
 */
export function PassView() {
  const { t, locale } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const pass = useQuery({ queryKey: ["season-pass"], queryFn: api.seasonPass });
  const now = useNow();
  const [friend, setFriend] = useState("");
  const [period, setPeriod] = useState<"day" | "week">("day");
  const buy = useMutation({
    mutationFn: ({ product, giftTo }: { product: "full" | "full_plus" | "lite"; giftTo?: string }) =>
      api.buySeasonPass(product, giftTo),
    onSuccess: async (next, variables) => {
      queryClient.setQueryData(["season-pass"], next);
      if (variables.giftTo) {
        setFriend("");
        notify(t("Winter Pass sent"), { variant: "success", detail: `@${variables.giftTo}` });
      } else {
        notify(t("Winter Pass is yours"), { variant: "success" });
      }
      await Promise.all(["me", "stars-wallet", "gifts"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    },
    onError: (error: Error) => notify(t("Couldn't buy the pass"), { variant: "error", detail: error.message })
  });

  const data = pass.data;
  const ru = locale === "ru";
  const fmt = (value: number) => value.toLocaleString(ru ? "ru-RU" : "en-US");

  if (pass.isPending) {
    return (
      <main className={styles.page}>
        <div className={`skeleton ${styles.skeleton}`} />
      </main>
    );
  }
  if (pass.isError || !data) {
    return (
      <main className={styles.page}>
        <div className="empty-state">
          <p className="font-bold text-white">{t("Couldn't open Winter Pass")}</p>
          <button type="button" className="quiet-button mt-3" onClick={() => void pass.refetch()}>{t("Retry")}</button>
        </div>
      </main>
    );
  }

  const left = Math.max(0, new Date(data.ends_at).getTime() - now);
  const clock = [
    [Math.floor(left / 86_400_000), ru ? "дн" : "d"],
    [Math.floor((left % 86_400_000) / 3_600_000), ru ? "ч" : "h"],
    [Math.floor((left % 3_600_000) / 60_000), ru ? "мин" : "min"],
    [Math.floor((left % 60_000) / 1000), ru ? "сек" : "s"]
  ] as const;
  const legendary = data.full_track[data.full_track.length - 1];
  const soldOut = data.sold >= data.max_passes;
  const totalStars = data.full_track.reduce((sum, reward) => sum + (reward.kind === "stars" ? reward.amount : 0), 0);
  const premiumDays = data.full_track.reduce((sum, reward) => sum + (reward.kind === "premium" ? reward.amount : 0), 0);
  const gifts = data.full_track.filter((reward) => reward.kind === "gift");
  const starsBy = (level: number) =>
    data.full_track.reduce((sum, reward) => sum + (reward.kind === "stars" && reward.level <= level ? reward.amount : 0), 0);
  const xpInLevel = data.xp % data.xp_per_level;
  const tasks = data.tasks.filter((task) => task.period === period);
  const buyLabel = (product: "full" | "full_plus" | "lite") => (
    <span>
      {fmt(data.prices[product])} <Star size={14} weight="fill" />
    </span>
  );

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <span className={styles.garland} aria-hidden />
        <div className={styles.heroText}>
          <span className={styles.season}><Snowflake size={13} /> {ru ? `Сезон ${data.number}` : `Season ${data.number}`} · Winter Pass</span>
          <h1>{data.title}</h1>
          <p>{ru ? `${data.levels} уровней · до ${new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(new Date(data.ends_at))} · подарки, звёзды и Premium до самого Нового года` : `${data.levels} levels · gifts, stars and Premium all the way to the New Year`}</p>

          <div className={styles.offer}>
            <span className={styles.rarity}>{t("Legendary")} · {t("level")} {legendary.level}</span>
            <strong>{rewardLabel(legendary, ru, fmt)}</strong>
            {data.has_full ? (
              <div className={styles.mine}>
                <div className="flex items-baseline justify-between gap-2">
                  <b>{t("Level")} {data.level_full}</b>
                  <span>{fmt(xpInLevel)} / {fmt(data.xp_per_level)} XP</span>
                </div>
                <span className={styles.bar}><i style={{ width: `${(xpInLevel / data.xp_per_level) * 100}%` }} /></span>
                {data.full_bonus ? <small>+{data.full_bonus} {t("levels from the start")}</small> : null}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.buy}
                  disabled={!data.open || soldOut || buy.isPending}
                  onClick={() => buy.mutate({ product: "full" })}
                >
                  {soldOut ? t("Sold out") : t("Buy the pass")} {buyLabel("full")}
                </button>
                <button
                  type="button"
                  className={styles.buyAlt}
                  disabled={!data.open || soldOut || buy.isPending}
                  onClick={() => buy.mutate({ product: "full_plus" })}
                >
                  {ru ? `С ${data.bonus_levels} уровнями сразу` : `With ${data.bonus_levels} levels at once`} {buyLabel("full_plus")}
                </button>
              </>
            )}
          </div>
        </div>
        <div className={styles.ring} aria-hidden>
          <span className={styles.crown}><Crown size={34} weight="fill" /></span>
        </div>
        <aside className={styles.side}>
          <div className={styles.panel}>
            <p className={styles.caps}>{t("Until the season ends")}</p>
            <div className={styles.clock}>
              {clock.map(([value, unit]) => (
                <span key={unit}><b>{String(value).padStart(2, "0")}</b><small>{unit}</small></span>
              ))}
            </div>
          </div>
          <div className={styles.panel}>
            <p className={styles.caps}>
              {t("Season passes")} <b>{data.sold} {t("of")} {data.max_passes}</b>
            </p>
            <div className={styles.dots} aria-label={`${data.sold} / ${data.max_passes}`}>
              {Array.from({ length: data.max_passes }, (_, index) => (
                <i key={index} data-sold={index < data.sold} />
              ))}
            </div>
          </div>
        </aside>
      </section>

      <Track rewards={data.full_track} level={data.has_full ? data.level_full : 0} owned={data.has_full} />

      <section className={styles.card}>
        <h2>🎁 {t("Give Winter Pass to a friend")}</h2>
        <p className={styles.muted}>{t("You pay — the pass is with your friend at once: all 100 levels of rewards. They're told it's from you.")}</p>
        <form
          className={styles.giftForm}
          onSubmit={(event) => {
            event.preventDefault();
            if (friend.trim()) buy.mutate({ product: "full", giftTo: friend.trim().replace(/^@/, "") });
          }}
        >
          <label className={styles.input}>
            <span>@</span>
            <input value={friend} onChange={(event) => setFriend(event.target.value)} placeholder="username" autoCapitalize="off" spellCheck={false} aria-label={t("Friend's username")} />
          </label>
          <button type="submit" className={styles.buyAlt} disabled={!friend.trim() || !data.open || soldOut || buy.isPending}>
            {t("Give")} {buyLabel("full")}
          </button>
        </form>
      </section>

      <section className={styles.card}>
        <h2>Winter Pass Lite</h2>
        <p className={styles.muted}>{t("For those who find the full pass too much. A reward every 5 levels. The tasks are shared with the full pass — you can hold both.")}</p>
        {data.has_lite ? (
          <p className={styles.owned}><Check size={16} /> {t("Lite is yours")} · {t("level")} {data.level_lite}</p>
        ) : (
          <button type="button" className={styles.buy} disabled={!data.open || buy.isPending} onClick={() => buy.mutate({ product: "lite" })}>
            {t("Buy Lite")} {buyLabel("lite")}
          </button>
        )}
        <Track rewards={data.lite_track} level={data.has_lite ? data.level_lite : 0} owned={data.has_lite} compact />
      </section>

      <section className={styles.card}>
        <h2>{ru ? `Что вы получите за ${fmt(data.prices.full)} ★` : `What you get for ${fmt(data.prices.full)} ★`}</h2>
        <p className={styles.muted}>{t("You pay once. After that the rewards pile up while you use GRAM.")}</p>
        <p className={styles.big}>{fmt(totalStars)} <Star size={22} weight="fill" className="text-[var(--stars)]" /></p>
        <div className={styles.milestones}>
          {[25, 50, 75, 100].map((level) => (
            <span key={level}><small>{ru ? `к ${level} уровню` : `by level ${level}`}</small><b>{fmt(starsBy(level))}</b></span>
          ))}
        </div>
        <p className={styles.caps}>{gifts.length} {t("gifts from the winter collection")}</p>
        <div className={styles.giftRow}>
          {gifts.map((reward) =>
            reward.gift ? (
              <span key={reward.level} className={styles.giftCell}>
                <GiftImage {...giftArtProps(reward.gift)} upgraded={false} bare rounded="" size={56} animate="hover" />
                <b>{reward.gift.name}</b>
                <small>{t("level")} {reward.level}</small>
              </span>
            ) : null
          )}
        </div>
        <div className={styles.facts}>
          <span><b>{data.levels}</b>{t("levels with rewards — none empty")}</span>
          <span><b>{premiumDays} {ru ? "дн." : "d"}</b>GRAM Premium</span>
        </div>
      </section>

      <section className={styles.card}>
        <h2>{t("Tasks")}</h2>
        <p className={styles.muted}>
          {data.has_full || data.has_lite
            ? t("What counts is what you do for others: likes and comments on other people's posts, messages, new follows. Open this page to collect.")
            : t("Experience comes with the pass. Here is what awaits you:")}
        </p>
        <div className={styles.tabs} role="tablist">
          {(["day", "week"] as const).map((key) => (
            <button key={key} type="button" role="tab" aria-selected={period === key} onClick={() => setPeriod(key)}>
              {key === "day" ? t("Today") : t("Week")}
            </button>
          ))}
        </div>
        <ul className={styles.tasks}>
          {tasks.map((task) => (
            <li key={task.key} data-done={task.done}>
              <span className="min-w-0 flex-1">
                <b>{task.title}</b>
                {task.hint ? <small>{task.hint}</small> : null}
                {task.target > 1 ? <small>{task.progress} {t("of")} {task.target}</small> : null}
              </span>
              <span className={styles.xp}>{task.done ? <Check size={15} /> : null}+{task.xp} XP</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function rewardLabel(reward: PassReward, ru: boolean, fmt: (value: number) => string) {
  if (reward.kind === "stars") return `${fmt(reward.amount)} ${ru ? "звёзд" : "stars"}`;
  if (reward.kind === "premium") return `+${reward.amount} ${ru ? "дн." : "d"} Premium`;
  return reward.gift?.name ?? (ru ? "Подарок" : "Gift");
}

function Track({ rewards, level, owned, compact = false }: { rewards: PassReward[]; level: number; owned: boolean; compact?: boolean }) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const fmt = (value: number) => value.toLocaleString(ru ? "ru-RU" : "en-US");
  return (
    <div className={`${styles.track} ${compact ? styles.trackCompact : ""}`}>
      {rewards.map((reward) => {
        const reached = owned && reward.level <= level;
        return (
          <span key={reward.level} className={styles.tile} data-kind={reward.kind} data-reached={reached}>
            <span className={styles.tileTop}>
              <small>{reward.level}</small>
              {reward.claimed ? <Check size={12} /> : reached ? null : <Lock size={12} />}
            </span>
            {reward.kind === "gift" && reward.gift ? (
              <GiftImage {...giftArtProps(reward.gift)} upgraded={false} bare rounded="" size={44} animate="still" />
            ) : reward.kind === "premium" ? (
              <b className={styles.premium}>+{reward.amount} {ru ? "дн." : "d"}<br />Premium</b>
            ) : (
              <>
                <Star size={22} weight="fill" className={styles.starIcon} />
                <b>{fmt(reward.amount)}</b>
              </>
            )}
            {reward.kind === "gift" ? <GiftIcon size={11} className={styles.giftMark} /> : null}
          </span>
        );
      })}
    </div>
  );
}

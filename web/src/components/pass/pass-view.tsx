"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { Ticket } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Award, Check, ChevronLeft, ChevronRight, Crown, Gift as GiftIcon, Lock, Snowflake, Sparkles, Star, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { nickStyle } from "@/lib/profile-color";
import type { PassCosmetic, PassReward, PassState } from "@/lib/types";
import { useUiStore } from "@/store/ui";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import { BadgePickerSheet } from "../profile/badge-picker-sheet";
import { BadgeDetailPopover } from "../profile/badge-detail";
import { CardFrameArt } from "../profile/card-frame-art";
import { useToast } from "../ui/toast";
import styles from "./pass.module.css";

type Product = keyof PassState["prices"];
type Order = { product: Product; giftTo?: string };
type Language = { ru: boolean; fmt: (amount: number) => string };
type Period = PassState["tasks"][number]["period"];
const passQueryKey = ["season-pass"] as const;
const passMutationScope = { id: "season-pass-actions" };

function useUpdatePass() {
  const client = useQueryClient();
  return async (next: PassState) => {
    await client.cancelQueries({ queryKey: passQueryKey });
    client.setQueryData(passQueryKey, next);
  };
}

function useLanguage(): Language {
  const { locale } = useLocale();
  return { ru: locale === "ru", fmt: (amount) => amount.toLocaleString(locale === "ru" ? "ru-RU" : "en-US") };
}

export function PassView() {
  const { t } = useLocale();
  const { ru, fmt } = useLanguage();
  const { notify } = useToast();
  const openTopUp = useUiStore((state) => state.openTopUp);
  const client = useQueryClient();
  const updatePass = useUpdatePass();
  const pass = useQuery({ queryKey: passQueryKey, queryFn: ({ signal }) => api.seasonPass(signal), refetchInterval: 60_000 });
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const [friend, setFriend] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [previewLevel, setPreviewLevel] = useState<number>();
  const [litePreviewLevel, setLitePreviewLevel] = useState<number>();
  const purchaseTrigger = useRef<HTMLElement | null>(null);
  const buy = useMutation({
    scope: passMutationScope,
    mutationFn: ({ product, giftTo }: Order) => api.buySeasonPass(product, giftTo),
    onSuccess: async (next, variables) => {
      await updatePass(next);
      setOrder(null);
      if (variables.giftTo) setFriend("");
      notify(t(variables.giftTo ? "Winter Pass sent" : "Winter Pass is yours"), {
        variant: "success",
        detail: variables.giftTo ? `@${variables.giftTo}` : undefined,
      });
      await Promise.all(
        ["me", "stars-wallet", "gifts", "profile", "my-badges"].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
    onError: () => void pass.refetch(),
  });
  const data = pass.data;
  const progress = data?.xp;
  const hasPass = Boolean(data?.has_full || data?.has_lite);
  useEffect(() => {
    if (!hasPass) return;
    void Promise.all(["me", "stars-wallet", "gifts", "profile", "my-badges"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  }, [client, hasPass, progress]);
  if (!data) {
    return (
      <div className={styles.page} data-page-width="full">
        {pass.isError ? (
          <div className={styles.section} role="alert">
            <h1>{t("Couldn't open Winter Pass")}</h1>
            <button type="button" className={styles.secondary} onClick={() => void pass.refetch()}>{t("Retry")}</button>
          </div>
        ) : <div className={`skeleton ${styles.skeleton}`} role="status" aria-label={ru ? "Загружаем Winter Pass" : "Loading Winter Pass"} />}
      </div>
    );
  }

  const soldOut = data.sold >= data.max_passes;
  const featured = data.full_track.find((reward) => reward.level === previewLevel) ?? data.full_track.at(-1);
  const litePreview = data.lite_track.find((reward) => reward.level === litePreviewLevel);
  const giftUsername = friend.trim().replace(/^@+/, "").toLowerCase();
  const validRecipient = Boolean(giftUsername && giftUsername !== me.data?.username.toLowerCase());
  const balance = me.data?.stars_balance;
  const missing = order && balance !== undefined ? Math.max(0, data.prices[order.product] - balance) : 0;
  const orderAvailable = order && data.open && (order.product === "lite" ? !data.has_lite : !soldOut && (order.giftTo || !data.has_full));
  function choose(next: Order) {
    purchaseTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    buy.reset();
    setOrder(next);
  }
  const closeOrder = () => { if (!buy.isPending) setOrder(null); };

  return (
    <div className={styles.page} data-page-width="full">
      <div className={styles.stage}>
        <div className={styles.stageBody}>
          <section className={styles.hero} aria-labelledby="pass-title">
            <div className={styles.heroCopy}>
              <h1 id="pass-title">Winter Pass</h1>
              <p className={styles.seasonName}>{ru ? `Сезон ${data.number} · ${data.title}` : `Season ${data.number} · Winter`}</p>
              <p className={styles.lead}>{ru ? `${data.levels} уровней. Звёзды, Premium, подарки и оформление профиля.` : `${data.levels} levels of Stars, Premium, gifts, and profile cosmetics.`}</p>
              {data.has_full ? (
                <Progress level={data.level_full} data={data} />
              ) : (
                <div className={styles.purchaseOptions}>
                  <button type="button" className={styles.primary} disabled={!data.open || soldOut || buy.isPending} onClick={() => choose({ product: "full" })}>
                    {t("Buy the pass")} <Price amount={data.prices.full} fmt={fmt} />
                  </button>
                  <button type="button" className={styles.secondary} disabled={!data.open || soldOut || buy.isPending} onClick={() => choose({ product: "full_plus" })}>
                    {ru ? `Сразу ${data.bonus_levels} уровней` : `Start with ${data.bonus_levels} levels`} <Price amount={data.prices.full_plus} fmt={fmt} />
                  </button>
                  {(!data.open || soldOut) && <p className={styles.availability}>{soldOut ? t("Sold out") : ru ? "Покупка доступна во время сезона" : "Available during the season"}</p>}
                </div>
              )}
            </div>
            {featured && <FeaturedReward reward={featured} />}
          </section>
          <SeasonStatus data={data} />
        </div>
        <section id="pass-rewards" className={styles.fullTrack} aria-label={ru ? "Награды полного пропуска" : "Full pass rewards"}>
          <Track rewards={data.full_track} level={data.level_full} owned={data.has_full} selected={featured?.level} onSelect={setPreviewLevel} />
        </section>
      </div>
      <div className={styles.details}>
        <nav className={styles.shortcuts} aria-label={ru ? "Разделы Winter Pass" : "Winter Pass sections"}>
          <a href="#pass-overview">{ru ? "Сводка наград" : "Reward overview"}</a>
          <a href="#pass-lite">Lite</a>
          <a href="#pass-tasks">{t("Tasks")}</a>
          <a href="#pass-gift">{ru ? "Подарить" : "Give as a gift"}</a>
          <a href="#pass-wardrobe">{ru ? "Шкаф" : "Wardrobe"}</a>
          {data.payday && <a href="#pass-payday">PayDay</a>}
        </nav>
        <section id="pass-gift" className={`${styles.section} ${styles.offerSection}`}>
          <header className={styles.sectionHeader}>
            <h2><GiftIcon size={23} /> {t("Give Winter Pass to a friend")}</h2>
            <p>{ru ? "Друг получит полный пропуск и уведомление от вашего имени." : "Your friend gets the full pass and a notification from you."}</p>
          </header>
          <form className={styles.giftForm} onSubmit={(event) => {
            event.preventDefault();
            if (validRecipient && data.open && !soldOut && !buy.isPending) choose({ product: "full", giftTo: giftUsername });
          }}>
            <label className={styles.input}>
              <span aria-hidden>@</span>
              <input value={friend} onChange={(event) => setFriend(event.target.value)} placeholder="username" maxLength={67} autoCapitalize="off" spellCheck={false} aria-label={t("Friend's username")} />
            </label>
            <button type="submit" className={styles.secondary} disabled={!validRecipient || !data.open || soldOut || buy.isPending}>
              {t("Give")} <Price amount={data.prices.full} fmt={fmt} />
            </button>
          </form>
          {soldOut && <p className={styles.availability}>{t("Sold out")}</p>}
        </section>
        <section id="pass-lite" className={`${styles.section} ${styles.offerSection}`}>
          <header className={styles.sectionHeader}>
            <h2>Winter Pass Lite</h2>
            <p>{ru ? "Награда каждые 5 уровней. Можно проходить вместе с Winter Pass." : "A reward every 5 levels. Can be used alongside Winter Pass."}</p>
          </header>
          <div className={styles.lite}>
            {data.has_lite ? <Progress level={data.level_lite} data={data} lite /> : (
              <button type="button" className={styles.primary} disabled={!data.open || buy.isPending} onClick={() => choose({ product: "lite" })}>
                {t("Buy Lite")} <Price amount={data.prices.lite} fmt={fmt} />
              </button>
            )}
            {litePreview && <p role="status">{t("Level")} {litePreview.level} · {rewardText(litePreview, ru, fmt)}</p>}
          </div>
          <Track rewards={data.lite_track} level={data.level_lite} owned={data.has_lite} selected={litePreviewLevel} onSelect={setLitePreviewLevel} />
        </section>
        <section id="pass-overview" className={styles.section} aria-labelledby="pass-overview-heading"><RewardTotals data={data} /></section>
        <TaskList data={data} />
        <Wardrobe data={data} />
        {data.payday && <Payday data={data.payday} />}
      </div>

      <Dialog.Root open={Boolean(order)} onOpenChange={(open) => { if (!open) closeOrder(); }}>
        {order && (
          <Dialog.Portal>
            <Dialog.Overlay className={styles.overlay} />
            <Dialog.Content className={styles.checkout} onCloseAutoFocus={(event) => {
              if (purchaseTrigger.current?.isConnected) {
                event.preventDefault();
                purchaseTrigger.current.focus();
              }
            }}>
              <Dialog.Close className={styles.close} disabled={buy.isPending} aria-label={t("Close")}><X size={19} /></Dialog.Close>
              <Dialog.Title>{order.giftTo ? t("Give Winter Pass to a friend") : order.product === "lite" ? "Winter Pass Lite" : "Winter Pass"}</Dialog.Title>
              <Dialog.Description>
                {order.giftTo ? `@${order.giftTo}` : order.product === "full_plus" ? (ru ? `${data.bonus_levels} уровней и их награды сразу` : `${data.bonus_levels} levels and their rewards right away`) : (ru ? "Пропуск на текущий сезон" : "Pass for the current season")}
              </Dialog.Description>
              <dl className={styles.orderFacts}>
                <div><dt>{ru ? "К оплате" : "Total"}</dt><dd><Price amount={data.prices[order.product]} fmt={fmt} /></dd></div>
                <div><dt>{t("Balance")}</dt><dd>{balance === undefined ? "…" : <Price amount={balance} fmt={fmt} />}</dd></div>
              </dl>
              {buy.isError && <p className={styles.error} role="alert">{buy.error.message}</p>}
              {missing > 0 ? (
                <>
                  <p className={styles.availability}>{ru ? "Не хватает" : "Still needed"} <Price amount={missing} fmt={fmt} /></p>
                  <button type="button" className={styles.primary} onClick={() => {
                    closeOrder();
                    window.requestAnimationFrame(openTopUp);
                  }}>{t("Top up stars")}</button>
                </>
              ) : (
                <button type="button" className={styles.primary} disabled={!orderAvailable || balance === undefined || buy.isPending} onClick={() => {
                  if (orderAvailable && !buy.isPending) buy.mutate(order);
                }}>{buy.isPending ? t("Processing…") : order.giftTo ? t("Give") : (ru ? "Подтвердить покупку" : "Confirm purchase")}</button>
              )}
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </Dialog.Root>
    </div>
  );
}

function Price({ amount, fmt }: { amount: number; fmt: Language["fmt"] }) {
  return <span className={styles.price}>{fmt(amount)} <Star size={15} weight="fill" aria-hidden /></span>;
}

function rewardText(reward: PassReward, ru: boolean, fmt: Language["fmt"]) {
  if (reward.kind === "gift") return reward.gift?.name ?? (ru ? "Подарок" : "Gift");
  if (reward.kind === "premium") return `+${fmt(reward.amount)} ${ru ? "дн." : "days"} Premium`;
  return `${fmt(reward.amount)} ${ru ? "звёзд" : "Stars"}`;
}

function FeaturedReward({ reward }: { reward: PassReward }) {
  const { ru, fmt } = useLanguage();
  const frame = reward.cosmetics?.find((item) => item.slot === "card_frame");
  return (
    <figure className={styles.featured} data-kind={reward.kind}>
      <div className={styles.displayArt} aria-hidden>
        {reward.gift ? (
          <GiftImage {...giftArtProps(reward.gift)} bare upgraded={false} animate="always" rounded="" size={220} fill className={styles.featuredArt} />
        ) : frame ? (
          <span className={`profile-card frame-mini ${styles.stageFrame}`} data-frame={frame.slug} data-pattern="none"><CardFrameArt frame={frame.slug} /><Snowflake weight="thin" /></span>
        ) : reward.kind === "premium" ? <Crown weight="duotone" /> : reward.kind === "gift" ? <GiftIcon weight="duotone" /> : <Star weight="duotone" />}
      </div>
      <figcaption aria-live="polite" aria-atomic="true">
        <small>{ru ? "Уровень" : "Level"} {reward.level}</small>
        <b>{rewardText(reward, ru, fmt)}</b>
        {reward.cosmetics?.length ? <span>{reward.cosmetics.map((item) => ru ? item.title : item.title_en).join(" · ")}</span> : null}
        {!!reward.tickets && <span className={styles.previewTickets}><Ticket size={15} />+{fmt(reward.tickets)} {ru ? "талонов" : "tickets"}</span>}
      </figcaption>
    </figure>
  );
}

function Progress({ level, data, lite }: { level: number; data: PassState; lite?: boolean }) {
  const { ru, fmt } = useLanguage();
  const { t } = useLocale();
  const xp = level === data.levels ? data.xp_per_level : data.xp % data.xp_per_level;
  const label = `${t("Level")} ${level} / ${data.levels}`;
  return (
    <div className={styles.progress}>
      <div><strong>{label}</strong><small>{fmt(xp)} / {fmt(data.xp_per_level)} XP</small></div>
      <progress aria-label={label} value={xp} max={data.xp_per_level} />
      {!lite && data.full_bonus > 0 && <small>{ru ? `+${data.full_bonus} уровней при покупке` : `+${data.full_bonus} levels at purchase`}</small>}
    </div>
  );
}

function SeasonStatus({ data }: { data: PassState }) {
  const { t, locale } = useLocale();
  const { ru, fmt } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const starts = new Date(data.starts_at);
  const ends = new Date(data.ends_at);
  const upcoming = now < starts.getTime();
  const date = upcoming ? starts : ends;
  const seconds = Math.max(0, Math.floor((date.getTime() - now) / 1000));
  const clock = [
    [Math.floor(seconds / 86_400), ru ? "дн" : "d"],
    [Math.floor(seconds / 3600) % 24, ru ? "ч" : "h"],
    [Math.floor(seconds / 60) % 60, ru ? "мин" : "min"],
    [seconds % 60, ru ? "сек" : "s"],
  ] as const;
  const dotCount = Math.min(200, data.max_passes);
  const filledDots = data.max_passes > 0 ? Math.floor((data.sold / data.max_passes) * dotCount) : 0;
  return (
    <section className={styles.status} aria-label={ru ? "Статус сезона" : "Season status"}>
      <div>
        <h2>{upcoming ? (ru ? "До открытия" : "Until the season opens") : now >= ends.getTime() ? (ru ? "Сезон завершён" : "Season ended") : t("Until the season ends")}</h2>
        {seconds > 0 && (
          <div className={styles.clock} role="timer">
            {clock.map(([value, unit]) => <span key={unit}><b>{String(value).padStart(2, "0")}</b> {unit}</span>)}
          </div>
        )}
        <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(date)}</time>
      </div>
      <div>
        <h2>{ru ? "Продано полных пропусков" : "Full passes sold"} <b>{fmt(data.sold)} / {fmt(data.max_passes)}</b></h2>
        <div className={styles.dots} aria-hidden>
          {Array.from({ length: dotCount }, (_, index) => <i key={index} data-sold={index < filledDots} />)}
        </div>
      </div>
    </section>
  );
}

function RewardTotals({ data }: { data: PassState }) {
  const { ru, fmt } = useLanguage();
  const countStars = (level: number) => data.full_track.reduce(
    (sum, reward) => sum + (reward.kind === "stars" && reward.level <= level ? reward.amount : 0), 0,
  );
  const days = data.full_track.reduce((sum, reward) => sum + (reward.kind === "premium" ? reward.amount : 0), 0);
  const gifts = data.full_track.filter((reward) => reward.kind === "gift");
  const tickets = data.full_track.reduce((sum, reward) => sum + (reward.tickets ?? 0), 0);
  const extras = cosmetics(data, "full");
  const milestones = [1, 2, 3, 4].map((quarter) => Math.ceil(data.levels * quarter / 4));
  return (
    <div className={styles.totals}>
      <header className={styles.sectionHeader}><h2 id="pass-overview-heading">{ru ? "Что вы получите за сезон" : "What you get across the season"}</h2></header>
      <div className={styles.starsOverview}>
        <p><Star size={36} weight="duotone" aria-hidden /><strong>{fmt(countStars(data.levels))}</strong> <span>{ru ? "звёзд в полном пропуске" : "Stars in the full pass"}</span></p>
        <dl className={styles.milestones}>
          {milestones.map((level) => <div key={level}><dt>{ru ? `К уровню ${level}` : `By level ${level}`}</dt><dd>{fmt(countStars(level))}</dd></div>)}
        </dl>
      </div>
      <div className={styles.giftGallery}>
        <h3>{ru ? "Зимние подарки" : "Winter gifts"} <span>{gifts.length}</span></h3>
        <ul>
          {gifts.map((reward) => (
            <li key={reward.level}>
              {reward.gift ? <GiftImage {...giftArtProps(reward.gift)} bare upgraded={false} rounded="" animate="hover" size={100} />
                : <GiftIcon size={46} />}
              <b>{reward.gift?.name ?? (ru ? "Зимний подарок" : "Winter gift")}</b>
              <small>{ru ? "Уровень" : "Level"} {reward.level}</small>
            </li>
          ))}
        </ul>
      </div>
      <dl className={styles.seasonFacts}>
        <div><dt>GRAM Premium</dt><dd><Crown size={18} />{fmt(days)} {ru ? "дн." : "days"}</dd></div>
        <div><dt>{ru ? "Рамки" : "Frames"}</dt><dd><Snowflake size={18} />{extras.filter((item) => item.kind === "frame").length}</dd></div>
        <div><dt>{ru ? "Стили имени" : "Name styles"}</dt><dd><Sparkles size={18} />{extras.filter((item) => item.kind === "name_style").length}</dd></div>
        <div><dt>{ru ? "Значки" : "Badges"}</dt><dd><Award size={18} />{extras.filter((item) => item.kind === "badge").length}</dd></div>
        {tickets > 0 && <div><dt>{ru ? "Талоны" : "Tickets"}</dt><dd><Ticket size={18} />{fmt(tickets)}</dd></div>}
      </dl>
      {data.full_activation?.length ? (
        <p className={styles.activation}><Sparkles size={18} /><span><strong>{ru ? "При активации" : "At activation"}</strong><br />{data.full_activation.map((item) => ru ? item.title : item.title_en).join(" · ")}</span></p>
      ) : null}
    </div>
  );
}

function Track({ rewards, level, owned, selected, onSelect }: {
  rewards: PassReward[]; level: number; owned: boolean; selected?: number; onSelect: (level: number) => void;
}) {
  const { ru, fmt } = useLanguage();
  const row = useRef<HTMLOListElement>(null);
  const id = useId();
  const [show, setShow] = useState<"all" | "gifts">("all");
  const visible = show === "gifts" ? rewards.filter((reward) => reward.kind === "gift" || reward.cosmetics?.length) : rewards;
  const nextLevel = visible.find((reward) => reward.level >= level)?.level ?? visible.at(-1)?.level;
  function scroll(direction: number) {
    const element = row.current;
    element?.scrollBy({ left: direction * (element.clientWidth - 48) });
  }
  return (
    <div className={styles.track}>
      <div className={styles.trackActions}>
        <button type="button" aria-pressed={show === "gifts"} onClick={() => {
          setShow((current) => current === "all" ? "gifts" : "all");
          if (row.current) row.current.scrollLeft = 0;
        }}><GiftIcon size={16} />{ru ? "Подарки и оформление" : "Gifts and cosmetics"}</button>
        {owned && <button type="button" onClick={() => row.current?.querySelector(`[data-level="${nextLevel}"]`)?.scrollIntoView({ block: "nearest", inline: "center" })}>{ru ? "Мой уровень" : "My level"}</button>}
      </div>
      <div className={styles.trackCarousel}>
        <button type="button" aria-controls={id} aria-label={ru ? "Предыдущие уровни" : "Previous levels"} onClick={() => scroll(-1)}><ChevronLeft size={18} /></button>
        <ol className={styles.rewardRow} ref={row} id={id} tabIndex={0} aria-label={ru ? "Уровни и награды" : "Levels and rewards"}>
          {visible.map((reward) => {
            const status = reward.claimed ? (ru ? "Получено" : "Collected")
              : owned && reward.level <= level ? (ru ? "Достигнуто" : "Reached") : (ru ? "Закрыто" : "Locked");
            return (
              <li key={reward.level} data-level={reward.level}>
                <button type="button" className={styles.reward} data-kind={reward.kind} data-claimed={reward.claimed}
                  aria-pressed={selected === reward.level} onClick={() => onSelect(reward.level)}
                  aria-label={`${ru ? "Уровень" : "Level"} ${reward.level} · ${rewardText(reward, ru, fmt)} · ${status}`}>
                <span className={styles.rewardHeader}><span>{reward.level}</span>{reward.claimed ? <Check size={15} /> : <Lock size={13} />}</span>
                <span className={styles.rewardArt}>
                  {reward.gift ? <GiftImage {...giftArtProps(reward.gift)} bare upgraded={false} rounded="" size={51} animate="still" />
                    : reward.kind === "gift" ? <GiftIcon size={28} />
                    : reward.kind === "premium" ? <Crown size={28} />
                    : <Star size={26} weight="fill" />}
                </span>
                <strong>{reward.kind === "stars" ? fmt(reward.amount) : rewardText(reward, ru, fmt)}</strong>
                <span className={styles.rewardExtras}>
                  {!!reward.tickets && <small><Ticket size={12} />{fmt(reward.tickets)}</small>}
                  {!!reward.cosmetics?.length && <small><Sparkles size={12} />{reward.cosmetics.length}</small>}
                </span>
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" aria-controls={id} aria-label={ru ? "Следующие уровни" : "Next levels"} onClick={() => scroll(1)}><ChevronRight size={18} /></button>
      </div>
    </div>
  );
}

function cosmetics(data: PassState, track: "full" | "lite") {
  const rewardTrack = track === "full" ? data.full_track : data.lite_track;
  const activation = track === "full" ? data.full_activation : data.lite_activation;
  return [
    ...(activation ?? []).map((item) => ({ ...item, level: 0 })),
    ...rewardTrack.flatMap((reward) => (reward.cosmetics ?? []).map((item) => ({ ...item, level: reward.level }))),
  ];
}

function Wardrobe({ data }: { data: PassState }) {
  const { ru } = useLanguage();
  const { notify } = useToast();
  const client = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const [category, setCategory] = useState<PassCosmetic["kind"]>("frame");
  const badges = useQuery({ queryKey: ["my-badges"], queryFn: api.myBadges, enabled: category === "badge" });
  const [badgesOpen, showBadges] = useState(false);
  const equip = useMutation({
    mutationFn: (item: PassCosmetic) => api.updateCurrentUser({ [item.slot]: item.slug }),
    onSuccess: (user) => {
      client.setQueryData(["me"], user);
      void client.invalidateQueries({ queryKey: ["profile", user.username] });
    },
    onError: (error: Error) => notify(ru ? "Не удалось применить оформление" : "Couldn't equip cosmetic", { variant: "error", detail: error.message }),
  });
  const items = (["full", "lite"] as const).flatMap((track) => cosmetics(data, track).map((item) => ({ ...item, track })));
  const kinds: [PassCosmetic["kind"], string][] = [
    ["frame", ru ? "Рамки" : "Frames"], ["name_style", ru ? "Стили имени" : "Name styles"], ["badge", ru ? "Значки" : "Badges"],
  ];
  return (
    <section id="pass-wardrobe" className={styles.section}>
      <Tabs.Root value={category} onValueChange={(value) => setCategory(value as PassCosmetic["kind"])}>
        <header className={`${styles.sectionHeader} ${styles.sectionTop}`}>
          <div><h2>{ru ? "Шкаф" : "Wardrobe"}</h2><p>{ru ? "Примеряйте полученное оформление на свой профиль." : "Equip your unlocked cosmetics on your profile."}</p></div>
          <Tabs.List className={styles.tabs} aria-label={ru ? "Вид оформления" : "Cosmetic type"}>
            {kinds.map(([key, title]) => <Tabs.Trigger value={key} key={key}>{title}</Tabs.Trigger>)}
          </Tabs.List>
        </header>
        {kinds.map(([key]) => (
          <Tabs.Content value={key} key={key}>
            <ul className={styles.wardrobe}>
              {items.filter((item) => item.kind === key).map((item) => {
                const wearing = item.slot !== "badge" && me.data?.[item.slot] === item.slug;
                const badge = item.slot === "badge" ? badges.data?.badges.find((offer) => offer.badge.slug === item.slug)?.badge : undefined;
                return (
                  <li key={`${item.track}:${item.level}:${item.slug}`}>
                    <div className={styles.cosmeticIcon} data-kind={key}>
                      {badge ? <BadgeDetailPopover badge={badge} size={62} /> : item.slot === "card_frame" ? (
                        <span className={`profile-card frame-mini ${styles.framePreview}`} data-frame={item.slug} data-pattern="none">
                          <CardFrameArt frame={item.slug} />
                        </span>
                      ) : item.slot === "avatar_ring" ? (
                        <span className={`avatar-halo ${styles.ringPreview}`} data-ring={item.slug}>
                          <Snowflake size={24} />
                        </span>
                      ) :
                        item.slot === "name_font" || item.slot === "name_effect" ? <span className={styles.nameSample} style={nickStyle({ [item.slot]: item.slug }, { gradient: true })}>{me.data?.display_name ?? "GRAM"}</span> :
                        key === "badge" ? <Award size={21} /> : key === "frame" ? <Snowflake size={21} /> : <Sparkles size={21} />}
                    </div>
                    <span><b>{ru ? item.title : item.title_en}</b><small>{item.track === "full" ? "Winter Pass" : "Lite"} · {item.level ? (ru ? `уровень ${item.level}` : `level ${item.level}`) : (ru ? "при активации" : "at activation")}</small></span>
                    {!item.claimed ? <Lock size={14} aria-label={ru ? "Закрыто" : "Locked"} /> : wearing ? <Check size={17} aria-label={ru ? "Используется" : "Equipped"} /> : (
                      <button type="button" className={styles.equip} disabled={equip.isPending} onClick={() => {
                        if (item.slot === "badge") showBadges(true);
                        else equip.mutate(item);
                      }}>{item.slot === "badge" ? (ru ? "Значки" : "Badges") : (ru ? "Применить" : "Equip")}</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </Tabs.Content>
        ))}
      </Tabs.Root>
      <BadgePickerSheet open={badgesOpen} onOpenChange={showBadges} />
    </section>
  );
}

function TaskList({ data }: { data: PassState }) {
  const { ru } = useLanguage();
  const { t } = useLocale();
  const periods: [Period, string][] = [["day", t("Today")], ["week", t("Week")], ["season", ru ? "Сезон" : "Season"]];
  const available = periods.filter(([key]) => data.tasks.some((task) => task.period === key));
  return (
    <section id="pass-tasks" className={styles.section}>
      <Tabs.Root defaultValue="day">
        <header className={`${styles.sectionHeader} ${styles.sectionTop}`}>
          <div><h2>{t("Tasks")}</h2><p>{ru ? "Задания общие для обоих пропусков. За выполнение начисляется XP." : "Both passes share the same tasks. Complete them to earn XP."}</p></div>
          <Tabs.List className={styles.tabs} aria-label={t("Tasks")}>
            {available.map(([key, title]) => <Tabs.Trigger value={key} key={key}>{title}</Tabs.Trigger>)}
            {!!data.treasures?.length && <Tabs.Trigger value="treasure">{ru ? "Клады" : "Treasures"}</Tabs.Trigger>}
          </Tabs.List>
        </header>
        {available.map(([key]) => (
          <Tabs.Content value={key} key={key}>
            <ul className={styles.tasks}>
              {data.tasks.filter((task) => task.period === key).map((task) => (
                <li key={task.key} data-done={task.done}>
                  <div>
                    <strong>{task.title}</strong>
                    {task.hint && <small>{task.hint}</small>}
                  </div>
                  <span className={styles.taskCount}>{task.done ? <Check size={16} aria-label={ru ? "Выполнено" : "Complete"} /> : `${task.progress} / ${task.target}`}</span>
                  <span className={styles.taskXp}>+{task.xp} XP</span>
                </li>
              ))}
            </ul>
          </Tabs.Content>
        ))}
        {!!data.treasures?.length && (
          <Tabs.Content value="treasure">
            <TreasureList items={data.treasures} canSolve={data.open && (data.has_full || data.has_lite)} />
          </Tabs.Content>
        )}
      </Tabs.Root>
    </section>
  );
}

function TreasureList({ items, canSolve }: { items: NonNullable<PassState["treasures"]>; canSolve: boolean }) {
  const { ru } = useLanguage();
  const today = items.find((item) => item.is_today);
  return (
    <div className={styles.treasure}>
      <p>{ru ? "Новый вопрос открывается каждый день. Ответить на него можно до конца дня." : "A new question opens each day. Submit your answer before the day ends."}</p>
      {today && <TreasureQuestion key={today.day} item={today} canSolve={canSolve} />}
      {items.some((item) => !item.is_today) && (
        <details>
          <summary>{ru ? "Прошлые вопросы" : "Previous questions"}</summary>
          <ul className={styles.tasks}>
            {items.filter((item) => !item.is_today).reverse().map((item) => (
              <li key={item.day}><div><strong>{ru ? item.question : item.question_en}</strong><small>{ru ? "День" : "Day"} {item.day}</small></div>
                {item.solved && <Check size={17} aria-label={ru ? "Решено" : "Solved"} />}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function TreasureQuestion({ item, canSolve }: { item: NonNullable<PassState["treasures"]>[number]; canSolve: boolean }) {
  const { ru } = useLanguage();
  const updatePass = useUpdatePass();
  const [answer, setAnswer] = useState("");
  const solve = useMutation({
    scope: passMutationScope,
    mutationFn: (value: string) => api.solvePassTreasure(item.day, value),
    onSuccess: async (data) => { await updatePass(data); setAnswer(""); },
  });
  return (
    <div className={styles.todayTreasure}>
      <div><h3>{ru ? "Клад" : "Treasure"} {item.day}</h3><span className={styles.taskXp}>+{item.xp} XP</span></div>
      <strong>{ru ? item.question : item.question_en}</strong>
      {item.solved ? <p className={styles.collected}><Check size={17} /> {ru ? "Клад найден" : "Treasure found"}</p>
        : canSolve ? (
          <form className={styles.giftForm} onSubmit={(event) => {
            event.preventDefault();
            if (answer.trim() && !solve.isPending) solve.mutate(answer.trim());
          }}>
            <label className={styles.input}>
              <input value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={120} autoComplete="off" placeholder={ru ? "Ваш ответ" : "Your answer"} aria-label={ru ? "Ответ на вопрос" : "Answer to the question"} />
            </label>
            <button type="submit" className={styles.secondary} disabled={!answer.trim() || solve.isPending}>{ru ? "Проверить ответ" : "Check answer"}</button>
          </form>
        ) : <p>{ru ? "Ответы доступны владельцам Winter Pass и Lite." : "Answers are available to Winter Pass and Lite holders."}</p>}
      {solve.isError && <p className={styles.error} role="alert">{solve.error.message}</p>}
    </div>
  );
}

function Payday({ data }: { data: NonNullable<PassState["payday"]> }) {
  const { ru, fmt } = useLanguage();
  const { locale, t } = useLocale();
  const client = useQueryClient();
  const updatePass = useUpdatePass();
  const [confirm, setConfirm] = useState(false);
  const claim = useMutation({
    scope: passMutationScope,
    mutationFn: api.claimPassPayday,
    onSuccess: updatePass,
  });
  const exchange = useMutation({
    scope: passMutationScope,
    mutationFn: api.exchangePassTickets,
    onSuccess: async (next) => {
      await updatePass(next);
      setConfirm(false);
      void client.invalidateQueries({ queryKey: ["me"] });
      void client.invalidateQueries({ queryKey: ["premium"] });
    },
  });
  return (
    <section id="pass-payday" className={styles.section}>
      <header className={styles.sectionHeader}>
        <h2><Ticket size={23} /> PayDay</h2>
        <p>{ru ? "Забирайте талоны каждый день. За серию начисляются дополнительные талоны." : "Claim tickets each day. Streak milestones earn bonus tickets."}</p>
      </header>
      <div className={styles.payday}>
        <strong><Ticket size={18} /> {fmt(data.tickets)} {ru ? "талонов" : "tickets"}</strong>
        <span>{ru ? "Серия" : "Streak"} · {fmt(data.streak)} {ru ? "дн." : "days"}</span>
        <button type="button" className={styles.secondary} disabled={data.today_claimed || claim.isPending} onClick={() => claim.mutate()}>
          {data.today_claimed ? (ru ? "Получено сегодня" : "Claimed today") : (ru ? "Забрать PayDay" : "Claim PayDay")}
          {!data.today_claimed && <span>+{fmt(data.daily_tickets)}</span>}
        </button>
      </div>
      {data.today_claimed && <p className={styles.availability}>{ru ? "Следующая награда" : "Next reward"} · <time dateTime={data.next_claim_at}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.next_claim_at))}</time></p>}
      <div className={styles.paydayMilestones}>
        {data.milestones.map((item) => <div key={item.days}><b>{fmt(item.days)} {ru ? "дн." : "days"}</b><small>+{fmt(item.tickets)} <Ticket size={13} /></small></div>)}
      </div>
      <div className={styles.exchange}>
        <div><strong>GRAM Premium</strong><p>{fmt(data.premium_days)} {ru ? "дней к вашему сроку Premium" : "days added to your Premium"}</p></div>
        {!confirm ? (
          <button type="button" className={styles.secondary} disabled={data.tickets < data.premium_cost} onClick={() => setConfirm(true)}>
            {ru ? "Обменять" : "Redeem"} <span>{fmt(data.premium_cost)} <Ticket size={15} /></span>
          </button>
        ) : (
          <div className={styles.exchangeActions}>
            <button type="button" className={styles.secondary} disabled={exchange.isPending} onClick={() => setConfirm(false)}>{t("Cancel")}</button>
            <button type="button" className={styles.primary} disabled={exchange.isPending || data.tickets < data.premium_cost} onClick={() => exchange.mutate()}>{t("Confirm")} {fmt(data.premium_cost)} <Ticket size={15} /></button>
          </div>
        )}
      </div>
      {(claim.error || exchange.error) && <p className={styles.error} role="alert">{claim.error?.message ?? exchange.error?.message}</p>}
    </section>
  );
}

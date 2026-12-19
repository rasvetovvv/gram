"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, ChevronRight, CircleHelp, Hammer, Plus, ShoppingBag, Sparkles, Star, X } from "@/components/icons";
import { api, giftStickerUrl } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Gift, GiftDesign, GiftVariant } from "@/lib/types";
import { GiftBackdrop } from "./gift-art";
import { GiftImage, giftArtProps } from "./gift-image";

/**
 * The gift forge: the upgrade ceremony and crafting, both played the way the reference plays
 * them.
 *
 * Upgrading opens on a preview that keeps cycling through what this design can become — model,
 * backdrop and symbol changing together — and paying spins it like a reel that slows down and
 * lands on what the server actually rolled, with the three traits and their odds counting in.
 * Crafting puts one to four of the owner's gifts on an anvil — a cube carrying them on its sides —
 * and, at odds that grow with each gift, forges them into one upgraded collectible.
 */

type Look = { model: string | null; symbol: string | null; center: string; edge: string; pattern: string };

const CONFETTI = ["#ffd24b", "#ff6fd8", "#6ef3a5", "#5fb8ff", "#a77bff", "#ffffff", "#ff5f6d"];

function designOf(gift: { slug: string; design_slug?: string | null }) {
  return gift.design_slug ?? gift.slug.replace(/-\d+$/, "");
}

function pickRandom<T>(list: T[]): T | undefined {
  return list.length ? list[Math.floor(Math.random() * list.length)] : undefined;
}

function randomLook(design: GiftDesign | undefined, fallback: Look): Look {
  if (!design) return fallback;
  const backdrop: GiftVariant | undefined = pickRandom(design.backdrops.filter((item) => item.center));
  return {
    model: pickRandom(design.models)?.name ?? fallback.model,
    symbol: pickRandom(design.symbols)?.name ?? fallback.symbol,
    center: backdrop?.center ?? fallback.center,
    edge: backdrop?.edge ?? fallback.edge,
    pattern: backdrop?.pattern_color ?? fallback.pattern
  };
}

function lookOf(gift: Gift): Look {
  return {
    model: gift.model ?? gift.model_name ?? null,
    symbol: gift.symbol ?? gift.pattern ?? null,
    center: gift.accent || "#1c1c26",
    edge: gift.backdrop_edge || "#08080a",
    pattern: gift.pattern_color || "#ffffff"
  };
}

/** The backdrop and the sticker for one look, crossfading when the look changes. */
function Stage({
  design,
  name,
  look,
  size,
  stamp,
  still = false
}: {
  design: string;
  name: string;
  look: Look;
  size: number;
  stamp: number;
  /** A still picture while the reel turns: animations would not have time to load per frame. */
  still?: boolean;
}) {
  return (
    <div className="forge-stage">
      <AnimatePresence initial={false}>
        <motion.div
          key={stamp}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <GiftBackdrop
            design={design}
            pattern={look.symbol}
            accent={look.center}
            backdropEdge={look.edge}
            patternColor={look.pattern}
            className="h-full w-full"
          />
        </motion.div>
      </AnimatePresence>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={`${stamp}-${look.model}`}
          className="relative z-10 grid place-items-center"
          initial={{ opacity: 0, scale: 0.86, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 1.08, y: -10 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <GiftImage design={design} name={name} model={look.model} pattern={look.symbol} accent={look.center} backdropEdge={look.edge} patternColor={look.pattern} size={size} bare rounded="rounded-none" animate={still ? "still" : "always"} />
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

/** A fixed scatter (seeded once at load), so rendering stays pure and every celebration is as lively. */
const CONFETTI_PIECES = (() => {
  let seed = 1234567;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: 34 }, (_, index) => ({
    index,
    x: (random() - 0.5) * 520,
    y: -160 - random() * 220,
    fall: 260 + random() * 260,
    spin: (random() - 0.5) * 900,
    color: CONFETTI[index % CONFETTI.length],
    width: 6 + random() * 6,
    delay: random() * 0.12
  }));
})();

/** Paper thrown up from the middle when something lands. */
function Confetti({ active }: { active: boolean }) {
  const pieces = CONFETTI_PIECES;
  return (
    <AnimatePresence>
      {active
        ? pieces.map((piece) => (
            <motion.i
              key={piece.index}
              className="forge-confetti"
              style={{ background: piece.color, width: piece.width, height: piece.width * 1.6 }}
              initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
              animate={{ x: [0, piece.x * 0.7, piece.x], y: [0, piece.y, piece.y + piece.fall], rotate: piece.spin, opacity: [1, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.9, delay: piece.delay, ease: [0.15, 0.7, 0.4, 1] }}
            />
          ))
        : null}
    </AnimatePresence>
  );
}

/** The rolled odds, which the record keeps in `traits`. */
function odds(gift: Gift, key: string, fallback?: number) {
  const value = gift.traits?.[key];
  return typeof value === "number" ? value : fallback;
}

function Trait({ label, value, percent, delay }: { label: string; value: string; percent?: number; delay: number }) {
  return (
    <motion.div
      className="forge-trait"
      initial={{ opacity: 0, y: 12, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay, type: "spring", stiffness: 320, damping: 22 }}
    >
      <span className="text-[11.5px] text-white/60">{label}</span>
      <span className="truncate text-[14px] font-bold">{value}</span>
      {typeof percent === "number" ? <span className="forge-odds">{percent}%</span> : null}
    </motion.div>
  );
}

/**
 * The upgrade, from preview to reveal.
 *
 * `onUpgraded` hands the rolled gift back so the detail sheet can refresh what it shows.
 */
export function GiftUpgradeCeremony({
  gift,
  open,
  onOpenChange,
  onUpgraded
}: {
  gift: Gift;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpgraded?: (gift: Gift) => void;
}) {
  const { t } = useLocale();
  const reduceMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const slug = designOf(gift);
  const design = useQuery({ queryKey: ["gift-design", slug], queryFn: () => api.giftDesign(slug), enabled: open });
  const base = lookOf(gift);
  const [look, setLook] = useState<Look>(base);
  const [stamp, setStamp] = useState(0);
  const [phase, setPhase] = useState<"preview" | "rolling" | "landed">("preview");
  const [result, setResult] = useState<Gift | null>(null);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const price = gift.upgrade_price_stars ?? 25;

  // Every model's picture is fetched up front, so the reel never spins past empty frames.
  useEffect(() => {
    if (!open || !design.data) return;
    for (const variant of design.data.models) {
      const url = giftStickerUrl(slug, variant.name, "png", 256);
      if (url) new Image().src = url;
    }
  }, [open, design.data, slug]);

  // The preview keeps turning over what this design can become.
  useEffect(() => {
    if (!open || phase !== "preview" || reduceMotion) return;
    const interval = setInterval(() => {
      setLook(randomLook(design.data, base));
      setStamp((value) => value + 1);
    }, 1100);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phase, design.data, reduceMotion]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const upgrade = useMutation({
    mutationFn: () => api.upgradeGift(gift.id),
    onError: (failure: Error) => {
      setError(failure.message);
      setPhase("preview");
    }
  });

  const start = () => {
    setError("");
    setPhase("rolling");
    const began = performance.now();
    let delay = 70;
    let landed: Gift | null = null;
    upgrade.mutate(undefined, {
      onSuccess: async (updated) => {
        landed = updated;
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["gifts"] }),
          queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
          queryClient.invalidateQueries({ queryKey: ["gift-provenance", gift.id] }),
          queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
          queryClient.invalidateQueries({ queryKey: ["me"] })
        ]);
      }
    });
    // A reel: fast at first, slowing every step, and it only stops once the roll is known.
    const spin = () => {
      const elapsed = performance.now() - began;
      if (landed && (elapsed > 2300 || reduceMotion)) {
        setLook(lookOf(landed));
        setStamp((value) => value + 1);
        setResult(landed);
        setPhase("landed");
        onUpgraded?.(landed);
        return;
      }
      setLook(randomLook(design.data, base));
      setStamp((value) => value + 1);
      delay = Math.min(380, delay * 1.11);
      timer.current = setTimeout(spin, delay);
    };
    timer.current = setTimeout(spin, delay);
  };

  const close = (next: boolean) => {
    if (phase === "rolling") return;
    onOpenChange(next);
    if (!next) {
      setPhase("preview");
      setResult(null);
      setError("");
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="forge-overlay" />
        <Dialog.Content className="forge-sheet" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">{t("Upgrade gift")}</Dialog.Title>
          <div className="relative">
            <Stage design={slug} name={gift.name} look={look} size={170} stamp={stamp} still={phase !== "landed"} />
            {phase === "rolling" ? <span className="forge-reel-glow" aria-hidden /> : null}
            <span className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
              <Confetti active={phase === "landed" && !reduceMotion} />
            </span>
            {phase !== "rolling" ? (
              <Dialog.Close className="forge-close" aria-label={t("Close")}>
                <X size={18} />
              </Dialog.Close>
            ) : null}
          </div>

          <div className="px-5 pb-6 pt-5">
            {phase === "landed" && result ? (
              <>
                <motion.h2 className="m-0 text-center text-[22px] font-extrabold" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                  {result.name} #{result.serial_number}
                </motion.h2>
                <p className="m-0 mt-1 text-center text-[14px] text-[var(--muted)]">{t("Your gift is now a unique collectible")}</p>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <Trait label={t("Model")} value={result.model ?? result.model_name ?? "—"} percent={odds(result, "model_rarity_percent", result.model_rarity_percent)} delay={0.15} />
                  <Trait label={t("Backdrop")} value={result.backdrop ?? "—"} percent={odds(result, "backdrop_rarity_percent", result.background_rarity_percent)} delay={0.3} />
                  <Trait label={t("Symbol")} value={result.symbol ?? result.pattern ?? "—"} percent={odds(result, "symbol_rarity_percent", result.symbol_rarity_percent)} delay={0.45} />
                </div>
                <button type="button" className="forge-primary mt-5" onClick={() => close(false)}>
                  {t("Done")}
                </button>
              </>
            ) : (
              <>
                <h2 className="m-0 text-center text-[22px] font-extrabold">{phase === "rolling" ? t("Upgrading…") : t("Upgrade gift")}</h2>
                <p className="m-0 mt-1 text-center text-[14px] text-[var(--muted)]">
                  {t("Turn")} {gift.name} {t("into a unique collectible.")}
                </p>
                <ul className="m-0 mt-4 grid list-none gap-3 p-0">
                  <li className="forge-feature">
                    <span className="forge-feature-icon" style={{ background: "linear-gradient(160deg, #b9a8ff, #6d5fc4)" }}><Sparkles size={18} weight="fill" /></span>
                    <span><strong>{t("Unique")}</strong><span>{t("A rolled model, backdrop and symbol, and a serial of its own.")}</span></span>
                  </li>
                  <li className="forge-feature">
                    <span className="forge-feature-icon" style={{ background: "linear-gradient(160deg, #6fb6ff, #2468e8)" }}><ArrowLeftRight size={18} weight="bold" /></span>
                    <span><strong>{t("Transferable")}</strong><span>{t("Send it to anyone, keep its history.")}</span></span>
                  </li>
                  <li className="forge-feature">
                    <span className="forge-feature-icon" style={{ background: "linear-gradient(160deg, #5ee08c, #22b35e)" }}><ShoppingBag size={18} weight="fill" /></span>
                    <span><strong>{t("Tradable")}</strong><span>{t("Sell it on the market or take offers.")}</span></span>
                  </li>
                </ul>
                {error ? <p className="m-0 mt-3 text-center text-[13px] text-[var(--danger)]">{error}</p> : null}
                <button type="button" className="forge-primary mt-5" onClick={start} disabled={phase === "rolling"}>
                  {phase === "rolling" ? (
                    t("Rolling…")
                  ) : (
                    <>
                      {t("Upgrade for")} {price}
                      <Star size={15} weight="fill" />
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Crafting, on the reference's anvil.
 *
 * Up to four gifts sit around a cube; each one placed lands on one of the cube's four sides, and
 * the ring around it fills with the odds — 20% for one gift, 45, 70, and 95% for four, never
 * certain. Forging spins the cube faster and faster while the gifts are drawn into it; then it
 * either opens on a new upgraded collectible or cracks, and the gifts are gone.
 */
const CRAFT_CHANCES = [20, 45, 70, 95] as const;
const SLOT_COUNT = 4;
/** The cube's four sides, in the order gifts are laid on them. */
const SIDES = ["front", "right", "back", "left"] as const;

function chanceFor(count: number) {
  return count ? CRAFT_CHANCES[Math.min(count, SLOT_COUNT) - 1] : 0;
}

/** The anvil's cube: each placed gift on one side, a gauge of the odds around it. */
function AnvilCube({ gifts, chance, phase }: { gifts: (Gift | null)[]; chance: number; phase: "build" | "forging" | "fail" }) {
  const circumference = 2 * Math.PI * 82;
  return (
    <div className="anvil-core" data-phase={phase}>
      <svg className="anvil-gauge" viewBox="0 0 184 184" aria-hidden>
        <circle cx="92" cy="92" r="82" className="anvil-gauge-track" />
        <circle
          cx="92"
          cy="92"
          r="82"
          className="anvil-gauge-fill"
          style={{ strokeDasharray: circumference, strokeDashoffset: circumference * (1 - chance / 100) }}
        />
      </svg>
      <div className="anvil-cube-stage">
        <div className="anvil-cube">
          {SIDES.map((side, index) => {
            const gift = gifts[index];
            return (
              <div key={side} className="anvil-face" data-side={side} data-filled={gift ? "true" : "false"}>
                {gift ? (
                  <GiftImage {...giftArtProps(gift)} size={74} bare rounded="rounded-none" animate="still" />
                ) : (
                  <Hammer size={34} weight="fill" className="text-white/35" />
                )}
              </div>
            );
          })}
          <div className="anvil-face" data-side="top" />
          <div className="anvil-face" data-side="bottom" />
        </div>
      </div>
      <span className="anvil-percent tabular">{chance}%</span>
    </div>
  );
}

export function GiftCraftSheet({
  open,
  onOpenChange,
  preselect
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preselect?: string;
}) {
  const { t, locale } = useLocale();
  const reduceMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const mine = useQuery({
    queryKey: ["gifts", "mine", me.data?.username],
    queryFn: () => api.gifts(me.data!.username),
    enabled: open && Boolean(me.data?.username)
  });
  const [slots, setSlots] = useState<(string | null)[]>(() => [preselect ?? null, null, null, null]);
  const [picking, setPicking] = useState<number | null>(null);
  const [phase, setPhase] = useState<"build" | "forging" | "success" | "fail">("build");
  const [result, setResult] = useState<Gift | null>(null);
  const [error, setError] = useState("");
  const [showModels, setShowModels] = useState(false);
  const [help, setHelp] = useState(false);
  // Set once a craft has burned gifts; the collection is refreshed when the result is put away.
  const [stale, setStale] = useState(false);

  // What was on the anvil when the forge started. The collection refreshes the moment the server
  // answers — the gifts are gone from it — and the animation must keep showing them until it ends.
  const [frozen, setFrozen] = useState<(Gift | null)[] | null>(null);
  const available = (mine.data ?? []).filter((gift) => gift.category !== "regular" && !gift.is_listed && !gift.sale_price_stars);
  const byId = new Map(available.map((gift) => [gift.id, gift]));
  const placed = frozen ?? slots.map((id) => (id ? byId.get(id) ?? null : null));
  const chosen = placed.filter(Boolean) as Gift[];
  const chance = chanceFor(chosen.length);
  const target = chosen[0] ?? (preselect ? byId.get(preselect) : undefined);
  const targetSlug = target ? designOf(target) : null;
  // One design at a time, as on the reference: once a Santa Hat is on the anvil, only Santa Hats
  // can join it.
  const candidates = targetSlug ? available.filter((gift) => designOf(gift) === targetSlug) : available;
  // What the new gift can inherit: each trait comes from one of the gifts on the anvil, so a
  // value carried by k of n gifts has k/n of the chance. A plain gift stands for a random roll.
  const inheritance = (["backdrop", "model", "symbol"] as const).map((key) => {
    const counts = new Map<string, number>();
    for (const gift of chosen) {
      const value = (gift.upgraded ? (key === "model" ? gift.model ?? gift.model_name : key === "symbol" ? gift.symbol ?? gift.pattern : gift.backdrop) : null) ?? "";
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    // Mirrors `inherit_trait` on the server: with n of four slots filled a trait is inherited
    // n/4 of the time, split by share; the rest is the rarest of several fresh rolls — and so is
    // a plain gift's part, since it has no value of its own to pass on.
    const inherit = chosen.length / SLOT_COUNT;
    const shares = [...counts.entries()]
      .filter(([value]) => value)
      .map(([value, count]) => ({ value, percent: Math.round((count / Math.max(1, chosen.length)) * inherit * 100) }))
      .sort((a, b) => b.percent - a.percent);
    const rare = 100 - shares.reduce((sum, share) => sum + share.percent, 0);
    if (rare > 0) shares.push({ value: "", percent: rare });
    return { key, shares };
  });
  const design = useQuery({
    queryKey: ["gift-design", targetSlug],
    queryFn: () => api.giftDesign(targetSlug!),
    enabled: open && Boolean(targetSlug)
  });
  const nextSerial = design.data ? design.data.minted + 1 : null;
  const models = [...(design.data?.models ?? [])].sort((a, b) => a.rarity_percent - b.rarity_percent);

  const craft = useMutation({
    mutationFn: () => api.craftGifts(chosen.map((gift) => gift.id), targetSlug ?? undefined)
  });

  const place = (giftId: string) => {
    setSlots((current) => {
      const next = [...current];
      const index = picking ?? next.indexOf(null);
      if (index >= 0) next[index] = giftId;
      return next;
    });
    setPicking(null);
  };
  const remove = (index: number) =>
    setSlots((current) => current.map((id, at) => (at === index ? null : id)));

  const start = () => {
    setError("");
    setFrozen(placed);
    setPhase("forging");
    const began = performance.now();
    craft.mutate(undefined, {
      onSuccess: (outcome) => {
        setStale(true);
        // The forge plays out in full even when the server answers at once.
        const wait = reduceMotion ? 0 : Math.max(0, 2600 - (performance.now() - began));
        setTimeout(() => {
          setResult(outcome.gift ?? null);
          setPhase(outcome.success ? "success" : "fail");
          setSlots([null, null, null, null]);
          setFrozen(null);
        }, wait);
      },
      onError: (failure: Error) => {
        setError(failure.message);
        setFrozen(null);
        setPhase("build");
      }
    });
  };

  const refresh = () => {
    if (!stale) return;
    setStale(false);
    void queryClient.invalidateQueries({ queryKey: ["gifts"] });
    void queryClient.invalidateQueries({ queryKey: ["me"] });
  };
  const reset = () => {
    setPhase("build");
    setResult(null);
    setError("");
    // «Craft again» needs the collection without the burned gifts.
    if (stale) {
      setStale(false);
      void queryClient.invalidateQueries({ queryKey: ["gifts", "mine"] });
    }
  };
  const close = (next: boolean) => {
    if (phase === "forging") return;
    onOpenChange(next);
    if (!next) {
      reset();
      refresh();
    }
  };

  const slot = (index: number) => {
    const gift = placed[index];
    const side = index < 2 ? "left" : "right";
    return (
      <div
        key={index}
        className="anvil-slot"
        data-filled={gift ? "true" : "false"}
        data-forging={phase === "forging" && gift && !reduceMotion ? side : undefined}
        style={{ "--slot-delay": `${index * 120}ms` } as React.CSSProperties}
      >
        {gift ? (
          <>
            <GiftImage {...giftArtProps(gift)} size={58} bare rounded="rounded-none" animate="hover" />
            <span className="anvil-slot-odds">+{chosen.indexOf(gift) <= 0 ? CRAFT_CHANCES[0] : CRAFT_CHANCES[chosen.indexOf(gift)] - CRAFT_CHANCES[chosen.indexOf(gift) - 1]}%</span>
            {phase === "build" ? (
              <button type="button" className="anvil-slot-remove" onClick={() => remove(index)} aria-label={t("Remove")}>
                <X size={11} weight="bold" />
              </button>
            ) : null}
          </>
        ) : (
          <button type="button" className="anvil-slot-add" onClick={() => setPicking(index)} disabled={phase !== "build"} aria-label={t("Add a gift")}>
            <Plus size={22} />
          </button>
        )}
      </div>
    );
  };

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="forge-overlay" />
        <Dialog.Content className="forge-sheet anvil-sheet" aria-describedby={undefined}>
          <div className="anvil-head">
            <button type="button" className="anvil-round" onClick={() => setHelp((value) => !value)} aria-label={t("How crafting works")}>
              <CircleHelp size={20} />
            </button>
            <Dialog.Title className="m-0 text-[19px] font-extrabold">{t("Gift crafting")}</Dialog.Title>
            <Dialog.Close className="anvil-round" aria-label={t("Close")} disabled={phase === "forging"}>
              <X size={18} />
            </Dialog.Close>
          </div>

          {phase === "success" && result ? (
            <div className="px-5 pb-6">
              <div className="anvil-reveal relative overflow-hidden rounded-[24px]">
                <Stage design={designOf(result)} name={result.name} look={lookOf(result)} size={160} stamp={1} />
                <span className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
                  <Confetti active={!reduceMotion} />
                </span>
              </div>
              <h2 className="m-0 mt-4 text-center text-[22px] font-extrabold">{result.name} #{result.serial_number}</h2>
              <p className="m-0 mt-1 text-center text-[14px] text-[var(--muted)]">{t("The anvil worked — a new collectible is yours")}</p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <Trait label={t("Model")} value={result.model ?? result.model_name ?? "—"} percent={odds(result, "model_rarity_percent", result.model_rarity_percent)} delay={0.2} />
                <Trait label={t("Backdrop")} value={result.backdrop ?? "—"} percent={odds(result, "backdrop_rarity_percent", result.background_rarity_percent)} delay={0.35} />
                <Trait label={t("Symbol")} value={result.symbol ?? result.pattern ?? "—"} percent={odds(result, "symbol_rarity_percent", result.symbol_rarity_percent)} delay={0.5} />
              </div>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <button type="button" className="forge-secondary" onClick={reset}>{t("Craft again")}</button>
                <button type="button" className="forge-primary" onClick={() => close(false)}>{t("Done")}</button>
              </div>
            </div>
          ) : (
            <>
              <div className="anvil-stage">
                <div className="anvil-col">{slot(0)}{slot(1)}</div>
                <AnvilCube gifts={placed} chance={phase === "fail" ? 0 : chance} phase={phase === "fail" ? "fail" : phase === "forging" ? "forging" : "build"} />
                <div className="anvil-col">{slot(2)}{slot(3)}</div>
              </div>

              <div className="px-5 pb-6 pt-2 text-center">
                {phase === "fail" ? (
                  <>
                    <h2 className="m-0 text-[20px] font-extrabold">{t("The anvil cracked")}</h2>
                    <p className="m-0 mt-1 text-[14px] text-[var(--muted)]">{t("No luck this time — the gifts on it are gone.")}</p>
                    <button type="button" className="forge-primary mt-5" onClick={reset}>{t("Try again")}</button>
                  </>
                ) : (
                  <>
                    <p className="m-0 text-[15px] leading-6">
                      {t("Add up to 4 gifts to craft")}{" "}
                      {target ? (
                        <strong className="inline-flex items-center gap-1 align-middle">
                          <GiftImage {...giftArtProps(target)} size={20} bare rounded="rounded-none" />
                          {target.name}
                          {nextSerial ? ` #${nextSerial.toLocaleString(locale === "ru" ? "ru-RU" : "en-US")}` : ""}
                        </strong>
                      ) : (
                        t("a collectible")
                      )}
                      .
                    </p>
                    <p className="m-0 mt-2 text-[14px] text-[var(--muted)]">{t("If it fails, these gifts are lost.")}</p>
                    {chosen.length ? (
                      <div className="anvil-inherit">
                        {inheritance.map(({ key, shares }) => (
                          <div key={key} className="anvil-inherit-row">
                            <span className="anvil-inherit-label">{t(key === "backdrop" ? "Backdrop" : key === "model" ? "Model" : "Symbol")}</span>
                            <span className="anvil-inherit-values">
                              {shares.map((share) => (
                                <span key={share.value || "random"} className="anvil-inherit-chip" data-certain={share.percent === 100 ? "true" : "false"}>
                                  {share.value || t("rarer roll")} <b className="tabular">{share.percent}%</b>
                                </span>
                              ))}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {help ? (
                      <p className="anvil-help">
                        {t("Only copies of one gift go on the anvil. One gives 20%, two 45%, three 70%, four 95%. The fewer gifts, the rarer the result: with n of four slots filled each trait is inherited from the gifts n/4 of the time (four black backdrops make a black one for certain), otherwise it is the rarest of several fresh rolls.")}
                      </p>
                    ) : null}

                    {models.length ? (
                      <div className="anvil-chips">
                        {models.slice(0, 5).map((model) => (
                          <span key={model.name} className="anvil-chip" title={model.name}>
                            <span className="anvil-chip-art">
                              {targetSlug ? (
                                <GiftImage design={targetSlug} name={model.name} model={model.name} size={30} bare rounded="rounded-none" animate="still" />
                              ) : null}
                            </span>
                            <span className="tabular">{model.rarity_percent}%</span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {models.length ? (
                      <button type="button" className="anvil-models" onClick={() => setShowModels((value) => !value)}>
                        <span className="flex -space-x-1.5">
                          {models.slice(0, 3).map((model) =>
                            targetSlug ? (
                              <GiftImage key={model.name} design={targetSlug} name={model.name} model={model.name} size={20} bare rounded="rounded-none" animate="still" />
                            ) : null
                          )}
                        </span>
                        {t("Models you can get")}
                        <ChevronRight size={15} className={showModels ? "rotate-90 transition-transform" : "transition-transform"} />
                      </button>
                    ) : null}
                    {showModels ? (
                      <ul className="anvil-model-list">
                        {models.map((model) => (
                          <li key={model.name}>
                            {targetSlug ? <GiftImage design={targetSlug} name={model.name} model={model.name} size={34} bare rounded="rounded-none" animate="still" /> : null}
                            <span className="min-w-0 flex-1 truncate text-left">{model.name}</span>
                            <span className="tabular text-[var(--muted)]">{model.rarity_percent}%</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    {error ? <p className="m-0 mt-3 text-[13px] text-[var(--danger)]">{error}</p> : null}
                    <button type="button" className="anvil-go mt-5" onClick={start} disabled={!chosen.length || phase === "forging"}>
                      <span className="text-[16px] font-extrabold">{phase === "forging" ? t("Crafting…") : t("Craft the gift")}</span>
                      <span className="text-[12.5px] font-semibold opacity-80">
                        {t("Chance of success")} {chance}%
                      </span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}

          {/* Choosing a gift for a slot: the collection, minus what is already on the anvil. */}
          <AnimatePresence>
            {picking !== null ? (
              <motion.div
                className="anvil-picker"
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", stiffness: 320, damping: 32 }}
              >
                <div className="flex items-center justify-between px-4 pb-2 pt-3">
                  <strong className="text-[16px]">{t("Choose a gift")}</strong>
                  <button type="button" className="anvil-round" onClick={() => setPicking(null)} aria-label={t("Close")}>
                    <X size={16} />
                  </button>
                </div>
                <div className="forge-picker px-3 pb-4">
                  {mine.isLoading ? (
                    <p className="col-span-full py-6 text-center text-[var(--muted)]">{t("Loading…")}</p>
                  ) : (
                    candidates
                      .filter((gift) => !slots.includes(gift.id))
                      .map((gift) => (
                        <button key={gift.id} type="button" className="forge-pick" onClick={() => place(gift.id)} title={`${gift.name} #${gift.serial_number}`}>
                          <GiftImage {...giftArtProps(gift)} size={52} bare rounded="rounded-none" animate="hover" />
                          <span className="truncate text-[11px] font-semibold">#{gift.serial_number}</span>
                        </button>
                      ))
                  )}
                  {!mine.isLoading && !candidates.filter((gift) => !slots.includes(gift.id)).length ? (
                    <p className="col-span-full py-6 text-center text-[var(--muted)]">{t("You have no more gifts to add.")}</p>
                  ) : null}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

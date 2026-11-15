"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { animate, motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ChevronRight, Gift, Plus, QrCode, Star, Sticker as StickerIcon, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { profileTheme } from "@/lib/profile-color";
import type { User } from "@/lib/types";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import { StickerLayer, StickerTray, useStickerEditor } from "./stickers";
import type { RichGift } from "../gifts/gift-gallery";

/**
 * What a balance is worth outside GRAM, for the "≈ $" line.
 *
 * Twenty of ours make one Telegram Star (the payout sheet's rate), and a Telegram Star is worth
 * about $0.013 to the people who cash them out. It is an indication, so it says "≈".
 */
const STARS_PER_XTR = 20;
const USD_PER_XTR = 0.013;
const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

export function starsInUsd(stars: number) {
  return USD.format((stars / STARS_PER_XTR) * USD_PER_XTR);
}

/** The pill under the profile's actions that opens the card: "Balance: ★ 42 071 ›". */
export function BalancePill({ balance, onOpen }: { balance: number; onOpen: () => void }) {
  const { t } = useLocale();
  return (
    <button type="button" className="balance-pill" onClick={onOpen}>
      <span className="text-[var(--muted)]">{t("Balance")}:</span>
      <Star size={15} weight="fill" className="text-[var(--stars)]" />
      <span className="tabular font-bold">{balance.toLocaleString("ru-RU")}</span>
      <ChevronRight size={15} className="text-[var(--faint)]" />
    </button>
  );
}

/**
 * The balance as a card, the way the reference shows it: a dark card lit from one corner in the
 * owner's colour, the amount in large type, what it is worth, the owner's name in capitals and
 * their best gifts stuck on like stickers.
 *
 * The card leans towards the pointer and its light follows it, so it reads as an object rather
 * than a panel. Below it, the one thing worth doing next: topping up your own, or sending its
 * owner a gift.
 */
export function BalanceCard({
  open,
  onOpenChange,
  profile,
  isMe,
  stickers,
  onGift,
  onQr
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: User;
  isMe: boolean;
  stickers: RichGift[];
  onGift: () => void;
  onQr: () => void;
}) {
  const { t, locale } = useLocale();
  const reduceMotion = useReducedMotion();
  const balance = profile.stars_balance ?? 0;
  const theme = profileTheme(profile.profile_color);
  const light = theme.slug === "default" ? "#a8a8a8" : theme.accent;

  // Tilt and light, both springs so the card settles instead of snapping back.
  const tiltX = useSpring(0, { stiffness: 160, damping: 18 });
  const tiltY = useSpring(0, { stiffness: 160, damping: 18 });
  const glowX = useSpring(28, { stiffness: 120, damping: 20 });
  const glowY = useSpring(0, { stiffness: 120, damping: 20 });
  const background = useMotionTemplate`radial-gradient(140% 120% at ${glowX}% ${glowY}%, ${light} 0%, #000 78%)`;
  const stage = useRef<HTMLDivElement>(null);

  // Decorating: the owner sticks their gifts onto the card itself, as on the reference.
  const decor = useStickerEditor(profile, "balance");
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser, enabled: isMe }).data;
  const placed = decor.stickers;

  const lean = (event: React.PointerEvent) => {
    // A card being decorated holds still, so a dragged sticker lands where the pointer is.
    if (reduceMotion || decor.editing || !stage.current) return;
    const box = stage.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    tiltY.set((x - 0.5) * 16);
    tiltX.set((0.5 - y) * 12);
    glowX.set(x * 100);
    glowY.set(y * 100);
  };
  const rest = () => {
    tiltX.set(0);
    tiltY.set(0);
    glowX.set(28);
    glowY.set(0);
  };

  // The amount counts up once when the card opens, which is the moment it is news. A motion value
  // drives the text directly, so the count never goes through React state.
  const shown = useMotionValue(balance);
  const display = useTransform(shown, (value) => Math.round(value).toLocaleString("ru-RU"));
  useEffect(() => {
    if (!open || reduceMotion) {
      shown.set(balance);
      return;
    }
    shown.set(0);
    const controls = animate(shown, balance, {
      duration: Math.min(1.1, 0.35 + Math.log10(balance + 1) * 0.16),
      ease: [0.22, 1, 0.36, 1]
    });
    return () => controls.stop();
  }, [open, balance, reduceMotion, shown]);

  const amount = balance.toLocaleString("ru-RU");
  const heading = isMe
    ? locale === "ru"
      ? <>У тебя <b>{amount}</b> <Star size={16} weight="fill" className="inline text-[var(--stars)]" /> в GRAM</>
      : <>You have <b>{amount}</b> <Star size={16} weight="fill" className="inline text-[var(--stars)]" /> in GRAM</>
    : locale === "ru"
      ? <>У {profile.display_name} <b>{amount}</b> <Star size={16} weight="fill" className="inline text-[var(--stars)]" /> в GRAM</>
      : <>{profile.display_name} has <b>{amount}</b> <Star size={16} weight="fill" className="inline text-[var(--stars)]" /> in GRAM</>;
  // Stickers the owner placed win; without any, the best gifts sit in their default spots.
  const [first, second] = placed.length || decor.editing ? [] : stickers;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="balance-overlay fixed inset-0 z-[80]" />
        <Dialog.Content
          className="fixed inset-0 z-[81] grid place-items-center overflow-y-auto px-4 py-16 outline-none"
          onClick={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false);
          }}
        >
          <Dialog.Title className="sr-only">{t("Balance")}</Dialog.Title>
          <Dialog.Description className="sr-only">{starsInUsd(balance)}</Dialog.Description>
          <Dialog.Close className="balance-close" aria-label={t("Close")}>
            <X size={20} />
          </Dialog.Close>

          <div className="flex w-full max-w-[370px] flex-col items-center">
            <motion.p
              className="m-0 mb-5 text-center text-[17px] text-white/75 [&_b]:text-white"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              {heading}
            </motion.p>

            <div ref={stage} className="balance-stage w-full" onPointerMove={lean} onPointerLeave={rest}>
              <motion.div
                className="balance-card"
                style={{ rotateX: tiltX, rotateY: tiltY, background }}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.86, rotateX: 22, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 220, damping: 22 }}
              >
                <span className="balance-card-sheen" aria-hidden />
                {placed.length || decor.editing ? (
                  <StickerLayer
                    stickers={placed}
                    editing={decor.editing}
                    selected={decor.selected}
                    onSelect={decor.setSelected}
                    onChange={decor.change}
                    size="22%"
                  />
                ) : null}
                <span className="relative z-10 flex items-center gap-2">
                  <Star size={34} weight="fill" className="balance-star text-[var(--stars)]" />
                  <motion.span className="balance-amount tabular">{display}</motion.span>
                </span>
                <span className="relative z-10 mt-1 block text-[15px] font-bold text-white/70">≈ {starsInUsd(balance)}</span>

                {first ? (
                  <span className="balance-sticker" data-slot="top" aria-hidden>
                    <GiftImage {...giftArtProps(first)} size={92} bare rounded="rounded-none" animate="always" />
                  </span>
                ) : null}

                <span className="absolute inset-x-[22px] bottom-[18px] z-10 flex items-end justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="balance-name truncate">{profile.display_name}</span>
                    {second ? (
                      <span className="balance-sticker-inline" aria-hidden>
                        <GiftImage {...giftArtProps(second)} size={46} bare rounded="rounded-none" animate="hover" />
                      </span>
                    ) : null}
                  </span>
                  <button type="button" className="balance-qr" onClick={onQr} aria-label={t("Profile QR code")}>
                    <QrCode size={21} />
                  </button>
                </span>
              </motion.div>
            </div>

            <motion.div
              className="mt-5 w-full"
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            >
              {isMe && decor.editing && me ? (
                <StickerTray
                  owner={me}
                  draft={placed}
                  selected={decor.selected}
                  premium={Boolean(me.is_premium)}
                  saving={decor.saving}
                  onAdd={decor.add}
                  onRemove={decor.remove}
                  onSave={decor.save}
                  onCancel={decor.cancel}
                />
              ) : isMe ? (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="balance-action balance-action-ghost" onClick={() => { rest(); decor.start(); }}>
                    <StickerIcon size={18} weight="fill" />
                    {t("Decorate")}
                  </button>
                  <Link href="/stars" className="balance-action" onClick={() => onOpenChange(false)}>
                    <Plus size={18} weight="bold" />
                    {t("Top up")}
                  </Link>
                </div>
              ) : (
                <button
                  type="button"
                  className="balance-action"
                  onClick={() => {
                    onOpenChange(false);
                    onGift();
                  }}
                >
                  <Gift size={18} weight="fill" />
                  {t("Send a gift")}
                </button>
              )}
            </motion.div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

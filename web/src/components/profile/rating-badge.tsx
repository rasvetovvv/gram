"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { AlertTriangle, Gift, ShoppingBag, Star } from "@/components/icons";
import { useLocale } from "@/lib/i18n";
import type { User } from "@/lib/types";

/**
 * The account's rating level, beside its presence line, and the sheet that explains it.
 *
 * The number is earned by spending (see `api/app/rating.py`): store gifts count in full, other
 * purchases at a fifth, and every gift sold on the market takes 85% of its price back off the
 * seller. A negative total is shown as a warning shield instead of a number. Everyone sees the
 * level and the progress bar; only the owner is told the points behind them.
 */
export function RatingBadge({ profile, isMe }: { profile: User; isMe: boolean }) {
  const [open, setOpen] = useState(false);
  const { t } = useLocale();
  const level = profile.rating_level ?? 0;
  // A visitor learns nothing from "level 0"; the owner gets the way into the explanation.
  if (level === 0 && !isMe) return null;
  const negative = level < 0;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rating-badge"
        data-negative={negative ? "true" : "false"}
        aria-label={negative ? t("Negative rating") : `${t("Rating level")} ${level}`}
        title={t("Rating")}
      >
        {negative ? <AlertTriangle size={12} weight="fill" /> : level}
      </button>
      <RatingSheet open={open} onOpenChange={setOpen} profile={profile} isMe={isMe} />
    </>
  );
}

function RatingSheet({
  open,
  onOpenChange,
  profile,
  isMe
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: User;
  isMe: boolean;
}) {
  const { t } = useLocale();
  const reduceMotion = useReducedMotion();
  const level = profile.rating_level ?? 0;
  const negative = level < 0;
  const progress = negative ? 1 : Math.max(0.04, Math.min(1, profile.rating_progress ?? 0));
  const rules = [
    {
      icon: Gift,
      title: t("Gifts from the store"),
      sign: "plus" as const,
      text: t("100% of Stars spent on gifts and their upgrades — for yourself or as a present.")
    },
    {
      icon: ShoppingBag,
      title: t("Market, Premium and subscriptions"),
      sign: "plus" as const,
      text: t("20% of Stars spent on the market (gifts, usernames, numbers), on Premium and on paid subscriptions.")
    },
    {
      icon: Star,
      title: t("Selling gifts"),
      sign: "minus" as const,
      text: t("85% of the price of every gift sold. Only the seller loses it — whoever gave the gift keeps theirs.")
    }
  ];
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t("Rating")}>
      <div className="grid gap-5 pb-2">
        <div className="pt-2">
          <div className="relative h-9 overflow-hidden rounded-full bg-[var(--surface-raised)] shadow-[inset_0_0_0_1px_var(--line)]">
            <motion.div
              className="rating-bar absolute inset-y-0 left-0 rounded-full"
              data-negative={negative ? "true" : "false"}
              initial={reduceMotion ? false : { width: "0%" }}
              animate={{ width: `${progress * 100}%` }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />
            <span className="relative z-10 flex h-full items-center justify-between px-4 text-[13px] font-bold">
              <span>{negative ? t("Below zero") : `${t("Level")} ${level}`}</span>
              {!negative && profile.rating_next_level_at ? <span className="text-white/75">{t("Level")} {level + 1}</span> : null}
            </span>
          </div>
          {isMe && typeof profile.rating_points === "number" ? (
            <p className="mb-0 mt-2 text-center text-[13px] text-[var(--muted)]">
              <span className="tabular font-semibold text-[var(--ink)]">{profile.rating_points.toLocaleString()}</span>
              {profile.rating_next_level_at ? <> / <span className="tabular">{profile.rating_next_level_at.toLocaleString()}</span></> : null}
              {" "}{t("rating points")}
            </p>
          ) : null}
        </div>
        <p className="m-0 text-center text-[15px] leading-6 text-[var(--muted)]">
          {t("The rating shows how many Stars a person has spent in GRAM. It is affected by:")}
        </p>
        <ul className="m-0 grid list-none gap-4 p-0">
          {rules.map((rule) => (
            <li key={rule.title} className="flex items-start gap-3">
              <span className="grid size-10 flex-none place-items-center rounded-[12px] bg-[var(--surface-raised)] text-[var(--ink)] shadow-[inset_0_0_0_1px_var(--line)]">
                <rule.icon size={20} />
              </span>
              <span className="min-w-0">
                <strong className="block text-[15px]">{rule.title}</strong>
                <span className="mt-0.5 block text-[13.5px] leading-5 text-[var(--muted)]">
                  <span className="rating-sign" data-sign={rule.sign}>{rule.sign === "plus" ? t("plus") : t("minus")}</span>{" "}
                  {rule.text}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="profile-primary-action !min-h-12 w-full text-[16px] font-bold" onClick={() => onOpenChange(false)}>
          OK
        </button>
      </div>
    </BottomSheet>
  );
}

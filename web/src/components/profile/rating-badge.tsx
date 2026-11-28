"use client";

import { useState, type CSSProperties } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, Crown, Gift, Tag } from "@/components/icons";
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
  const level = profile.rating_level ?? 0;
  const negative = level < 0;
  const progress = negative ? 1 : Math.max(0.04, Math.min(1, profile.rating_progress ?? 0));
  const compact = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  const points = profile.rating_points;
  const next = profile.rating_next_level_at;
  // The pill rides the end of the bar, kept inside the card at either extreme.
  const pillAt = Math.min(82, Math.max(18, progress * 100));
  const rules = [
    { icon: Gift, title: t("Gifts from the store"), sign: "plus" as const, text: t("100% of Stars spent on gifts and their upgrades — for yourself or as a present.") },
    { icon: Crown, title: t("Market, Premium and subscriptions"), sign: "plus" as const, text: t("20% of Stars spent on the market (gifts, usernames, numbers), on Premium and on paid subscriptions.") },
    { icon: Tag, title: t("Selling gifts"), sign: "minus" as const, text: t("85% of the price of every gift sold. Only the seller loses it — whoever gave the gift keeps theirs.") }
  ];
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="gift-popup-overlay" />
        <Dialog.Content className="rating-popup" aria-describedby={undefined}>
          {/* The pill pops in at the bar's start, rides to the progress point, swings once and
              settles level — the reference's motion, measured frame by frame, in CSS keyframes. */}
          <div className="rating-meter" style={{ "--pill-at": `${pillAt}%`, "--fill": `${progress * 100}%` } as CSSProperties}>
            <span className="rating-pill" data-negative={negative ? "true" : "false"}>
              {negative ? <AlertTriangle size={20} weight="fill" /> : <Crown size={22} weight="fill" />}
              {negative ? (
                <strong>{t("Below zero")}</strong>
              ) : typeof points === "number" ? (
                <>
                  <strong>{compact(points)}</strong>
                  {next ? <small>/ {compact(next)}</small> : null}
                </>
              ) : (
                <strong>{level}</strong>
              )}
            </span>
            <div className="rating-track">
              <div className="rating-fill" data-negative={negative ? "true" : "false"} />
              <span className="rating-track-labels">
                <span>{negative ? t("Below zero") : `${t("Level")} ${level}`}</span>
                {!negative && next ? <span>{t("Level")} {level + 1}</span> : null}
              </span>
            </div>
          </div>
          <Dialog.Title className="rating-popup-title">{t("Rating")}</Dialog.Title>
          <p className="rating-popup-lead">
            {isMe ? (
              t("The rating reflects your activity in GRAM. What affects it:")
            ) : (
              <>
                {t("The rating reflects the activity of")} <strong>{profile.display_name}</strong> {t("in GRAM. What affects it:")}
              </>
            )}
          </p>
          <ul className="rating-rules">
            {rules.map((rule) => (
              <li key={rule.title}>
                <rule.icon size={26} />
                <span className="min-w-0">
                  <strong>{rule.title}</strong>
                  <span className="rating-rule-text">
                    <span className="rating-chip" data-sign={rule.sign}>
                      {rule.sign === "plus" ? t("credited") : t("deducted")}
                    </span>{" "}
                    {rule.text}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="rating-popup-ok" onClick={() => onOpenChange(false)}>
            {t("Got it")}
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

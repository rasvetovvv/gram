"use client";

import * as Popover from "@radix-ui/react-popover";
import { useId } from "react";
import { useLocale } from "@/lib/i18n";

/**
 * The visit streak, as the reference shows it beside the handle: a small glassy pill with a
 * flickering flame and the number of days. The flame changes colour as the run grows, and a tap
 * opens a card with the run, its tier, today's status, the record and every day ever counted.
 *
 * The flame is our own drawing; only the idea — colour by tier, a soft glow, a gentle flicker —
 * follows the reference.
 */
type Tier = { min: number; name: string; rarity: string; from: string; to: string; core: string };

const TIERS: Tier[] = [
  { min: 1, name: "Spark", rarity: "Common", from: "#ffd36a", to: "#ff8a1f", core: "#fff4cc" },
  { min: 7, name: "Fire", rarity: "Uncommon", from: "#ff9a4a", to: "#ff3d4d", core: "#ffe1c2" },
  { min: 30, name: "Crimson flame", rarity: "Rare", from: "#ff7ad9", to: "#c026d3", core: "#ffe0f6" },
  { min: 100, name: "Blue flame", rarity: "Epic", from: "#7cc4ff", to: "#5b5bf6", core: "#e3efff" },
  { min: 365, name: "Eternal flame", rarity: "Legendary", from: "#67e8f9", to: "#2dd4bf", core: "#fff6d6" }
];

function tierFor(days: number) {
  let index = 0;
  TIERS.forEach((tier, position) => {
    if (days >= tier.min) index = position;
  });
  return { tier: TIERS[index], level: index + 1 };
}

function Flame({ tier, size }: { tier: Tier; size: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="streak-flame">
      <defs>
        <linearGradient id={`flame-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tier.from} />
          <stop offset="100%" stopColor={tier.to} />
        </linearGradient>
      </defs>
      <path
        fill={`url(#flame-${id})`}
        d="M12.4 2.2c.3 2.4-.7 4-2.1 5.6-1.6 1.8-3.6 3.9-3.6 7.2A5.3 5.3 0 0 0 12 20.4a5.4 5.4 0 0 0 5.5-5.6c0-2.3-1-4-2-5.2-.3 1.4-1 2.3-1.9 2.7.4-3.5-.4-7.4-1.2-10.1Z"
      />
      <path fill={tier.core} d="M12 20.2a2.5 2.5 0 0 1-2.4-2.6c0-1.7 1.3-2.7 2.1-3.9.4 1.1 1.6 1.8 2 3.3.4 1.6-.4 3.2-1.7 3.2Z" />
    </svg>
  );
}

export function StreakBadge({
  days,
  best,
  total,
  today,
  isMe
}: {
  days: number;
  best: number;
  total: number;
  today: boolean;
  isMe: boolean;
}) {
  const { t, locale } = useLocale();
  const { tier, level } = tierFor(days);
  const dayWord = (count: number) => {
    if (locale !== "ru") return count === 1 ? "day" : "days";
    const n = Math.abs(count) % 100;
    const last = n % 10;
    if (n > 10 && n < 20) return "дней";
    if (last === 1) return "день";
    if (last >= 2 && last <= 4) return "дня";
    return "дней";
  };
  const format = (value: number) => value.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="streak-pill" aria-label={`${t("Streak")}: ${format(days)} ${dayWord(days)}`}>
          <span className="streak-pill-icon" style={{ "--glow": tier.to } as React.CSSProperties}>
            <Flame tier={tier} size={20} />
          </span>
          <span className="streak-pill-count">{format(days)}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="bottom" align="center" sideOffset={8} collisionPadding={12} className="streak-card">
          <div className="flex items-center gap-3">
            <span className="streak-card-icon" style={{ "--glow": tier.to } as React.CSSProperties}>
              <Flame tier={tier} size={26} />
            </span>
            <span className="min-w-0">
              <strong className="block text-[15px] font-bold text-[#f7f7f7]">
                {format(days)} {dayWord(days)}
              </strong>
              <span className="block text-[12.5px] font-semibold" style={{ color: tier.to }}>
                {t(tier.name)} · {t(tier.rarity)}
              </span>
            </span>
          </div>
          <dl className="streak-card-rows">
            <div>
              <dt>{t("Status")}</dt>
              <dd data-tone={today ? "ok" : "wait"}>
                {today ? t("Streak is active today") : isMe ? t("Open GRAM today to keep it") : t("Not counted today yet")}
              </dd>
            </div>
            <div>
              <dt>{t("Record")}</dt>
              <dd>
                {format(Math.max(best, days))} {dayWord(Math.max(best, days))}
              </dd>
            </div>
            <div>
              <dt>{t("Total days")}</dt>
              <dd>{format(Math.max(total, days))}</dd>
            </div>
            <div>
              <dt>{t("Level")}</dt>
              <dd>{level === TIERS.length ? t("maximum") : `${level} ${t("of")} ${TIERS.length}`}</dd>
            </div>
          </dl>
          <p className="streak-card-note">
            {t("Flames grow by one for every day you open GRAM. Miss a day and the run starts again; Premium forgives one.")}
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

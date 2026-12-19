"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AudioLines,
  BadgeCheck,
  Clock,
  CreditCard,
  Crown,
  Download,
  EyeOff,
  Flame,
  Gauge,
  Gem,
  Gift,
  ImageIcon,
  Languages,
  Palette,
  RefreshCw,
  ShieldCheck,
  SmilePlus,
  Sparkles,
  Star,
  Upload,
  Video,
  X
} from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { PremiumBenefit, PremiumLimit, PremiumPaymentMethod } from "@/lib/types";
import { TopUpButton } from "../stars/top-up-button";
import { useToast } from "../ui/toast";

const ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  crown: Crown,
  palette: Palette,
  "badge-check": BadgeCheck,
  sparkles: Sparkles,
  gauge: Gauge,
  "audio-lines": AudioLines,
  languages: Languages,
  "smile-plus": SmilePlus,
  video: Video,
  image: ImageIcon,
  upload: Upload,
  download: Download,
  flame: Flame,
  clock: Clock,
  gift: Gift,
  "eye-off": EyeOff
};

const METHOD_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  stars: Star,
  card: CreditCard,
  crypto: Gem
};

/**
 * GRAM Premium as the reference lays out its own: one wide window with the product and the way to
 * pay on the left, and on the right «Что входит · 30 дней» as a grid of cards, the free / Premium
 * limits and the payment methods. On a phone the two halves stack.
 *
 * Every card and every number comes from `/api/premium/plan`, whose table is the one the
 * endpoints enforce — nothing here promises what the server does not do.
 */
export function PremiumSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { t, locale } = useLocale();
  const plan = useQuery({ queryKey: ["premium-plan"], queryFn: api.premiumPlan, enabled: open });
  const data = plan.data;
  const active = Boolean(data?.entitlement?.active);
  const balance = data?.stars_balance ?? 0;
  const priceStars = data?.price_stars ?? 0;
  const affordable = balance >= priceStars;
  const purchase = useMutation({
    mutationFn: api.purchasePremium,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["premium-plan"] }),
        queryClient.invalidateQueries({ queryKey: ["premium"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["stars", "wallet"] }),
        queryClient.invalidateQueries({ queryKey: ["stars", "transactions"] })
      ]);
      notify(active ? t("GRAM Premium extended") : t("GRAM Premium purchased"), { variant: "success" });
    },
    onError: (error: Error) => notify(t("Couldn't purchase Premium"), { variant: "error", detail: error.message })
  });

  const fiat = data ? `${data.price_fiat} ${data.fiat_currency === "UAH" ? "грн" : data.fiat_currency}` : "";
  const dateFormat = new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "long", year: "numeric" });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="prem-overlay" />
        <Dialog.Content className="prem-modal" aria-describedby={undefined}>
          <Dialog.Close className="prem-close" aria-label={t("Close")}>
            <X size={18} />
          </Dialog.Close>

          <aside className="prem-side">
            <span className="prem-glow" aria-hidden />
            <span className="prem-icon" aria-hidden>
              <Star size={38} fill="currentColor" />
            </span>
            <Dialog.Title className="prem-title">GRAM Premium</Dialog.Title>
            <p className="prem-lead">{t("A beautiful profile, expanded limits, and early access to new features.")}</p>
            {data ? (
              <p className="prem-price">
                <strong>{fiat}</strong> <span>/ {t("month")}</span>
              </p>
            ) : null}
            {active && data?.entitlement ? (
              <div className="prem-active">
                <strong>
                  {t("Active until")} {dateFormat.format(new Date(data.entitlement.expires_at))}
                </strong>
                {data.entitlement.gifted_by ? <span>{t("A gift from")} @{data.entitlement.gifted_by.username}</span> : null}
                <span>
                  {t("No auto-renewal — each payment adds")} {data.period_days} {t("days")}.
                </span>
              </div>
            ) : null}

            <div className="prem-actions">
              {data ? (
                <>
                  <button
                    type="button"
                    className="prem-pay"
                    onClick={() => purchase.mutate()}
                    disabled={purchase.isPending || !affordable}
                  >
                    {purchase.isPending ? t("Processing…") : `${active ? t("Extend with stars") : t("Pay with stars")} · ${priceStars}`}
                    <Star size={16} fill="#fbbf24" className="text-[#fbbf24]" />
                  </button>
                  {!affordable ? (
                    <TopUpButton label={`${t("Top up stars")} · ${t("still needed")} ${Math.max(priceStars - balance, 0)} ★`} className="prem-secondary" />
                  ) : null}
                </>
              ) : null}
              <button type="button" className="prem-refresh" onClick={() => plan.refetch()} disabled={plan.isFetching}>
                <RefreshCw size={15} className={plan.isFetching ? "animate-spin" : undefined} />
                {t("Refresh subscription status")}
              </button>
              {purchase.error ? <p className="prem-error">{purchase.error.message}</p> : null}
            </div>
          </aside>

          <div className="prem-main">
            {plan.isLoading ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Array.from({ length: 6 }, (_, index) => (
                  <div key={index} className="skeleton h-36 rounded-[16px]" />
                ))}
              </div>
            ) : plan.isError ? (
              <div className="explore-empty">
                <strong>{t("Couldn't load the subscription")}</strong>
                <span>{plan.error.message}</span>
                <button className="chn-follow mt-2" onClick={() => plan.refetch()}>
                  {t("Retry")}
                </button>
              </div>
            ) : data ? (
              <>
                <p className="prem-label">
                  {t("What's included")} · {data.period_days} {t("days")}
                </p>
                <div className="prem-grid">
                  {data.benefits.map((benefit) => (
                    <BenefitCard key={benefit.slug} benefit={benefit} />
                  ))}
                </div>

                <p className="prem-label">{t("Free / Premium limits")}</p>
                <div className="prem-limits">
                  {data.limits.map((limit) => (
                    <LimitRow key={limit.slug} limit={limit} />
                  ))}
                </div>

                <p className="prem-label">
                  {t("Payment")}
                  <span className="prem-secure">
                    <ShieldCheck size={13} /> {t("secure payment")}
                  </span>
                </p>
                <div className="prem-methods">
                  {data.payment_methods.map((method) => (
                    <MethodRow key={method.slug} method={method} balance={balance} />
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function BenefitCard({ benefit }: { benefit: PremiumBenefit }) {
  const { t } = useLocale();
  const Icon = ICONS[benefit.icon] ?? Sparkles;
  return (
    <div className="prem-card" data-soon={benefit.soon ? "true" : "false"}>
      <span className="prem-card-icon">
        <Icon size={17} />
      </span>
      <strong>{benefit.title}</strong>
      <p>{benefit.description}</p>
      {benefit.soon ? <span className="prem-soon">{t("soon")}</span> : null}
    </div>
  );
}

function LimitRow({ limit }: { limit: PremiumLimit }) {
  const show = (value: number) => (value < 0 ? "∞" : value.toLocaleString("ru-RU"));
  return (
    <div className="prem-limit">
      <span className="prem-limit-title">{limit.title}</span>
      <span className="prem-limit-cell">
        <small>FREE</small>
        <b>{show(limit.free)}</b>
      </span>
      <span className="prem-limit-cell" data-premium="true">
        <small>PREMIUM</small>
        <b>{show(limit.premium)}</b>
      </span>
    </div>
  );
}

function MethodRow({ method, balance }: { method: PremiumPaymentMethod; balance: number }) {
  const { t } = useLocale();
  const Icon = METHOD_ICONS[method.kind] ?? CreditCard;
  return (
    <div className="prem-method" data-available={method.available ? "true" : "false"}>
      <span className="prem-card-icon" data-tone={method.kind}>
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <strong>
          {method.title}
          <span className="prem-chip" data-available={method.available ? "true" : "false"}>
            {method.available ? t("available") : t("soon")}
          </span>
        </strong>
        <small>{method.available && method.kind === "stars" ? `${method.subtitle} ${t("Balance")}: ${balance} ★` : method.subtitle}</small>
        {method.badges.length ? (
          <span className="prem-badges">
            {method.badges.map((badge) => (
              <span key={badge}>{badge}</span>
            ))}
          </span>
        ) : null}
      </span>
    </div>
  );
}

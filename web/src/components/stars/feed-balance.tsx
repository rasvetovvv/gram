"use client";

import * as Popover from "@radix-ui/react-popover";
import { Star } from "@/components/icons";
import Link from "next/link";
import { useState } from "react";
import { useLocale } from "@/lib/i18n";
import { useUiStore } from "@/store/ui";

const REFERENCE_STARS = 10_000;
const REFERENCE_USD = 13;

export function FeedBalance({ stars, mobile = false }: { stars: number; mobile?: boolean }) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const [open, setOpen] = useState(false);
  const openTopUp = useUiStore((state) => state.openTopUp);
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const estimate = dollars.format(stars * REFERENCE_USD / REFERENCE_STARS);
  const count = Intl.NumberFormat(locale).format(stars);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger
      className={mobile ? "feed-balance-button feed-balance-mobile" : "feed-balance-button feed-balance"}
      aria-label={ru ? `Баланс звёзд: ${count}` : `Stars balance: ${count}`}
    >
      <Star size={18} weight={open ? "duotone" : "fill"} aria-hidden />
      {count}
      {open && <span className="feed-balance-estimate">≈ {estimate}</span>}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="feed-balance-popup" align="end" sideOffset={9} collisionPadding={12} aria-label={ru ? "Баланс" : "Balance"}>
        <h2>{ru ? "Баланс" : "Balance"}</h2>
        <strong><Star size={29} weight="duotone" aria-hidden />{count}</strong>
        <p className="feed-balance-dollar">≈ {estimate}</p>
        <div className="feed-balance-actions">
          <button type="button" className="signal-button" onClick={() => { setOpen(false); openTopUp(); }}>{ru ? "Пополнить" : "Top up"}</button>
          <Link className="quiet-button" href="/stars#ledger-title" onClick={() => setOpen(false)}>{ru ? "История" : "History"}</Link>
        </div>
        <p className="feed-balance-reference">
          {ru
            ? `Справочная оценка: ${REFERENCE_STARS.toLocaleString(locale)} ★ ≈ ${dollars.format(REFERENCE_USD)}. Цена покупки может отличаться.`
            : `For comparison: ${REFERENCE_STARS.toLocaleString(locale)} ★ ≈ ${dollars.format(REFERENCE_USD)}. The checkout price may differ.`}
        </p>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

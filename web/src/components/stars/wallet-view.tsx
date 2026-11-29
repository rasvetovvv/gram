"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, Plus, Send, Star, WalletCards } from "@/components/icons";
import Link from "next/link";
import { useState } from "react";
import { socialApi } from "@/lib/social-api";
import { useLocale } from "@/lib/i18n";
import { CryptoExchangeSheet } from "./crypto-exchange-sheet";
import { PayoutSheet } from "./payout-sheet";
import { TopUpSheet } from "./top-up-sheet";

/** Telegram pays about $0.013 per star to whoever cashes out; the figure is an indication. */
const USD_PER_XTR = 0.013;

/**
 * «Кошелёк», laid out like the reference's /dashboard/wallet but holding only what GRAM really
 * has: the stars on the account, the USDT/TON → stars exchange, and a TON wallet that is not
 * connected yet. The reference's own coin (UNX) has no counterpart here, so nothing pretends to be one.
 */
export function WalletView() {
  const { t } = useLocale();
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const wallet = useQuery({ queryKey: ["stars", "wallet"], queryFn: socialApi.starsWallet });
  const balance = wallet.data?.balance ?? 0;
  const payoutsOpen = wallet.data?.payouts_enabled !== false;
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(balance * USD_PER_XTR);

  return (
    <div className="mx-auto w-full max-w-[640px] px-3 pb-24 pt-4 sm:px-4 md:pb-10">
      <div className="mobile-topbar">
        <span className="wordmark">{t("Wallet")}</span>
        <WalletCards size={20} />
      </div>

      <p className="wallet-label">{t("My stars in GRAM")}</p>
      <section className="wallet-group">
        <div className="wallet-row">
          <span className="wallet-coin" aria-hidden>
            <Star size={22} fill="currentColor" />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="!text-[17px]">
              {wallet.isPending ? "…" : balance.toLocaleString("ru-RU")} ★
            </strong>
            <small>{t("On your GRAM account — no wallet needed")}</small>
          </span>
        </div>
        <div className="wallet-row !block">
          <span className="flex items-baseline gap-1.5">
            <strong className="!text-[17px]">≈ {usd}</strong>
            <small className="!inline">{t("at Telegram's payout rate")}</small>
          </span>
          <small>1 ★ ≈ $0.013</small>
        </div>
        <div className="wallet-actions">
          <button type="button" className="wallet-primary" onClick={() => setTopUpOpen(true)}>
            <Plus size={18} /> {t("Top up")}
          </button>
          {payoutsOpen ? (
            <button type="button" className="wallet-secondary" onClick={() => setPayoutOpen(true)}>
              <ArrowDownToLine size={17} /> {t("Withdraw")}
            </button>
          ) : (
            <Link href="/stars" className="wallet-secondary">
              <Send size={17} /> {t("Send")}
            </Link>
          )}
        </div>
      </section>

      <section className="wallet-banner">
        <span className="min-w-0 flex-1">
          <strong>{t("Exchange for stars")}</strong>
          <small>{t("TON or USDT → stars at pack prices")}</small>
        </span>
        <button type="button" className="wallet-banner-button" onClick={() => setExchangeOpen(true)}>
          {t("Exchange")}
        </button>
      </section>

      <section className="wallet-ton">
        <span className="wallet-ton-mark" aria-hidden>
          <WalletCards size={30} />
        </span>
        <h2>{t("TON wallet")}</h2>
        <p>
          {t("Optional. Stars live on your GRAM account and are spent from there. A wallet will be needed to move value to the blockchain or top up from it.")}
        </p>
        <button type="button" className="wallet-primary w-full max-w-[380px]" disabled title={t("Coming later")}>
          {t("Connect a wallet — soon")}
        </button>
        <p className="!mt-3 !text-[13.5px]">
          {t("Tonkeeper, Wallet in Telegram, MyTonWallet and others. Keys stay with you — GRAM never sees them.")}
        </p>
      </section>

      <p className="wallet-label">{t("About stars")}</p>
      <section className="wallet-group">
        <div className="wallet-row !block">
          <strong>{t("Stars")}</strong>
          <small>{t("GRAM's currency for gifts, Premium, subscriptions and support")}</small>
        </div>
        <div className="wallet-row !block">
          <strong>{t("Telegram Stars and USDT")}</strong>
          <small>{t("Ways to top up")}</small>
        </div>
        <Link href="/stars" className="wallet-row !flex">
          <span className="min-w-0 flex-1">
            <strong>{t("History and statistics")}</strong>
            <small>{t("Every credit and debit with a running balance")}</small>
          </span>
          <span className="text-[#3e88f7]">›</span>
        </Link>
      </section>

      <TopUpSheet open={topUpOpen} onOpenChange={setTopUpOpen} />
      <CryptoExchangeSheet open={exchangeOpen} onOpenChange={setExchangeOpen} />
      <PayoutSheet open={payoutOpen} onOpenChange={setPayoutOpen} balance={balance} enabled={payoutsOpen} />
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowUpRight,
  ChartColumn,
  Check,
  Plus,
  RotateCcw,
  Send,
  Star,
  X
} from "@/components/icons";
import { useEffect, useRef, useMemo, useState } from "react";
import { socialApi } from "@/lib/social-api";
import type { StarTransaction } from "@/lib/social-types";
import { PayoutSheet } from "./payout-sheet";
import { SendStarsSheet, type SendStarsForm } from "./send-stars-sheet";
import styles from "./stars.module.css";
import { useLocale } from "@/lib/i18n";

/** Telegram pays about $0.013 per star to whoever cashes out; the figure is an indication. */
const USD_PER_XTR = 0.013;
import { StarReceiptSheet } from "./star-receipt-sheet";
import { TopUpSheet } from "./top-up-sheet";

type LedgerFilter = "all" | "credit" | "spend";

const filterLabels: Record<LedgerFilter, string> = {
  all: "All transactions",
  credit: "Credits",
  spend: "Debits"
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("ru-RU").format(value);
}

function formatDate(value: string, locale = "ru") {
  return new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

const KIND_LABELS: Record<string, string> = {
  welcome: "starting balance",
  top_up: "top-ups",
  stars_telegram: "purchases via Telegram",
  stars_refund: "payment refunds",
  stars_refund_reversed: "reversed refunds",
  transfer_sent: "transfers",
  transfer_received: "received transfers",
  subscription: "creator subscriptions",
  premium_purchase: "GRAM Premium",
  gift_purchase: "gifts",
  gift_sale: "gift sales",
  gift_exchange: "gift exchanges",
  gift_transfer: "gift transfer fees",
  username_purchase: "collectible usernames",
  username_sale: "username sales",
  username_offer_hold: "username bids",
  username_offer_refund: "bid refunds",
  refund: "refunds",
  channel_promotion: "channel promotion"
};

function kindLabel(kind: string) {
  return KIND_LABELS[kind] ?? kind.replace(/_/g, " ");
}

function transactionMeta(transaction: StarTransaction) {
  if (transaction.kind === "refund") {
    return { label: "Refund", icon: RotateCcw, tone: styles.refund };
  }
  if (transaction.amount >= 0) {
    return { label: "Credit", icon: ArrowDownLeft, tone: styles.credit };
  }
  return { label: "Debit", icon: ArrowUpRight, tone: styles.spend };
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Couldn’t load data";
}

export function StarsWalletView({ initialRecipient = "" }: { initialRecipient?: string }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  // Which operation has its receipt open. The row is the button, so the whole record travels.
  const [openReceipt, setOpenReceipt] = useState<StarTransaction | null>(null);
  /* The transfer form remounts with the sheet, so the ?to= recipient is held here and
   * dropped after the first visit — otherwise every later open would re-prefill it. */
  const [prefill, setPrefill] = useState(initialRecipient);
  const queryRecipientHandled = useRef(false);

  const wallet = useQuery({ queryKey: ["stars", "wallet"], queryFn: socialApi.starsWallet });
  const transactions = useQuery({
    queryKey: ["stars", "transactions"],
    queryFn: socialApi.starTransactions
  });

  useEffect(() => {
    if (!initialRecipient || queryRecipientHandled.current) return;
    queryRecipientHandled.current = true;
    setSendOpen(true);
  }, [initialRecipient]);

  /* The dock and the gift sheet read the balance from ["me"], so a credit here has to
   * invalidate that cache too or those surfaces keep showing the old number. */
  async function refreshBalanceConsumers() {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  }

  /*
   * Topping up is a Telegram Stars payment inside GRAM's own bot, so the sheet owns that flow
   * end to end: it opens the order, watches it, and refreshes these caches when the money lands.
   * There is no in-app "credit yourself" path left to call from here.
   */

  const sendStars = useMutation({
    mutationFn: ({ to_username, amount, message }: SendStarsForm) =>
      socialApi.sendStars(to_username, amount, message),
    onSuccess: async (receipt) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["stars", "wallet"] }),
        queryClient.invalidateQueries({ queryKey: ["stars", "transactions"] }),
        refreshBalanceConsumers()
      ]);
      setNotice(`Sent ${formatNumber(receipt.amount)} ★ to @${receipt.recipient.username}`);
      setSendOpen(false);
    }
  });

  const filteredTransactions = useMemo(() => {
    const items = transactions.data ?? [];
    // Refunds are credits, so they belong to “Credits” rather than a tab of their own.
    if (filter === "credit") return items.filter((item) => item.amount > 0);
    if (filter === "spend") return items.filter((item) => item.amount < 0);
    return items;
  }, [filter, transactions.data]);

  const ledgerStats = useMemo(() => {
    const items = transactions.data ?? [];
    const sum = (list: typeof items) =>
      list.reduce((total, item) => total + Math.abs(item.amount), 0);
    const spent = items.filter((item) => item.amount < 0);
    const byKind = new Map<string, number>();
    for (const item of spent) {
      byKind.set(item.kind, (byKind.get(item.kind) ?? 0) + Math.abs(item.amount));
    }
    const top = [...byKind.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      operations: items.length,
      credited: sum(items.filter((item) => item.amount > 0)),
      spent: sum(spent),
      topKind: top ? { kind: top[0], amount: top[1] } : null
    };
  }, [transactions.data]);

  const balance = wallet.data?.balance ?? null;
  /* Absent reads as open, so an older response cannot hide a working button. */
  const payoutsOpen = wallet.data?.payouts_enabled !== false;

  const { t, locale } = useLocale();
  const usd = balance === null ? null : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(balance * USD_PER_XTR);

  return (
    <div className="mx-auto w-full max-w-[744px] pb-24 md:pb-10">
      <div className="mobile-topbar">
        <span className="wordmark">{t("Stars")}</span>
        <Star size={20} className="text-[var(--stars)]" fill="currentColor" />
      </div>

      {/* The reference's page: «Звёзды», then one card that is all about the balance — the star,
          the number, its rough dollar value, what stars are for, and the two main actions. */}
      <h1 className="m-0 px-4 pb-1 pt-4 text-[28px] font-semibold leading-tight tracking-[-0.01em] text-[#f7f7f7] sm:px-5">{t("Stars")}</h1>

      {notice ? (
        <button className={styles.notice} type="button" onClick={() => setNotice(null)}>
          <span>
            <Check size={17} /> {notice}
          </span>
          <X size={16} aria-label={t("Hide notification")} />
        </button>
      ) : null}

      <div className="px-3 sm:px-4">
        <section className="stars-hero" aria-labelledby="stars-balance-title">
          <span className="stars-hero-glow" aria-hidden />
          <span className="stars-hero-star" aria-hidden>
            <Star size={78} fill="currentColor" strokeWidth={1} />
          </span>
          <div className="stars-hero-balance">
            {wallet.isPending ? (
              <span className={styles.balanceSkeleton} aria-label={t("Balance loading")} />
            ) : wallet.isError ? (
              <button className={styles.retryLink} type="button" onClick={() => wallet.refetch()}>
                {t("Retry loading")}
              </button>
            ) : (
              formatNumber(wallet.data.balance)
            )}
          </div>
          <p className="stars-hero-caption" id="stars-balance-title">
            {t("Your balance")}
            {usd ? <> · <strong>≈ {usd}</strong></> : null}
          </p>
          <p className="stars-hero-text">{t("Stars are used to pay for content, gifts, and services within GRAM.")}</p>

          <div className="stars-hero-actions">
            <button className="stars-action" data-primary="true" type="button" onClick={() => setTopUpOpen(true)}>
              <Plus size={19} /> {t("Top up")}
            </button>
            <button
              className="stars-action"
              type="button"
              onClick={() => setStatsOpen((open) => !open)}
              aria-expanded={statsOpen}
              aria-controls="stars-statistics"
            >
              <ChartColumn size={18} /> {t("Statistics")}
            </button>
          </div>
          {/* GRAM's own extras beside the reference's two: sending stars, and taking them out when
              payouts are open. A closed way out is not offered at all. */}
          <div className="stars-hero-links">
            <button type="button" onClick={() => setSendOpen(true)}>
              <Send size={15} /> {t("Send stars")}
            </button>
            {payoutsOpen ? (
              <button type="button" onClick={() => setPayoutOpen(true)}>
                <ArrowDownToLine size={15} /> {t("Withdraw")}
              </button>
            ) : null}
          </div>
        </section>

        {statsOpen ? (
          <section className="stars-row-card rise-in mt-3 block" id="stars-statistics">
            <p className="m-0 text-[15px] font-semibold text-[#f7f7f7]">{t("Transaction statistics")}</p>
            <dl className={styles.statGrid}>
              <div>
                <dt>{t("Credited")}</dt>
                <dd style={{ color: "var(--online)" }}>+{formatNumber(ledgerStats.credited)} ★</dd>
              </div>
              <div>
                <dt>{t("Debited")}</dt>
                <dd style={{ color: "var(--stars)" }}>−{formatNumber(ledgerStats.spent)} ★</dd>
              </div>
              <div>
                <dt>{t("Transactions")}</dt>
                <dd>{formatNumber(ledgerStats.operations)}</dd>
              </div>
            </dl>
            {ledgerStats.topKind ? (
              <p className="mb-0 mt-2.5 text-[13.5px] text-[#949494]">
                {t("Most goes to")} {t(kindLabel(ledgerStats.topKind.kind))} — {formatNumber(ledgerStats.topKind.amount)} ★
              </p>
            ) : null}
          </section>
        ) : null}

        <div className="stars-row-card mt-3">
          <span className="stars-row-icon" data-tone="telegram">
            <Send size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <strong>{t("Telegram bot")}</strong>
            <span>{t("Purchases, sign-in and recovery through Telegram")}</span>
          </span>
          {/* Nothing links a GRAM account to Telegram yet, so the control says so plainly. */}
          <button className="stars-row-action" type="button" disabled title={t("Telegram linking is coming later")}>
            {t("Soon")}
          </button>
        </div>
      </div>

      <section aria-labelledby="ledger-title">
        <div className="explore-section-head">
          <h2 id="ledger-title" className="explore-label">{t("Transactions")}</h2>
          {wallet.data ? <span className="text-[12.5px] text-[#6d6d6d]">{t("Updated")} {formatDate(wallet.data.updated_at, locale)}</span> : null}
        </div>
        <div className="stars-ledger">
          <div className="chn-chips !mt-0 px-3 pt-3" role="tablist" aria-label={t("Transaction filter")}>
            {(Object.keys(filterLabels) as LedgerFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                className="chn-chip"
                aria-selected={filter === key}
                aria-controls="ledger-panel"
                data-active={filter === key}
                onClick={() => setFilter(key)}
              >
                {t(filterLabels[key])}
              </button>
            ))}
          </div>

          <div id="ledger-panel" role="tabpanel">
            {transactions.isPending ? (
              <div className={styles.ledgerLoading} aria-label={t("History loading")}>
                <span />
                <span />
                <span />
              </div>
            ) : transactions.isError ? (
              <div className="explore-empty">
                <Star size={26} />
                <strong>{t("History failed to load")}</strong>
                <span>{messageFrom(transactions.error)}</span>
                <button type="button" className="chn-follow mt-2" onClick={() => transactions.refetch()}>
                  {t("Try again")}
                </button>
              </div>
            ) : filteredTransactions.length === 0 ? (
              <div className="explore-empty">
                <span className="stars-empty-icon"><Star size={26} fill="currentColor" /></span>
                <strong>{t("No transactions yet")}</strong>
                <span>{t("Top-ups and spending will appear here with a running balance.")}</span>
              </div>
            ) : (
              <ul key={filter} className="panel-enter m-0 list-none p-0 pt-1">
                {filteredTransactions.map((transaction) => {
                  const meta = transactionMeta(transaction);
                  const Icon = meta.icon;
                  return (
                    <li key={transaction.id}>
                      {/* The row is the receipt's own button: every operation can be opened. */}
                      <button
                        type="button"
                        className="stars-tx"
                        onClick={() => setOpenReceipt(transaction)}
                        aria-label={`${t("Receipt")}: ${transaction.description}`}
                      >
                        <span className={`${styles.transactionIcon} ${meta.tone}`}>
                          <Icon size={19} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <strong>{transaction.description}</strong>
                          <small>
                            {t(meta.label)} · {formatDate(transaction.created_at, locale)}
                            {transaction.counterparty ? ` · @${transaction.counterparty.username}` : ""}
                          </small>
                        </span>
                        <span className="stars-tx-amount" data-positive={transaction.amount >= 0}>
                          {transaction.amount > 0 ? "+" : ""}
                          {formatNumber(transaction.amount)} ★
                          <small>
                            {t("Balance")} {formatNumber(transaction.balance_after)}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <StarReceiptSheet
        transaction={openReceipt}
        onClose={() => setOpenReceipt(null)}
      />

      <TopUpSheet
        open={topUpOpen}
        onOpenChange={setTopUpOpen}
        onCredited={() => setNotice("Stars credited — payment completed in Telegram")}
      />

      <SendStarsSheet
        open={sendOpen}
        onOpenChange={(open) => {
          setSendOpen(open);
          if (!open) {
            sendStars.reset();
            setPrefill("");
          }
        }}
        initialRecipient={prefill}
        balance={balance}
        pending={sendStars.isPending || wallet.isPending}
        errorMessage={sendStars.isError ? messageFrom(sendStars.error) : null}
        onSubmit={(values) => sendStars.mutate(values)}
      />

      <PayoutSheet
        open={payoutOpen}
        onOpenChange={setPayoutOpen}
        balance={balance ?? 0}
        enabled={payoutsOpen}
      />
    </div>
  );
}

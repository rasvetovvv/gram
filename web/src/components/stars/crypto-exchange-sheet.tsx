"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, Loader2, Star } from "@/components/icons";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { CryptoInvoice } from "@/lib/types";
import { BottomSheet } from "../ui/bottom-sheet";
import { useToast } from "../ui/toast";

/**
 * «Обмен на звёзды»: pay a star pack in USDT on the network you hold it on.
 *
 * The server owns everything that matters — which coins can move this amount, the address, the
 * memo, and crediting only after the provider confirms. This sheet walks the three steps: a pack,
 * a coin, then the exact sum and address to send to, polled until it settles.
 */
export function CryptoExchangeSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [pack, setPack] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<CryptoInvoice | null>(null);

  const status = useQuery({ queryKey: ["crypto-status"], queryFn: api.cryptoStatus, enabled: open });
  const packages = useQuery({ queryKey: ["star-packages"], queryFn: api.starPackages, enabled: open });
  const coins = useQuery({
    queryKey: ["crypto-coins", pack],
    queryFn: () => api.cryptoCoins(pack!),
    enabled: open && Boolean(pack) && Boolean(status.data?.enabled)
  });
  const create = useMutation({
    mutationFn: (currency: string) => api.createCryptoInvoice(pack!, currency),
    onSuccess: setInvoice,
    onError: (error: Error) => notify(t("Couldn't open the payment"), { variant: "error", detail: error.message })
  });

  // While an invoice waits, ask the server every few seconds; it checks the provider itself.
  const live = useQuery({
    queryKey: ["crypto-invoice", invoice?.id],
    queryFn: () => api.cryptoInvoice(invoice!.id),
    enabled: Boolean(invoice) && open,
    refetchInterval: (query) => (query.state.data?.status ?? invoice?.status) === "pending" ? 6000 : false
  });
  const current = live.data ?? invoice;

  useEffect(() => {
    if (current?.status !== "paid") return;
    void queryClient.invalidateQueries({ queryKey: ["stars"] });
    void queryClient.invalidateQueries({ queryKey: ["me"] });
  }, [current?.status, queryClient]);

  function reset(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setPack(null);
      setInvoice(null);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify(t("Copied"), { variant: "success" });
    } catch {
      notify(t("Couldn't copy"), { variant: "error" });
    }
  }

  const step = current ? "pay" : pack ? "coin" : "pack";

  return (
    <BottomSheet open={open} onOpenChange={reset} title={t("Exchange for stars")} description={t("TON or USDT → stars at pack prices")}>
      <div className="flex items-center gap-2">
        {step !== "pack" && !current ? (
          <button type="button" className="notif-icon-button" aria-label={t("Back")} onClick={() => setPack(null)}>
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <h2 className="m-0 text-[19px] font-bold">{t("Exchange for stars")}</h2>
      </div>

      {status.isPending ? (
        <div className="mt-4 space-y-2">
          <div className="skeleton h-14 rounded-[14px]" />
          <div className="skeleton h-14 rounded-[14px]" />
        </div>
      ) : !status.data?.enabled ? (
        <div className="explore-empty">
          <Star size={28} />
          <strong>{t("Crypto exchange is switched off")}</strong>
          <span>{t("It opens once crypto payments are connected on the server. Stars can still be topped up through Telegram.")}</span>
        </div>
      ) : step === "pack" ? (
        <>
          <p className="mb-3 mt-1 text-[14px] text-[#8e8e93]">{t("Choose how many stars you want.")}</p>
          <div className="wallet-group">
            {(packages.data ?? []).map((item) => (
              <button key={item.slug} type="button" className="wallet-row w-full text-left" onClick={() => setPack(item.slug)}>
                <span className="wallet-row-icon" data-tone="star"><Star size={18} fill="currentColor" /></span>
                <span className="min-w-0 flex-1">
                  <strong>{item.stars.toLocaleString("ru-RU")} ★</strong>
                  {item.bonus_percent ? <small>+{item.bonus_percent}% {t("bonus")}</small> : null}
                </span>
                <span className="wallet-row-value">
                  {item.price_fiat.toLocaleString("ru-RU")} {item.fiat_currency.toUpperCase()}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : step === "coin" ? (
        <>
          <p className="mb-3 mt-1 text-[14px] text-[#8e8e93]">{t("Which coin and network will you pay from?")}</p>
          <div className="wallet-group">
            {coins.isPending ? (
              <div className="space-y-2 p-3">
                <div className="skeleton h-12 rounded-[12px]" />
                <div className="skeleton h-12 rounded-[12px]" />
              </div>
            ) : (
              (coins.data ?? []).map((coin) => (
                <button
                  key={coin.currency}
                  type="button"
                  className="wallet-row w-full text-left"
                  disabled={!coin.available || create.isPending}
                  onClick={() => create.mutate(coin.currency)}
                >
                  <span className="wallet-row-icon" data-tone="usdt">{coin.asset.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <strong>{coin.asset}</strong>
                    <small>{coin.available ? coin.network : coin.unavailable_reason ?? coin.network}</small>
                  </span>
                  {coin.estimated_amount ? (
                    <span className="wallet-row-value">≈ {coin.estimated_amount} {coin.asset}</span>
                  ) : null}
                  {create.isPending && create.variables === coin.currency ? <Loader2 size={16} className="animate-spin" /> : null}
                </button>
              ))
            )}
          </div>
        </>
      ) : current ? (
        <div className="mt-2">
          {current.status === "paid" ? (
            <div className="explore-empty">
              <span className="stars-empty-icon"><Check size={26} /></span>
              <strong>{current.stars.toLocaleString("ru-RU")} ★ {t("credited")}</strong>
              <span>{t("The payment arrived and the stars are on your balance.")}</span>
            </div>
          ) : current.status === "pending" ? (
            <>
              <p className="mb-3 mt-1 text-[14px] text-[#8e8e93]">
                {t("Send exactly this amount on the")} <strong className="text-[#f5f5f7]">{current.network_label}</strong> {t("network. Stars arrive after the network confirms it.")}
              </p>
              <div className="wallet-group">
                <button type="button" className="wallet-row w-full text-left" onClick={() => copy(String(current.pay_amount))}>
                  <span className="min-w-0 flex-1">
                    <small>{t("Amount")}</small>
                    <strong>{current.pay_amount} {current.asset_label}</strong>
                  </span>
                  <Copy size={16} className="text-[#3e88f7]" />
                </button>
                <button type="button" className="wallet-row w-full text-left" onClick={() => copy(current.pay_address)}>
                  <span className="min-w-0 flex-1">
                    <small>{t("Address")}</small>
                    <strong className="break-all !whitespace-normal">{current.pay_address}</strong>
                  </span>
                  <Copy size={16} className="text-[#3e88f7]" />
                </button>
                {current.payin_extra_id ? (
                  <button type="button" className="wallet-row w-full text-left" onClick={() => copy(current.payin_extra_id!)}>
                    <span className="min-w-0 flex-1">
                      <small>{t("Memo — required, or the payment is lost")}</small>
                      <strong>{current.payin_extra_id}</strong>
                    </span>
                    <Copy size={16} className="text-[#3e88f7]" />
                  </button>
                ) : null}
              </div>
              <p className="mt-3 flex items-center gap-2 text-[13.5px] text-[#8e8e93]">
                <Loader2 size={14} className="animate-spin" /> {t("Waiting for the payment…")}
              </p>
            </>
          ) : (
            <div className="explore-empty">
              <strong>{t("The payment did not go through")}</strong>
              <span>{current.provider_note ?? current.provider_status}</span>
              <button type="button" className="chn-follow mt-2" onClick={() => setInvoice(null)}>{t("Try again")}</button>
            </div>
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
}

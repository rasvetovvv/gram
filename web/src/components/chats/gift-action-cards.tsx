"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Check, Clock, Gift, Sparkles, Star, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftSummary, Message } from "@/lib/types";
import { GiftDetailTrigger, type RichGift } from "../gifts/gift-gallery";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { useToast } from "../ui/toast";

/** Rarity is the one thing a collector reads first, so it gets its own colour. */
const RARITY: Record<string, { label: string; color: string }> = {
  rare: { label: "Rare", color: "#38bdf8" },
  epic: { label: "Epic", color: "#a78bfa" },
  legendary: { label: "Legendary", color: "#fbbf24" },
  mythic: { label: "Mythic", color: "#fb7185" }
};

/**
 * The backdrop a gift sits on in the thread.
 *
 * An upgraded gift brings its own rolled backdrop, so the card glows in that colour the way the
 * collectible does everywhere else; a plain one sits on the same frosted surface as a service
 * notice, because it is an event in the conversation rather than somebody's words.
 */
function giftSurface(gift: GiftSummary) {
  if (gift.upgraded === false) return undefined;
  return {
    background: `radial-gradient(120% 90% at 50% 18%, ${gift.accent || "#2a2e37"} 0%, ${
      gift.backdrop_edge || "#0b0b0e"
    } 82%)`
  };
}

/**
 * A gift in the conversation, drawn the way the reference draws one: not a bubble on one side
 * but an event in the middle of the thread — the artwork, who it is from, the note that came
 * with it and one button to look at it properly.
 */
export function GiftActionCard({ message }: { message: Message }) {
  const { t } = useLocale();
  const gift = message.gift;
  if (!gift) return null;
  const rarity = RARITY[gift.rarity] ?? RARITY.rare;
  const upgraded = gift.upgraded !== false;
  const title = message.is_mine
    ? t("You sent a gift")
    : `${t("Gift from")} ${message.sender.display_name}`;
  return (
    <GiftDetailTrigger
      gift={gift as RichGift}
      className="gift-action block border-0 p-0 text-center"
      label={`${t("View gift")} ${gift.name} #${gift.serial_number}`}
      style={giftSurface(gift)}
    >
      <span className="gift-action-art">
        {/* Hover rather than always: a thread with a dozen gifts was running a dozen players. */}
        <GiftImage {...giftArtProps(gift)} size={128} bare rounded="rounded-none" animate="hover" />
      </span>
      <span className="gift-action-title">{title}</span>
      <span className="gift-action-sub">
        {gift.name} <span className="opacity-70">#{gift.serial_number}</span>
      </span>
      {upgraded && gift.model_name ? (
        <span className="gift-action-traits">
          <span>
            <em>{t("Model")}</em>
            {gift.model_name}
          </span>
          <span>
            <em>{t("Rarity")}</em>
            <b style={{ color: rarity.color }}>{t(rarity.label)}</b>
          </span>
        </span>
      ) : (
        <span className="gift-action-chip">
          <Sparkles size={11} className="text-[var(--stars)]" />
          {message.is_mine ? t("Standard gift") : t("Can be upgraded")}
        </span>
      )}
      {gift.message ? <span className="gift-action-note">{gift.message}</span> : null}
      <span className="gift-action-cta">{t("View")}</span>
    </GiftDetailTrigger>
  );
}

const OFFER_OUTCOME: Record<string, { mine: string; theirs: string; tone: "good" | "bad" | "quiet" }> = {
  accepted: { mine: "Offer accepted — the gift is yours", theirs: "You sold this gift", tone: "good" },
  declined: { mine: "Offer declined", theirs: "You declined this offer", tone: "bad" },
  rejected: { mine: "Sold to another buyer", theirs: "Sold to another buyer", tone: "quiet" },
  cancelled: { mine: "You withdrew the offer", theirs: "The offer was withdrawn", tone: "quiet" },
  expired: { mine: "The offer expired — stars returned", theirs: "The offer expired", tone: "quiet" }
};

/**
 * An offer to buy one of the reader's gifts, as a card they answer in place.
 *
 * The seller gets Accept and Decline right on it — accepting hands the gift over for the stars,
 * so it is confirmed first — and the buyer can withdraw while it waits. Once answered, both
 * sides see the same outcome: the server redraws the card for everyone in the chat.
 */
export function GiftOfferCard({ message, chatId }: { message: Message; chatId: string }) {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const gift = message.gift;
  const offer = message.gift_offer;

  const settle = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["messages", chatId] }),
      queryClient.invalidateQueries({ queryKey: ["gifts"] }),
      queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
      queryClient.invalidateQueries({ queryKey: ["stars"] }),
      // The balance pill: a withdrawn or declined offer returns held stars.
      queryClient.invalidateQueries({ queryKey: ["me"] })
    ]);
  };
  const accept = useMutation({
    mutationFn: () => api.acceptGiftOffer(offer!.id),
    onSuccess: async () => {
      setConfirming(false);
      await settle();
      notify(t("Gift sold"), { variant: "success" });
    },
    onError: (error: Error) => notify(t("Couldn't accept the offer"), { variant: "error", detail: error.message })
  });
  const decline = useMutation({
    mutationFn: () => api.declineGiftOffer(offer!.id),
    onSuccess: settle,
    onError: (error: Error) => notify(t("Couldn't decline the offer"), { variant: "error", detail: error.message })
  });
  const withdraw = useMutation({
    mutationFn: () => api.cancelGiftOffer(offer!.id),
    onSuccess: settle,
    onError: (error: Error) => notify(t("Couldn't withdraw the offer"), { variant: "error", detail: error.message })
  });

  if (!gift || !offer) return null;
  const pending = offer.status === "pending";
  const outcome = OFFER_OUTCOME[offer.status];
  const busy = accept.isPending || decline.isPending || withdraw.isPending;
  const amount = offer.amount_stars.toLocaleString();

  return (
    <div className="gift-action" data-kind="offer" data-status={offer.status} style={giftSurface(gift)}>
      <GiftDetailTrigger
        gift={gift as RichGift}
        className="gift-action-art border-0 bg-transparent p-0"
        label={`${t("View gift")} ${gift.name} #${gift.serial_number}`}
      >
        <GiftImage {...giftArtProps(gift)} size={104} bare rounded="rounded-none" animate="hover" />
      </GiftDetailTrigger>
      <span className="gift-action-eyebrow">
        {message.is_mine ? t("Your offer") : `${message.sender.display_name} ${t("offers")}`}
      </span>
      <span className="gift-offer-amount">
        <Star size={22} weight="fill" className="text-[var(--stars)]" />
        <span className="tabular">{amount}</span>
      </span>
      <span className="gift-action-sub">
        {t("for")} {gift.name} <span className="opacity-70">#{gift.serial_number}</span>
      </span>

      {pending ? (
        message.is_mine ? (
          <span className="mt-3 grid w-full gap-2">
            <span className="gift-action-chip mx-auto">
              <Clock size={12} />
              {t("Waiting for an answer")}
            </span>
            <button type="button" className="gift-offer-link" onClick={() => withdraw.mutate()} disabled={busy}>
              {withdraw.isPending ? t("Withdrawing…") : t("Withdraw offer")}
            </button>
          </span>
        ) : (
          <span className="mt-3 grid w-full grid-cols-2 gap-2">
            <button type="button" className="gift-offer-btn" data-tone="decline" onClick={() => decline.mutate()} disabled={busy}>
              <X size={15} />
              {t("Decline")}
            </button>
            <button type="button" className="gift-offer-btn" data-tone="accept" onClick={() => setConfirming(true)} disabled={busy}>
              <Check size={15} />
              {t("Accept")}
            </button>
          </span>
        )
      ) : outcome ? (
        <span className="gift-action-chip mt-3" data-tone={outcome.tone}>
          {outcome.tone === "good" ? <Check size={12} /> : <Gift size={12} />}
          {t(message.is_mine ? outcome.mine : outcome.theirs)}
        </span>
      ) : null}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("Sell this gift?")}
        description={`${gift.name} #${gift.serial_number} ${t("goes to")} ${message.sender.display_name} ${t("for")} ${amount} ★. ${t("This cannot be undone.")}`}
        confirmLabel={t("Sell")}
        tone="primary"
        pending={accept.isPending}
        error={accept.error?.message}
        onConfirm={() => accept.mutate()}
      />
    </div>
  );
}

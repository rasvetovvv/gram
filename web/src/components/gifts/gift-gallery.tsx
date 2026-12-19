"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Ban,
  HandCoins,
  Check,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gift,
  History,
  Link as LinkIcon,
  MoreHorizontal,
  Pin,
  PinOff,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from "@/components/icons";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { GiftAuctionFold } from "./gift-auction-fold";
import { GiftChannelFold } from "./gift-channel-fold";
import { OfferLengthPicker, type OfferHours } from "./gift-offer-length";
import { nickStyle } from "@/lib/profile-color";
import type { Gift as GiftType } from "@/lib/types";
import { plural, relativeTime } from "@/lib/utils";
import { UserAvatar } from "../user-avatar";
import { useToast } from "../ui/toast";
import { GiftImage, giftArtProps } from "./gift-image";
import { GiftBackdrop } from "./gift-art";
import { GiftArtCredit } from "./gift-art-credit";
import { GiftMarketPanel } from "./gift-market-panel";
import { GiftPurchaseSheet } from "./gift-purchase-sheet";
import { GiftCraftSheet, GiftUpgradeCeremony } from "./gift-forge";
import { GiftUpgrade } from "./gift-upgrade";
import { OffersPanel } from "./offers-panel";

export type RichGift = GiftType & {
  model?: string;
  symbol?: string;
  background?: string;
  model_rarity_percent?: number;
  symbol_rarity_percent?: number;
  background_rarity_percent?: number;
  value_stars?: number;
  provenance_hash?: string;
};

function traitNumber(gift: RichGift, key: string, fallback?: number) {
  const value = gift.traits?.[key];
  return typeof value === "number" ? value : fallback;
}

const transferSchema = z.object({
  to_username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{3,31}$/, "Enter a valid @username"),
});
const offerSchema = z.object({
  stars_amount: z.coerce
    .number()
    .int()
    .min(1, "At least 1 star")
    .max(10_000_000),
});
const labels: Record<GiftType["rarity"], string> = {
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
  mythic: "Mythic",
};

export function GiftGallery({ recipient, inSheet = false }: { recipient?: string; inSheet?: boolean } = {}) {
  const [scope, setScope] = useState<"all" | "mine">(recipient ? "mine" : "all");
  const [buyOpen, setBuyOpen] = useState(false);
  const [craftOpen, setCraftOpen] = useState(false);
  const { data: gifts = [], isLoading } = useQuery({
    queryKey: ["gifts"],
    queryFn: () => api.gifts(),
  });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const recipientQuery = useQuery({
    queryKey: ["profile", recipient],
    queryFn: () => api.profile(recipient!),
    enabled: Boolean(recipient),
  });
  const visible = (gifts as RichGift[]).filter(
    (gift) =>
      scope === "all" ||
      gift.is_owned_by_me ||
      gift.owner_username === me?.username,
  );

  return (
    <>
      {inSheet ? null : (
        <>
          <div className="mobile-topbar">
            <span className="wordmark">GIFTS</span>
            <Gift size={20} className="text-[var(--stars)]" />
          </div>
          <section className="relative overflow-hidden px-4 pb-7 pt-8 sm:px-6 sm:pt-11">
            <div className="relative flex items-end justify-between gap-5">
              <div>
                <h1 className="channel-title max-w-[560px]">Collectible gifts</h1>
                <p className="mt-4 max-w-[65ch] text-sm leading-6 text-[var(--muted)]">
                  Gifts can be bought, transferred and displayed on your profile. The issue,
                  owner and history of every operation are kept in your account.
                </p>
              </div>
              <Link
                href="/stars"
                className="hidden min-h-11 items-center gap-2 rounded-full bg-[var(--surface-raised)] px-4 text-sm font-bold text-[var(--stars)] sm:flex"
              >
                <Star size={18} fill="currentColor" />
                {me?.stars_balance ?? 0}
              </Link>
            </div>
          </section>
        </>
      )}

      <div className="px-3 pb-3 sm:px-5">
        <div className="segmented-control">
          <button data-active={scope === "all"} onClick={() => setScope("all")}>
            All gifts
          </button>
          <button
            data-active={scope === "mine"}
            onClick={() => setScope("mine")}
          >
            My collection
          </button>
        </div>
        {/*
          The collection is also where a collector starts: without this the catalogue was only
          reachable from somebody else's profile, so buying a limited design for yourself meant
          opening a stranger's page first.
        */}
        <button
          type="button"
          className="signal-button mt-3 w-full"
          onClick={() => setBuyOpen(true)}
        >
          <ShoppingBag size={18} />
          {recipient ? `Buy a gift for @${recipient}` : "Buy a gift for yourself or someone else"}
        </button>
        {recipient ? null : (
          <button type="button" className="forge-entry mt-2 w-full" onClick={() => setCraftOpen(true)}>
            <Flame size={18} weight="fill" />
            Craft a gift on the anvil: up to 4 gifts, the more the likelier
          </button>
        )}
      </div>
      <GiftPurchaseSheet recipient={recipient} open={buyOpen} onOpenChange={setBuyOpen} />
      <GiftCraftSheet open={craftOpen} onOpenChange={setCraftOpen} />
      {recipient ? (
        <section className="mx-3 mb-3 sm:mx-5">
          <div className="flex items-center gap-3 rounded-[20px] bg-[#121216] p-3 shadow-[inset_0_0_0_1px_#2a2a33]">
            <span className="relative size-11 flex-none overflow-hidden rounded-full bg-[#17171d]">
              {recipientQuery.data?.avatar_url ? (
                <Image src={recipientQuery.data.avatar_url} alt="" fill sizes="44px" className="object-cover" />
              ) : (
                <span className="grid h-full place-items-center text-sm font-black text-[var(--primary-strong)]">
                  {(recipientQuery.data?.display_name ?? recipient).slice(0, 1).toUpperCase()}
                </span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="mb-0 text-[0.68rem] font-extrabold uppercase tracking-[.1em] text-[var(--faint)]">Sending a gift</p>
              <strong className="block truncate text-sm">
                {recipientQuery.isLoading ? "Loading recipient…" : recipientQuery.isError ? `@${recipient}` : `${recipientQuery.data?.display_name} · @${recipientQuery.data?.username}`}
              </strong>
              <span className="text-xs text-[var(--muted)]">Choose an item from your collection — the recipient is already filled in.</span>
            </div>
            <Link href={`/u/${recipient}`} className="quiet-button !min-h-10 !px-3 text-xs">Profile</Link>
          </div>
        </section>
      ) : null}

      {inSheet ? null : (
        <div className="flex items-center justify-between border-y border-[var(--line)] px-4 py-3.5 text-xs sm:px-6">
          <span className="flex items-center gap-2 text-[var(--muted)]">
            <ShieldCheck size={16} className="text-[var(--online)]" />
            Verified operations
          </span>
          <span className="font-bold text-[var(--stars)]">
            {visible.length} {plural(visible.length, "item", "items", "items")}
          </span>
        </div>
      )}

      <div className="pt-4">
        <OffersPanel />
        <GiftMarketPanel balance={me?.stars_balance ?? 0} />
      </div>

      {isLoading ? (
        <div className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4 sm:gap-3 sm:p-5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton aspect-square rounded-[16px]" />
          ))}
        </div>
      ) : visible.length ? (
        /* Keyed by the shelf being shown, so "All gifts" ⇄ "My collection" fades rather than
           redrawing a grid of artwork in place. */
        <div key={scope} className="panel-enter grid grid-cols-3 gap-2 p-3 sm:grid-cols-4 sm:gap-3 sm:p-5">
          {visible.map((gift, index) => (
            <GiftCard
              key={gift.id}
              gift={gift}
              index={index}
              me={me?.username}
              recipient={recipient}
            />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <Gift className="mx-auto mb-3 text-[var(--stars)]" />
          <p className="font-bold text-white">Your collection is empty for now</p>
          <button className="quiet-button mt-3" onClick={() => setScope("all")}>
            Browse the catalogue
          </button>
        </div>
      )}

      <GiftArtCredit className="mx-4 mb-4 sm:mx-6" />

      <section className="surface mx-3 mb-8 p-4 sm:mx-5 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-11 flex-none place-items-center rounded-[15px] bg-[#17171d] text-[var(--link)]">
            <History size={20} />
          </span>
          <div>
            <h2 className="m-0 text-base font-bold">
              An item&apos;s history is never erased
            </h2>
            <p className="mb-0 mt-1 max-w-[65ch] text-sm leading-6 text-[var(--muted)]">
              Issue, purchase, offers and transfers are recorded as
              separate events and available to the owner.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

/**
 * Collectible tile, following the reference's own anatomy: a 117x129 accent panel with a
 * centre glow, a folded corner carrying the serial, and the name printed underneath rather
 * than over the artwork.
 */
export function GiftCard({
  gift,
  index,
  me,
  recipient,
}: {
  gift: RichGift;
  index: number;
  me?: string;
  recipient?: string;
}) {
  const [open, setOpen] = useState(false);
  const accent = gift.accent ?? "#2a2e37";
  const mine = gift.is_owned_by_me || gift.owner_username === me;
  return (
    <>
      <motion.button
        onClick={() => setOpen(true)}
        aria-label={`Open gift ${gift.name} #${gift.serial_number}`}
        className="group min-w-0 border-0 bg-transparent p-0 text-left"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min(index * 0.04, 0.18), duration: 0.28 }}
      >
        <span className="relative block aspect-[117/129] overflow-hidden rounded-[10px]">
          {/*
            Full-bleed and not `bare`: the item draws its own rolled backdrop, exactly as the
            storefront tile does, so one gift looks the same in the shop and in a collection.
          */}
          <span className="absolute inset-0">
            <GiftImage
              {...giftArtProps(gift)}
              size={132}
              rounded="rounded-none"
              fill
              className="transition-transform duration-500 group-hover:scale-[1.06]"
            />
          </span>
          <SerialCorner serial={gift.serial_number} accent={accent} />
          {gift.is_listed ? (
            <span className="absolute bottom-1.5 right-1.5 flex items-center gap-0.5 rounded-full bg-[var(--stars)] px-1.5 py-0.5 text-[0.55rem] font-extrabold text-black">
              <Star size={8} fill="currentColor" />
              {gift.sale_price_stars}
            </span>
          ) : null}
          {gift.upgraded === false ? (
            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[0.55rem] font-bold text-white">
              {mine && gift.can_upgrade !== false ? "Upgrade" : "Standard"}
            </span>
          ) : mine ? (
            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[0.55rem] font-bold text-white">
              Yours
            </span>
          ) : null}
        </span>
        <strong className="mt-1.5 block truncate text-[13px] font-semibold leading-tight">
          {gift.name}
        </strong>
        <span className="block truncate text-[11px] leading-tight text-[var(--dim)]">
          {labels[gift.rarity]}
        </span>
      </motion.button>
      {open ? (
        <GiftDialog
          gift={gift}
          me={me}
          recipient={recipient}
          close={() => setOpen(false)}
          open={open}
        />
      ) : null}
    </>
  );
}

/** Folded top-right corner with the serial, as the reference draws it. */
function SerialCorner({ serial, accent }: { serial: number; accent: string }) {
  const id = `corner-${serial}-${accent.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <span className="pointer-events-none absolute right-0 top-0 size-12">
      <svg viewBox="0 0 56 56" className="size-full" aria-hidden>
        <defs>
          <linearGradient id={id} x1="28" y1="1" x2="28" y2="55" gradientUnits="userSpaceOnUse">
            <stop stopColor={shade(accent, 0.15)} />
            <stop offset="1" stopColor={shade(accent, 0.6)} />
          </linearGradient>
        </defs>
        <path
          d="M52.4851 26.4853L29.5145 3.51472C27.2641 1.26428 24.2119 0 21.0293 0H2.82824C1.04643 0 0.154103 2.15429 1.41403 3.41422L52.5856 54.5858C53.8455 55.8457 55.9998 54.9534 55.9998 53.1716V34.9706C55.9998 31.788 54.7355 28.7357 52.4851 26.4853Z"
          fill={`url(#${id})`}
        />
      </svg>
      <span
        className="absolute left-1/2 top-1/2 whitespace-nowrap text-[10px] font-bold text-white/90"
        style={{ transform: "translate(-50%, -50%) translate(5px, -5px) rotate(45deg)" }}
      >
        #{serial.toLocaleString("ru-RU")}
      </span>
    </span>
  );
}

/** Darken a hex accent for the tile's vertical falloff and the corner gradient. */
function shade(hex: string, amount: number) {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
  if (full.length !== 6) return hex;
  const channels = [0, 2, 4].map((offset) =>
    Math.max(0, Math.round(parseInt(full.slice(offset, offset + 2), 16) * (1 - amount)))
  );
  return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Opens a collectible from anywhere outside the grid — the profile's identity row, for
 * instance. Fetches the full record on open, because compact embeds carry only a summary
 * and the sheet needs traits, edition and provenance.
 */
export function GiftDetailTrigger({
  gift,
  me,
  className,
  style,
  label,
  children,
}: {
  gift: RichGift;
  me?: string;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const full = useQuery({
    queryKey: ["gift", gift.id],
    queryFn: () => api.gift(gift.id),
    enabled: open,
  });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
        style={style}
        aria-label={label ?? `Open gift ${gift.name} #${gift.serial_number}`}
      >
        {children}
      </button>
      {open ? (
        <GiftDialog
          gift={(full.data as RichGift | undefined) ?? gift}
          me={me}
          close={() => setOpen(false)}
          open={open}
        />
      ) : null}
    </>
  );
}

function GiftDialog({
  gift,
  me,
  recipient,
  close,
  open,
}: {
  gift: RichGift;
  me?: string;
  recipient?: string;
  close: () => void;
  open: boolean;
}) {
  const queryClient = useQueryClient();
  const [confirmTransfer, setConfirmTransfer] = useState(Boolean(recipient));
  const [feedback, setFeedback] = useState("");
  const mine = gift.is_owned_by_me || gift.owner_username === me;
  const regular = gift.category === "regular";
  const transferable = gift.upgraded === true && !regular;
  const transferFee = gift.transfer_fee_stars ?? 25;
  const provenance = useQuery({
    queryKey: ["gift-provenance", gift.id],
    queryFn: () => api.giftProvenance(gift.id),
    enabled: open,
  });
  const offers = useQuery({
    queryKey: ["gift-offers", gift.id],
    queryFn: () => api.giftOffers(gift.id),
    enabled: open && mine && !regular,
  });
  const transferForm = useForm<z.infer<typeof transferSchema>>({
    resolver: zodResolver(transferSchema),
    defaultValues: { to_username: recipient ?? "" },
  });
  const offerForm = useForm<
    z.input<typeof offerSchema>,
    unknown,
    z.output<typeof offerSchema>
  >({
    resolver: zodResolver(offerSchema),
    defaultValues: { stars_amount: Math.max(gift.value_stars ?? 100, 1) },
  });
  const transfer = useMutation({
    mutationFn: ({ to_username }: z.infer<typeof transferSchema>) =>
      api.transferGift(gift.id, to_username),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
        queryClient.invalidateQueries({ queryKey: ["stars"] }),
        queryClient.invalidateQueries({ queryKey: ["messages"] }),
      ]);
      close();
    },
  });
  const [offerHours, setOfferHours] = useState<OfferHours>(24);
  const offer = useMutation({
    mutationFn: ({ stars_amount }: z.output<typeof offerSchema>) =>
      api.makeGiftOffer(gift.id, stars_amount, offerHours),
    onSuccess: async () => {
      await Promise.all(
        [["gift-offers", gift.id], ["gift-offers-outgoing"], ["me"], ["stars-wallet"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      setFeedback(t("Offer sent to the owner"));
      offerForm.reset();
    },
  });
  const resolveOffer = useMutation<unknown, Error, { id: string; action: "accept" | "decline" }>({
    mutationFn: ({ id, action }) =>
      action === "accept" ? api.acceptGiftOffer(id) : api.declineGiftOffer(id),
    onSuccess: async (_result, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gift-offers", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["gift-offers-incoming"] }),
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
      if (variables.action === "accept") close();
      else setFeedback(t("Offer declined"));
    },
  });
  const showcase = useMutation({
    mutationFn: (slot: "featured" | "name") =>
      api.setGiftShowcase(gift.id, slot),
    onSuccess: async (_, slot) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["profile", me] }),
      ]);
      setFeedback(
        slot === "featured"
          ? "Gift set in your header"
          : "Gift set next to your name",
      );
    },
  });
  const target = useWatch({
    control: transferForm.control,
    name: "to_username",
  });
  const [askPrice, setAskPrice] = useState(String(Math.max(gift.value_stars ?? 100, 1)));
  const [ceremonyOpen, setCeremonyOpen] = useState(false);
  const [craftOpen, setCraftOpen] = useState(false);
  const [justUpgraded, setJustUpgraded] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [valueInfo, setValueInfo] = useState(false);
  const { locale, t } = useLocale();
  const ru = locale === "ru";
  const { notify } = useToast();
  const [openedAt] = useState(Date.now);
  const [disposal, setDisposal] = useState<"exchange" | "delete" | null>(null);
  const dispose = useMutation({
    mutationFn: async (action: "exchange" | "delete") =>
      action === "exchange" ? api.exchangeGift(gift.id) : api.discardGift(gift.id),
    onSuccess: async (result) => {
      notify(
        result
          ? ru ? `Начислено ${result.credited_stars} ★` : `${result.credited_stars} ★ credited`
          : ru ? "Подарок удалён" : "Gift deleted",
        { variant: "success" },
      );
      close();
      await Promise.all(
        [["gift", gift.id], ["gifts"], ["me"], ["profile"], ["community-gifts"], ["stars-wallet"], ["stars"], ["messages"]]
          .map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
  });
  const upgrade = useMutation({
    mutationFn: () => api.upgradeGift(gift.id),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["gift-provenance", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
        queryClient.invalidateQueries({ queryKey: ["profile", me] }),
      ]);
      // The rolled model is the news, so it is what the notice says.
      setFeedback(`Rolled model "${updated.model ?? updated.model_name}"`);
    },
    onError: (error: Error) => setFeedback(error.message),
  });
  const listing = useMutation({
    mutationFn: (price: number | null) => api.setGiftListing(gift.id, price),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["gift-market"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-resale"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-design"] }),
      ]);
      setFeedback(
        updated.is_listed
          ? `Listed on the market for ${updated.sale_price_stars} ★`
          : "Removed from sale",
      );
    },
  });
  const unpin = useMutation({
    mutationFn: (slot: "featured" | "name") =>
      api.updateShowcase(slot === "featured" ? { featured_gift_id: null } : { name_gift_id: null }),
    onSuccess: async (_result, slot) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["profile", me] }),
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
      ]);
      setFeedback(slot === "featured" ? "Removed from header" : "Removed from name");
    },
  });
  const offersClosed = useMutation({
    mutationFn: (disabled: boolean) => api.setGiftOffersDisabled(gift.id, disabled),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["gift-offers", gift.id] }),
      ]);
      setFeedback(
        updated.offers_disabled
          ? "No one can offer a price for this gift anymore"
          : "Offers are open again",
      );
    },
    onError: (error: Error) => setFeedback(error.message),
  });
  const visibility = useMutation({
    mutationFn: (hidden: boolean) => api.setGiftVisibility(gift.id, hidden),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["profile", me] }),
      ]);
      setFeedback(
        updated.hidden_in_profile ? "Gift hidden from profile" : "Gift back on your profile",
      );
    },
  });
  const pin = useMutation({
    mutationFn: (pinned: boolean) => api.pinGift(gift.id, pinned),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["profile", me] }),
      ]);
      setFeedback(
        updated.is_pinned ? "Pinned to the top of the collection" : "Unpinned",
      );
    },
  });
  const buyNow = useMutation({
    mutationFn: () => api.buyGift(gift.id, gift.sale_price_stars ?? undefined),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] }),
        queryClient.invalidateQueries({ queryKey: ["gift-market"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-resale"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-design"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
      close();
    },
  });

  /** Where a collectible lives, so it can be sent to somebody who does not own it. */
  const permalink =
    typeof window === "undefined" ? `/gift/${gift.id}` : `${window.location.origin}/gift/${gift.id}`;
  async function copyLink() {
    await navigator.clipboard.writeText(permalink);
    setFeedback(t("Gift link copied"));
  }
  /** The header's buttons lead to the sections that need a recipient or a price. */
  function jumpTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const accent = gift.accent ?? "#8b5cf6";
  const total = gift.edition_size ?? gift.supply;
  const owner = gift.owner;
  const plain = gift.upgraded === false;
  const subtitle = regular ? (ru ? "Обычный подарок" : "Regular gift")
    : plain ? t(labels[gift.rarity]) : (gift.model ?? gift.model_name ?? "");
  const exchangeUntil = gift.exchange_until ? new Date(gift.exchange_until) : null;
  const exchangeAmount = gift.exchange_stars;
  const exchangeAvailable = Boolean(exchangeAmount && exchangeUntil && exchangeUntil.getTime() > openedAt);
  const exchangeLabel = ru ? `Обменять на ${exchangeAmount} ★` : `Exchange for ${exchangeAmount} ★`;
  const deleteLabel = ru ? "Удалить подарок" : "Delete gift";
  const history = provenance.data ?? [];

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? null : close())}>
      <Dialog.Portal>
        <Dialog.Overlay className="gift-popup-overlay" />
        <Dialog.Content className="gift-popup" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">
            {gift.name} #{gift.serial_number}
          </Dialog.Title>
          <Dialog.Close type="button" className="gift-popup-close" aria-label={ru ? "Закрыть подарок" : "Close gift"}>
            <X size={21} weight="bold" />
          </Dialog.Close>
          <div className="gift-popup-scroll">
            {/* The gift's own backdrop is the header: its ramp and tiled symbol edge to edge. */}
            <GiftBackdrop
              design={gift.design_slug ?? gift.slug.replace(/-\d+$/, "")}
              pattern={plain ? null : (gift.symbol ?? gift.pattern ?? null)}
              accent={gift.accent}
              backdropEdge={gift.backdrop_edge}
              patternColor={gift.pattern_color}
              className="gift-popup-hero"
            >
              <span className="gift-hero-float relative">
                <GiftUpgrade
                  gift={gift}
                  size={156}
                  canUpgrade={mine && gift.can_upgrade !== false}
                  pending={upgrade.isPending}
                  justUpgraded={upgrade.isSuccess || justUpgraded}
                  bare
                  onUpgrade={() => setCeremonyOpen(true)}
                />
              </span>
              <h2 className="gift-popup-title">
                {gift.name} #{gift.serial_number.toLocaleString("en-US")}
              </h2>
              {subtitle ? <p className="gift-popup-subtitle">{subtitle}</p> : null}
              {gift.message ? (
                <p className="gift-popup-note">
                  «{gift.message}»
                  <span>
                    {gift.sender_hidden
                      ? t("The sender hid their name")
                      : gift.sender
                        ? `${t("from")} ${gift.sender.display_name}`
                        : null}
                  </span>
                </p>
              ) : null}
              {mine && !regular ? (
                <div className="relative mt-4 grid w-full max-w-[420px] grid-cols-2 gap-2 min-[420px]:grid-cols-4">
                  {transferable && <HeroAction icon={<Send size={16} />} label={t("transfer")} onClick={() => jumpTo("gift-transfer")} />}
                  <HeroAction
                    icon={<Crown size={16} />}
                    label={gift.showcased_as === "name" ? t("remove") : t("wear")}
                    onClick={() => (gift.showcased_as === "name" ? unpin.mutate("name") : showcase.mutate("name"))}
                    pending={showcase.isPending || unpin.isPending}
                  />
                  <HeroAction icon={<Tag size={16} />} label={t("sell")} onClick={() => jumpTo("gift-sale")} />
                  <HeroAction icon={<Flame size={16} weight="fill" />} label={t("craft")} onClick={() => setCraftOpen(true)} />
                </div>
              ) : null}
              <GiftUpgradeCeremony
                gift={gift}
                open={ceremonyOpen}
                onOpenChange={setCeremonyOpen}
                onUpgraded={(updated) => {
                  setJustUpgraded(true);
                  setFeedback(`${t("Rolled model")} «${updated.model ?? updated.model_name}»`);
                }}
              />
              <GiftCraftSheet open={craftOpen} onOpenChange={setCraftOpen} preselect={gift.id} />
              <DropdownMenu.Root modal={false}>
                <DropdownMenu.Trigger asChild>
                  <button type="button" className="gift-popup-more" aria-label={t("More")}>
                    <MoreHorizontal size={20} weight="bold" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="end" sideOffset={8} collisionPadding={10} className="gift-popup-menu">
                    <DropdownMenu.Item className="gift-popup-menu-item" onSelect={() => void copyLink()}>
                      <LinkIcon size={17} />
                      {t("Copy link")}
                    </DropdownMenu.Item>
                    {mine ? (
                      <>
                        <DropdownMenu.Item
                          className="gift-popup-menu-item"
                          disabled={gift.hidden_in_profile}
                          onSelect={() => (gift.showcased_as === "featured" ? unpin.mutate("featured") : showcase.mutate("featured"))}
                        >
                          <Sparkles size={17} />
                          {gift.showcased_as === "featured" ? t("Remove from header") : t("Put in header")}
                        </DropdownMenu.Item>
                        <DropdownMenu.Item className="gift-popup-menu-item" onSelect={() => pin.mutate(!gift.is_pinned)}>
                          {gift.is_pinned ? <PinOff size={17} /> : <Pin size={17} />}
                          {gift.is_pinned ? t("Unpin from collection") : t("Pin to collection")}
                        </DropdownMenu.Item>
                        <DropdownMenu.Item className="gift-popup-menu-item" onSelect={() => visibility.mutate(!gift.hidden_in_profile)}>
                          {gift.hidden_in_profile ? <Eye size={17} /> : <EyeOff size={17} />}
                          {gift.hidden_in_profile ? t("Show on profile") : t("Hide from profile")}
                        </DropdownMenu.Item>
                        {!regular && (
                          <DropdownMenu.Item className="gift-popup-menu-item" onSelect={() => offersClosed.mutate(!gift.offers_disabled)}>
                            {gift.offers_disabled ? <HandCoins size={17} /> : <Ban size={17} />}
                            {gift.offers_disabled ? t("Allow price offers") : t("Don't offer me a price")}
                          </DropdownMenu.Item>
                        )}
                      </>
                    ) : null}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </GiftBackdrop>

            <div className="gift-popup-body">
              <div className="gift-table">
                <GiftRow label={t("Type")}>{plain ? t("Regular") : t("Collectible")}</GiftRow>
                <GiftRow label={t("Owner")}>
                  {owner ? (
                    <Link href={`/u/${owner.username}`} className="gift-table-person" onClick={close}>
                      <UserAvatar src={owner.avatar_url} name={owner.display_name} size={26} ringColor="transparent" />
                      <span className="truncate" style={nickStyle(owner)}>{owner.display_name}</span>
                    </Link>
                  ) : gift.owner_username ? (
                    <Link href={`/u/${gift.owner_username}`} className="gift-table-person" onClick={close}>
                      @{gift.owner_username}
                    </Link>
                  ) : (
                    <span className="text-[var(--muted)]">…</span>
                  )}
                </GiftRow>
                {gift.sender || gift.sender_hidden || gift.sent_by_me ? (
                  <GiftRow label={t("Gifted by")}>
                    {gift.sent_by_me ? (
                      <span>
                        {t("You")}
                        {gift.sender_hidden ? <span className="ml-1.5 text-[12px] text-[var(--muted)]">({t("name hidden from the owner")})</span> : null}
                      </span>
                    ) : gift.sender ? (
                      <Link href={`/u/${gift.sender.username}`} className="gift-table-person" onClick={close}>
                        <UserAvatar src={gift.sender.avatar_url} name={gift.sender.display_name} size={26} ringColor="transparent" />
                        <span className="truncate" style={nickStyle(gift.sender)}>{gift.sender.display_name}</span>
                      </Link>
                    ) : (
                      <span className="text-[var(--muted)]">{t("Name hidden")}</span>
                    )}
                  </GiftRow>
                ) : null}
                {plain ? null : (
                  <>
                    <GiftRow label={t("Model")}>
                      {gift.model ?? gift.model_name ?? t("Original")}
                      <RarityChip value={traitNumber(gift, "model_rarity_percent", gift.model_rarity_percent)} tone={accent} />
                    </GiftRow>
                    <GiftRow label={t("Symbol")}>
                      {gift.symbol ?? gift.pattern ?? "GRAM"}
                      <RarityChip value={traitNumber(gift, "symbol_rarity_percent", gift.symbol_rarity_percent)} tone={accent} />
                    </GiftRow>
                    <GiftRow label={t("Backdrop")}>
                      {gift.backdrop ?? gift.background ?? "Midnight"}
                      <RarityChip value={traitNumber(gift, "backdrop_rarity_percent", gift.background_rarity_percent)} tone={accent} />
                    </GiftRow>
                  </>
                )}
                <GiftRow label={t("Availability")}>
                  {regular ? (ru ? "Без ограничений" : "Unlimited") : total
                    ? `${gift.serial_number.toLocaleString("ru-RU")}/${total.toLocaleString("ru-RU")} ${t("issued")}`
                    : `#${gift.serial_number}`}
                </GiftRow>
                <GiftRow label={t("Value")}>
                  <Star size={16} weight="fill" className="text-[var(--stars)]" />
                  {(gift.value_stars ?? 0).toLocaleString("ru-RU")}
                  <button type="button" className="gift-table-chip-button" onClick={() => setValueInfo((shown) => !shown)}>
                    {t("details")}
                  </button>
                </GiftRow>
              </div>
              {valueInfo ? (
                <p className="gift-popup-hint">
                  {t("Value is the asking price while the gift is on the market, and the catalogue price otherwise.")}
                </p>
              ) : null}
              {gift.description ? <p className="gift-popup-hint">{gift.description}</p> : null}

              {!mine && gift.is_listed ? (
                <button type="button" className="gift-buy" onClick={() => buyNow.mutate()} disabled={buyNow.isPending}>
                  <Star size={17} weight="fill" />
                  {buyNow.isPending ? t("Buying…") : `${t("Buy for")} ${gift.sale_price_stars} ★`}
                </button>
              ) : null}
              {buyNow.error ? <p className="gift-popup-error">{buyNow.error.message}</p> : null}
              {!regular && <GiftAuctionFold gift={gift} mine={mine} />}
              <GiftChannelFold gift={gift} mine={mine} />

              {mine && gift.can_discard && (
                <section className="gift-fold">
                  <h3 className="gift-fold-title">{ru ? "Управление подарком" : "Manage gift"}</h3>
                  {exchangeUntil && (
                    <p className="gift-popup-hint">
                      {exchangeAvailable
                        ? (ru ? "Доступно до " : "Available until ") + exchangeUntil.toLocaleString(locale, {
                          dateStyle: "medium", timeStyle: "short",
                        })
                        : ru ? "Срок обмена истёк." : "The exchange period has ended."}
                    </p>
                  )}
                  {disposal ? (
                    <div className="mt-3">
                      <p className="gift-popup-hint">
                        {disposal === "exchange"
                          ? (ru ? "Подарок исчезнет из коллекции, звёзды поступят на баланс." : "The gift will leave your collection and Stars will be credited.")
                          : (ru ? "Подарок исчезнет из коллекции без возврата звёзд." : "The gift will leave your collection with no Stars credited.")}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className="quiet-button" disabled={dispose.isPending} onClick={() => {
                          dispose.reset();
                          setDisposal(null);
                        }}>{t("Back")}</button>
                        <button type="button" className="signal-button" disabled={dispose.isPending} onClick={() => dispose.mutate(disposal)}>
                          {disposal === "exchange" ? exchangeLabel : deleteLabel}
                        </button>
                      </div>
                      {dispose.error && <p className="gift-popup-error" role="alert">{t(dispose.error.message)}</p>}
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {exchangeAvailable && (
                        <button type="button" className="gold-button" onClick={() => setDisposal("exchange")}>
                          <Star size={16} weight="fill" /> {exchangeLabel}
                        </button>
                      )}
                      <button type="button" className="quiet-button" onClick={() => setDisposal("delete")}>
                        <Trash2 size={16} /> {deleteLabel}
                      </button>
                    </div>
                  )}
                </section>
              )}

              {mine && !regular ? (
                <>
                  <section id="gift-sale" className="gift-fold">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="gift-fold-title">
                        <Tag size={17} className="text-[var(--stars)]" />
                        {t("Sell on the market")}
                      </h3>
                      {gift.is_listed ? <span className="gift-price-pill">★ {gift.sale_price_stars}</span> : null}
                    </div>
                    {gift.is_listed ? (
                      <button className="gift-outline-button mt-3" onClick={() => listing.mutate(null)} disabled={listing.isPending}>
                        {listing.isPending ? t("Removing…") : t("Remove from sale")}
                      </button>
                    ) : (
                      <div className="mt-3 flex gap-2">
                        <label className="field flex min-w-0 flex-1 items-center gap-2 px-3">
                          <Star size={17} className="text-[var(--stars)]" weight="fill" />
                          <input
                            type="number"
                            min={1}
                            value={askPrice}
                            onChange={(event) => setAskPrice(event.target.value)}
                            aria-label={t("Price in stars")}
                            className="min-w-0 flex-1 bg-transparent outline-none"
                          />
                        </label>
                        <button className="gold-button" onClick={() => listing.mutate(Math.max(1, Number(askPrice) || 0))} disabled={listing.isPending || !Number(askPrice)}>
                          {listing.isPending ? "…" : t("List")}
                        </button>
                      </div>
                    )}
                    {listing.error ? <p className="gift-popup-error">{listing.error.message}</p> : null}
                  </section>

                  {offers.data?.some((item) => item.status === "pending") ? (
                    <section className="gift-fold">
                      <h3 className="gift-fold-title">{t("Offers")}</h3>
                      <ul className="m-0 mt-2.5 grid list-none gap-2 p-0">
                        {offers.data
                          .filter((item) => item.status === "pending")
                          .map((item) => (
                            <li key={item.id} className="flex items-center gap-2.5 rounded-[16px] bg-[#0f0f13] p-2.5">
                              <UserAvatar src={item.buyer.avatar_url} name={item.buyer.display_name} size={36} ringColor="transparent" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold">{item.buyer.display_name}</span>
                                <span className="text-xs text-[var(--muted)]">@{item.buyer.username} · {relativeTime(item.created_at)}</span>
                              </span>
                              <strong className="flex-none text-sm text-[var(--stars)]">{item.amount_stars} ★</strong>
                              <button
                                type="button"
                                className="grid size-9 flex-none place-items-center rounded-full border-0 bg-[var(--online)] text-black disabled:opacity-50"
                                aria-label={`${t("Accept")} ${item.amount_stars} ★`}
                                disabled={resolveOffer.isPending}
                                onClick={() => resolveOffer.mutate({ id: item.id, action: "accept" })}
                              >
                                <Check size={17} />
                              </button>
                              <button
                                type="button"
                                className="grid size-9 flex-none place-items-center rounded-full border-0 bg-[#2b2024] text-[var(--danger)] disabled:opacity-50"
                                aria-label={t("Decline")}
                                disabled={resolveOffer.isPending}
                                onClick={() => resolveOffer.mutate({ id: item.id, action: "decline" })}
                              >
                                <X size={17} />
                              </button>
                            </li>
                          ))}
                      </ul>
                      {resolveOffer.error ? <p className="gift-popup-error">{resolveOffer.error.message}</p> : null}
                    </section>
                  ) : null}

                  {transferable && <section id="gift-transfer" className="gift-fold">
                    <h3 className="gift-fold-title">
                      <Send size={16} />
                      {t("Transfer gift")}
                    </h3>
                    {confirmTransfer ? (
                      <div className="mt-3 rounded-[18px] bg-[#2b2024] p-4">
                        <p className="m-0 text-sm leading-5">
                          {t("Transfer")} <strong>{gift.name} #{gift.serial_number}</strong> → <strong>@{target}</strong>? {t("A completed transfer can't be undone.")}
                        </p>
                        <div className="mt-3 flex gap-2">
                          <button className="quiet-button flex-1" onClick={() => setConfirmTransfer(false)}>
                            {t("Back")}
                          </button>
                          <button className="signal-button flex-1" onClick={transferForm.handleSubmit((values) => transfer.mutate(values))} disabled={transfer.isPending}>
                            {transfer.isPending ? t("Transferring…") : ru ? `Передать за ${transferFee} ★` : `Transfer for ${transferFee} ★`}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <form className="mt-3" onSubmit={transferForm.handleSubmit(() => setConfirmTransfer(true))}>
                        <div className="flex gap-2">
                          <label className="field flex min-w-0 flex-1 items-center px-3">
                            <span className="text-[var(--link)]">@</span>
                            <input className="min-w-0 flex-1 bg-transparent outline-none" placeholder="username" {...transferForm.register("to_username")} />
                          </label>
                          <button className="signal-button !size-12 !p-0" aria-label={t("Continue transfer")}>
                            <Send size={18} />
                          </button>
                        </div>
                        <p className="gift-popup-error">{transferForm.formState.errors.to_username?.message ?? transfer.error?.message}</p>
                      </form>
                    )}
                    {confirmTransfer && transfer.error && <p className="gift-popup-error" role="alert">{t(transfer.error.message)}</p>}
                  </section>}
                </>
              ) : null}

              <details className="gift-fold gift-history">
                <summary className="gift-fold-title">
                  <History size={16} />
                  {t("Ownership history")}
                  {history.length ? <span className="ml-auto text-[12px] font-semibold text-[var(--muted)]">{history.length}</span> : null}
                </summary>
                <div className="mt-3 grid gap-2">
                  {provenance.isLoading ? (
                    <div className="skeleton h-14 rounded-[16px]" />
                  ) : history.length ? (
                    history.map((event, index) => (
                      <div key={event.id ?? `${event.event}-${index}`} className="flex items-center gap-3 rounded-[16px] bg-[#0f0f13] p-3">
                        <span className="grid size-8 flex-none place-items-center rounded-full bg-[#27272a] text-[var(--primary-strong)]">
                          <History size={15} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="m-0 text-sm font-semibold">
                            {event.event === "transferred"
                              ? t("Transfer to owner")
                              : event.event === "purchased"
                                ? t("Purchase")
                                : event.event === "featured"
                                  ? t("Pinned to profile")
                                  : t("Item issued")}
                          </p>
                          <p className="mb-0 mt-0.5 truncate text-xs text-[var(--muted)]">
                            {event.to_user ? `@${event.to_user.username}` : t("GRAM collection")} · {relativeTime(event.occurred_at)}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="m-0 text-sm text-[var(--muted)]">{t("The history begins when the item is issued.")}</p>
                  )}
                </div>
              </details>

              {!mine && !regular ? (
                offerOpen ? (
                  <form className="gift-fold" onSubmit={offerForm.handleSubmit((values) => offer.mutate(values))}>
                    <h3 className="gift-fold-title">{t("Offer a price")}</h3>
                    <div className="mt-3 flex gap-2">
                      <label className="field flex min-w-0 flex-1 items-center gap-2 px-3">
                        <Star size={17} className="text-[var(--stars)]" weight="fill" />
                        <input type="number" className="min-w-0 flex-1 bg-transparent outline-none" {...offerForm.register("stars_amount")} />
                      </label>
                      <button className="gold-button" disabled={offer.isPending}>
                        {offer.isPending ? t("Sending…") : t("Offer")}
                      </button>
                    </div>
                    <OfferLengthPicker value={offerHours} onChange={setOfferHours} />
                    <p className="gift-popup-error">{offerForm.formState.errors.stars_amount?.message ?? offer.error?.message}</p>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="gift-outline-button"
                    disabled={gift.offers_disabled}
                    onClick={() => setOfferOpen(true)}
                  >
                    {gift.offers_disabled ? t("The owner doesn't take offers") : t("Offer a price")}
                  </button>
                )
              ) : null}

              <p className="gift-popup-feedback" aria-live="polite">
                {feedback}
              </p>
              <button type="button" className="gift-ok" onClick={close}>
                OK
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** One line of the gift's table: a fixed label column and the value beside it. */
function GiftRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="gift-table-row">
      <span className="gift-table-label">{label}</span>
      <span className="gift-table-value">{children}</span>
    </div>
  );
}

/** A trait's rarity, tinted with the gift's own backdrop colour. */
function RarityChip({ value, tone }: { value?: number; tone: string }) {
  return value == null ? null : (
    <span className="gift-rarity-chip" style={{ "--chip": tone } as React.CSSProperties}>
      {value}%
    </span>
  );
}

/**
 * One of the owner's three moves, drawn on the collectible's own backdrop.
 *
 * Translucent black rather than a colour: the backdrop is whatever this gift rolled, and a
 * button with its own palette would fight it on every second item.
 */
function HeroAction({
  icon,
  label,
  onClick,
  pending = false
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  pending?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="grid min-h-[52px] place-items-center gap-0.5 rounded-[16px] border-0 bg-black/30 px-2 text-[13px] font-semibold capitalize text-white/90 backdrop-blur-sm transition hover:bg-black/45 active:scale-[0.97] disabled:opacity-60"
    >
      <span className="grid place-items-center">{icon}</span>
      {label}
    </button>
  );
}

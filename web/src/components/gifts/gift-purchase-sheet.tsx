"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, Star, User as UserIcon, X } from "@/components/icons";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftModel, GiftPurchaseResult } from "@/lib/types";
import { useUiStore } from "@/store/ui";
import { BottomSheet } from "../ui/bottom-sheet";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";
import { GiftCatalogBrowser } from "./gift-catalog-browser";
import { GiftImage, giftArtProps } from "./gift-image";
import { GiftDesignPanel } from "./gift-design-panel";
import { OwnedGiftPicker } from "./owned-gift-picker";
import { GiftCelebration } from "./gift-upgrade";
import styles from "./gift-purchase-sheet.module.css";

type View =
  | { kind: "catalog" }
  | { kind: "design"; slug: string }
  | { kind: "done"; result: GiftPurchaseResult };

/** A channel as the recipient: its owner holds the gift, the channel shows it. */
export type GiftChannelTarget = { slug: string; title: string; avatar_url?: string | null };

type PurchaseSheetProps = {
  recipient?: string;
  channel?: GiftChannelTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function GiftPurchaseSheet({ open, ...props }: PurchaseSheetProps) {
  if (!open) return null;
  return <PurchaseFlow key={props.channel?.slug ?? props.recipient ?? ""} {...props} />;
}

function PurchaseFlow({ recipient, channel, onOpenChange }: Omit<PurchaseSheetProps, "open">) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { t, locale } = useLocale();
  const openTopUp = useUiStore((state) => state.openTopUp);
  const [mode, setMode] = useState<"self" | "other">(recipient || channel ? "other" : "self");
  const [target, setTarget] = useState(recipient ?? "");
  const [view, setView] = useState<View>({ kind: "catalog" });
  const [fromCollection, setFromCollection] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const catalogScroll = useRef(0);
  const pickedButton = useRef<HTMLElement | null>(null);
  const designRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = view.kind === "catalog" ? catalogScroll.current : 0;
    if (view.kind === "catalog") pickedButton.current?.focus({ preventScroll: true });
    if (view.kind === "design") designRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [view.kind]);

  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const handle = mode === "other" && !channel ? (recipient ?? target).trim().replace(/^@+/, "").toLowerCase() : "";
  const profile = useQuery({
    queryKey: ["profile", handle],
    queryFn: () => api.profile(handle),
    enabled: Boolean(handle)
  });
  const ready = Boolean(channel) || mode === "self" || Boolean(profile.data && !profile.data.blocked_me);
  const sending = Boolean(channel) || (mode === "other" && profile.data?.id !== me.data?.id);

  const purchase = useMutation({
    mutationFn: ({
      slug,
      message,
      hideMyName,
      quantity
    }: {
      slug: string;
      message: string;
      hideMyName: boolean;
      quantity: number;
    }) =>
      api.purchaseGift(slug, {
        toUsername: mode === "other" && !channel ? handle : undefined,
        toCommunity: channel?.slug,
        message: sending ? message : undefined,
        hideMyName: sending && hideMyName,
        quantity
      }),
    onSuccess: async (result) => {
      setView({ kind: "done", result });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gift-catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-design"] }),
        queryClient.invalidateQueries({ queryKey: ["gift-market"] }),
        queryClient.invalidateQueries({ queryKey: ["gifts"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["stars-wallet"] }),
        queryClient.invalidateQueries({ queryKey: ["stars"] }),
        queryClient.invalidateQueries({ queryKey: ["profile", handle || me.data?.username] }),
        channel ? queryClient.invalidateQueries({ queryKey: ["community-gifts", channel.slug] }) : Promise.resolve()
      ]);
      const first = result.gifts[0];
      const run = result.gifts.length;
      notify(
        sending ? t("Gift sent") : t("Gift purchased"),
        {
          variant: "success",
          detail: `${first.name} ${run > 1 ? `×${run}` : `#${first.serial_number}`}`
        }
      );
    },
    onError: (error: Error) => notify(t("Gift not purchased"), { variant: "error", detail: error.message })
  });

  const balance = me.data?.stars_balance ?? 0;
  const recipientName = channel ? channel.title : profile.data?.display_name ?? (handle ? `@${handle}` : null);
  const person = channel
    ? { avatar_url: channel.avatar_url, display_name: channel.title }
    : mode === "self" ? me.data : profile.data;
  const subtitle = channel
    ? t("for the community “{name}”").replace("{name}", channel.title)
    : recipientName
    ? t("for {name}").replace("{name}", recipientName)
    : mode === "self" ? t("for your collection") : t("Choose a recipient");

  function close() {
    onOpenChange(false);
  }

  function pick(model: GiftModel) {
    catalogScroll.current = scrollRef.current?.scrollTop ?? 0;
    pickedButton.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    purchase.reset();
    setView({ kind: "design", slug: model.slug });
  }

  return (
    <BottomSheet
      open
      onOpenChange={onOpenChange}
      title={recipient ? (locale === "ru" ? "Подарить подарок" : "Send a gift") : t("Buy a gift")}
      description={subtitle}
      className={styles.panel}
      dragLabel={t("Close")}
      scrollRef={scrollRef}
    >
      <div hidden={view.kind !== "catalog"}>
        <div className={styles.toolbar}>
          <button type="button" onClick={close} className={styles.close} aria-label={t("Close")}>
            <X size={18} />
          </button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button type="button" className={styles.balance} aria-label={`${t("Balance")} · ${balance} ★`}>
                <Star size={18} weight="fill" />
                {balance.toLocaleString(locale)}
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content align="end" sideOffset={6} className={styles.balanceMenu}>
                <DropdownMenu.Item asChild>
                  <Link href="/stars" onClick={close}>{t("Stars wallet")}</Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={openTopUp}>{t("Top up stars")}</DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>

        <header className={styles.heading}>
          {person || handle ? (
            <UserAvatar
              src={person?.avatar_url}
              name={person?.display_name ?? handle}
              size={48}
              ringColor="transparent"
            />
          ) : (
            <span className={styles.avatarFallback}><UserIcon size={25} /></span>
          )}
          <h2>{recipient ? (locale === "ru" ? "Подарить подарок" : "Send a gift") : t("Buy a gift")}</h2>
          <p>{subtitle}</p>
        </header>

        {!recipient && !channel ? (
          <RecipientSwitch
            mode={mode}
            setMode={setMode}
            target={target}
            setTarget={setTarget}
            resolved={Boolean(profile.data)}
            searching={profile.isFetching}
            unknown={Boolean(handle && profile.isError)}
          />
        ) : null}
        {recipient && sending && ready ? (
          <button type="button" className="mt-3 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold" onClick={() => setFromCollection(!fromCollection)}>
            {fromCollection ? (locale === "ru" ? "Новый подарок" : "Browse new gifts") : (locale === "ru" ? "Из моей коллекции" : "From my collection")}
          </button>
        ) : null}
        {fromCollection ? (
          <OwnedGiftPicker recipient={sending && ready ? handle : null} transfer={api.transferGift} onComplete={close} />
        ) : <GiftCatalogBrowser compact balance={balance} onPick={pick} />}
      </div>
      {view.kind === "design" ? (
        <div ref={designRef}>
          <GiftDesignPanel
            key={view.slug}
            slug={view.slug}
            recipientUsername={sending ? handle : null}
            recipientName={sending ? recipientName : null}
            recipientAvatar={channel ? channel.avatar_url : profile.data?.avatar_url}
            recipientReady={ready}
            balance={balance}
            allowMessage={sending}
            actionLabel={sending ? t("Send") : t("Buy for myself")}
            submitting={purchase.isPending}
            errorMessage={
              purchase.error?.message ??
              (profile.data?.blocked_me ? t("Gifts are unavailable for this account") :
                mode === "other" && !profile.data && !profile.isFetching ? t("Choose a valid recipient") : null)
            }
            onBack={() => setView({ kind: "catalog" })}
            onSubmit={({ message, hideMyName, quantity }) => {
              if (ready && !purchase.isPending) purchase.mutate({ slug: view.slug, message, hideMyName, quantity });
            }}
          />
        </div>
      ) : view.kind === "done" ? (
        <Receipt
          result={view.result}
          recipient={sending ? recipientName : null}
          onMore={() => {
            purchase.reset();
            setView({ kind: "catalog" });
          }}
          onClose={close}
        />
      ) : null}
    </BottomSheet>
  );
}

function RecipientSwitch({
  mode,
  setMode,
  target,
  setTarget,
  resolved,
  searching,
  unknown
}: {
  mode: "self" | "other";
  setMode: (mode: "self" | "other") => void;
  target: string;
  setTarget: (value: string) => void;
  resolved: boolean;
  searching: boolean;
  unknown: boolean;
}) {
  const { t } = useLocale();
  return (
    <fieldset className="mt-4 border-0 p-0">
      <legend className="mb-2 text-[13px] font-semibold uppercase tracking-[.06em] text-[var(--faint)]">
        {t("Recipient")}
      </legend>
      <div className="segmented-control">
        <button type="button" data-active={mode === "self"} onClick={() => setMode("self")}>
          {t("For myself")}
        </button>
        <button type="button" data-active={mode === "other"} onClick={() => setMode("other")}>
          {t("For someone")}
        </button>
      </div>
      {mode === "other" ? (
        <>
          <label className="mt-2 flex min-h-11 items-center gap-2 rounded-[16px] bg-[#141419] px-3">
            <span className="text-[var(--link)]">@</span>
            <input
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder="username"
              autoComplete="off"
              aria-label={t("Recipient username")}
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[var(--dim)]"
            />
            {resolved ? <Check size={17} className="flex-none text-[var(--online)]" /> : null}
          </label>
          <p className="mb-0 mt-1.5 min-h-4 px-1 text-[12px]">
            {searching ? (
              <span className="text-[var(--muted)]">{t("Searching for the account…")}</span>
            ) : unknown ? (
              <span className="text-[var(--danger)]">{t("No such account")}</span>
            ) : null}
          </p>
        </>
      ) : null}
    </fieldset>
  );
}

/** The purchase lands as a celebration, because a mint is the moment the item exists. */
function Receipt({
  result,
  recipient,
  onMore,
  onClose
}: {
  result: GiftPurchaseResult;
  recipient?: string | null;
  onMore: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [lead, ...rest] = result.gifts;
  return (
    <div className="flex flex-col items-center py-4 text-center">
      <GiftCelebration gift={lead} size={200} />
      <strong className="mt-4 block text-2xl font-extrabold tracking-[-0.02em]">
        {lead.name} #{lead.serial_number}
        {rest.length ? ` · +${rest.length}` : ""}
      </strong>
      <p className="mb-0 mt-1 text-[15px] text-[var(--muted)]">
        {recipient ? t("Sent to {name}").replace("{name}", recipient) : t("Added to your collection")}
      </p>
      {/* A run rolled its own model and backdrop per serial, so the rest are worth showing. */}
      {rest.length ? (
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {rest.map((item) => (
            <span key={item.id} className="flex flex-col items-center gap-1">
              <GiftImage {...giftArtProps(item)} size={44} rounded="rounded-[13px]" />
              <span className="text-[10px] text-[var(--faint)]">#{item.serial_number}</span>
            </span>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap justify-center gap-2 text-[12px] font-semibold">
          {[lead.model, lead.backdrop, lead.symbol].filter(Boolean).map((trait) => (
            <span
              key={trait}
              className="rounded-full bg-[#1a1a1f] px-2.5 py-1 text-[var(--identity)]"
            >
              {trait}
            </span>
          ))}
        </div>
      )}
      <p className="mb-0 mt-2 text-[13px] text-[var(--stars)]">
        {t("Stars spent")} · {result.spent_stars} ★
      </p>
      <div className="mt-4 flex w-full gap-2">
        <button type="button" className="quiet-button flex-1" onClick={onMore}>
          {t("Another gift")}
        </button>
        <button type="button" className="signal-button flex-1" onClick={onClose}>
          <Check size={17} />
          {t("Done")}
        </button>
      </div>
    </div>
  );
}

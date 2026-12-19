import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link as LinkIcon, Share2, Star, X } from "@/components/icons";
import { api, ApiError } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftDesign, GiftMarketItem } from "@/lib/types";
import { useToast } from "../ui/toast";
import { GiftBackdrop } from "./gift-art";
import { GiftImage, giftArtProps } from "./gift-image";
import styles from "./gift-design-panel.module.css";
import { OfferLengthPicker, type OfferHours } from "./gift-offer-length";

export function GiftResaleItem({ item, design, balance, onClose, restoreFocus }: {
  item: GiftMarketItem; design: GiftDesign; balance: number; onClose: () => void; restoreFocus: () => void;
}) {
  const { locale, t } = useLocale();
  const ru = locale === "ru";
  const { notify } = useToast();
  const client = useQueryClient();
  const info = useQuery({
    queryKey: ["gift", item.gift_id],
    queryFn: () => api.gift(item.gift_id),
    staleTime: 0,
    retry: (tries, error) => !(error instanceof ApiError && error.status < 500) && tries < 1
  });
  // A seller can list publicly while keeping their profile private. The listing still supplies
  // the asking price, which the purchase endpoint validates inside the transaction.
  const privateProfile = info.error instanceof ApiError && info.error.status === 403;
  const gift = info.data;
  const [amount, setAmount] = useState("");
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerHours, setOfferHours] = useState<OfferHours>(24);
  const price = gift ? gift.sale_price_stars : item.price_stars;
  const mine = gift?.is_owned_by_me ?? item.is_mine;
  const art = gift ?? item;
  const floor = design.resale_floor_stars;
  const saleOpen = price != null && price > 0 && !mine;
  const buy = useMutation({
    mutationFn: (expectedPrice: number) => api.buyGift(item.gift_id, expectedPrice),
    onSuccess: async (acquired) => {
      client.setQueryData(["gift", item.gift_id], acquired);
      notify(ru ? "Подарок в вашей коллекции" : "Added to your collection", { variant: "success", detail: `${item.name} #${item.serial_number}` });
      onClose();
      await Promise.all(["gift-resale", "gift-design", "gift-market", "gift-catalog", "gifts", "me", "stars-wallet", "profile", "gift-offers-incoming", "gift-offers-outgoing", "notifications"]
        .map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
    onError: async () => {
      await Promise.all([info.refetch(), client.invalidateQueries({ queryKey: ["gift-resale", design.slug] })]);
    }
  });
  const offer = useMutation({
    mutationFn: (value: number) => api.makeGiftOffer(item.gift_id, value, offerHours),
    onSuccess: async () => {
      setOfferOpen(false);
      notify(t("Offer sent to the owner"), { variant: "success" });
      await Promise.all(["gift-offers", "gift-offers-outgoing", "chats", "me", "stars-wallet"].map((key) => client.invalidateQueries({ queryKey: [key] })));
    }
  });
  async function share(copy: boolean) {
    const url = new URL(`/gift/${item.gift_id}`, window.location.origin).href;
    try {
      if (!copy && navigator.share) await navigator.share({ title: item.name, url });
      else {
        await navigator.clipboard.writeText(url);
        notify(ru ? "Ссылка скопирована" : "Link copied", { variant: "success" });
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      notify(ru ? "Не удалось поделиться ссылкой" : "Could not share the link", { variant: "error" });
    }
  }
  function row(label: string, value: ReactNode) {
    return <div className={styles.itemRow}><dt>{label}</dt><dd>{value}</dd></div>;
  }
  function trait(label: string, value: string | null | undefined, pool: GiftDesign["models"]) {
    if (!value) return null;
    const percent = pool.find((variant) => variant.name === value)?.rarity_percent;
    return row(label, <>{value}{percent != null && <small>{percent.toLocaleString(locale)}%</small>}</>);
  }
  const upgraded = gift?.upgraded ?? item.upgraded;
  const formReady = Number.isSafeInteger(Number(amount)) && Number(amount) >= 1 && Number(amount) <= Math.min(balance, 1_000_000);
  return (
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay} />
      <Dialog.Content className={styles.itemDialog} onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
        <GiftBackdrop design={item.design_slug} pattern={art.symbol} accent={art.accent} backdropEdge={art.backdrop_edge} className={styles.itemHero}>
          <div className={styles.itemBar}>
            <Dialog.Close asChild><button className={styles.round} aria-label={t("Close")}><X size={18} /></button></Dialog.Close>
            <div>
              <button type="button" className={styles.round} aria-label={ru ? "Копировать ссылку" : "Copy link"} onClick={() => void share(true)}><LinkIcon size={17} /></button>
              {typeof navigator.share === "function" && <button type="button" className={styles.round} aria-label={t("Share")} onClick={() => void share(false)}><Share2 size={17} /></button>}
            </div>
          </div>
          <GiftImage {...giftArtProps(art)} bare rounded="" size={156} animate="always" />
          <Dialog.Title>{item.name} <span>#{item.serial_number.toLocaleString(locale)}</span></Dialog.Title>
        </GiftBackdrop>
        <div className={styles.itemBody}>
          <Dialog.Description>{ru ? "Покупка в свою коллекцию" : "Purchase for your collection"}</Dialog.Description>
          <dl className={styles.itemTable}>
            {row(t("Type"), upgraded ? t("Collectible") : t("Regular"))}
            {row(ru ? "Продавец" : "Seller", `@${gift?.owner_username ?? item.owner.username}`)}
            {upgraded && trait(t("Model"), art.model, design.models)}
            {upgraded && trait(ru ? "Символ" : "Symbol", art.symbol, design.symbols)}
            {upgraded && trait(ru ? "Фон" : "Backdrop", art.backdrop, design.backdrops)}
            {row(ru ? "Выпущено" : "Issued", `${design.minted.toLocaleString(locale)} / ${design.edition_size.toLocaleString(locale)}`)}
            {row(t("Value"), <span className={styles.stars}><Star size={14} weight="fill" />{(art.value_stars ?? 0).toLocaleString(locale)}</span>)}
          </dl>
          <details className={styles.details}>
            <summary>{ru ? "Подробнее о цене" : "Price details"}</summary>
            <dl className={styles.itemTable}>
              {row(ru ? "Начальная цена" : "Issue price", `${design.price_stars.toLocaleString(locale)} ★`)}
              {floor != null && row(ru ? "Минимальная цена на рынке" : "Lowest listed price", `${floor.toLocaleString(locale)} ★`)}
              {row(ru ? "В продаже" : "For sale", design.resale_count ?? design.resale.length)}
            </dl>
          </details>
          {gift && !mine && !gift.offers_disabled && !offer.isSuccess && (
            offerOpen ? <form className={styles.offerForm} onSubmit={(event) => {
              event.preventDefault();
              if (formReady && !offer.isPending) offer.mutate(Number(amount));
            }}>
              <label>{ru ? "Ваша цена в звёздах" : "Your price in Stars"}
                <input type="number" min={1} max={Math.min(balance, 1_000_000)} required value={amount} onChange={(event) => setAmount(event.target.value)} />
              </label>
              {floor != null && <button className={styles.clear} type="button" onClick={() => setAmount(String(floor))}>{ru ? "По цене флора" : "Use floor price"} · {floor} ★</button>}
              <OfferLengthPicker value={offerHours} onChange={setOfferHours} />
              <button className={styles.secondary} type="submit" disabled={!formReady || offer.isPending}>{t("Send")}</button>
              {offer.error && <p className={styles.error} role="alert">{offer.error.message}</p>}
            </form> : <button className={styles.secondary} type="button" onClick={() => setOfferOpen(true)}>{t("Offer a price")}</button>
          )}
          <button className={styles.primary} type="button" disabled={!saleOpen || balance < (price ?? 0) || info.isPending || buy.isPending || (info.isError && !privateProfile)}
            onClick={() => { if (saleOpen) buy.mutate(price); }}>
            {mine ? (ru ? "Ваш подарок" : "Your gift") : price == null ? (ru ? "Лот снят с продажи" : "Listing closed")
              : <>{ru ? "Купить за" : "Buy for"}<Star size={16} weight="fill" />{price.toLocaleString(locale)}</>}
          </button>
          {saleOpen && balance < price && <p className={styles.warning}>{ru ? "Недостаточно звёзд на балансе." : "Not enough Stars in your balance."}</p>}
          {buy.error && <p className={styles.error} role="alert">{buy.error.message}</p>}
          {info.isError && !privateProfile && <div className={styles.error} role="alert">{info.error.message}
            <button type="button" className={styles.secondary} onClick={() => void info.refetch()}>{t("Retry")}</button>
          </div>}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

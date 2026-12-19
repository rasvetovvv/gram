"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ArrowLeft, Gift as GiftIcon, Star } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftDesign } from "@/lib/types";
import { UserAvatar } from "../user-avatar";
import { GiftImage, giftArtProps } from "./gift-image";
import { GiftResalePanel } from "./gift-resale-panel";
import styles from "./gift-design-panel.module.css";

type SendOptions = { message: string; hideMyName: boolean; quantity: number };

type DesignProps = {
  slug: string;
  recipientUsername?: string | null;
  recipientName?: string | null;
  recipientAvatar?: string | null;
  balance: number;
  actionLabel: string;
  submitting: boolean;
  errorMessage?: string | null;
  allowMessage?: boolean;
  allowQuantity?: boolean;
  recipientReady?: boolean;
  onBack: () => void;
  onSubmit: (options: SendOptions) => void;
};

export function GiftDesignPanel(props: DesignProps) {
  const { locale, t } = useLocale();
  const ru = locale === "ru";
  const [tab, setTab] = useState("new");
  const { data: design, isLoading, error, refetch } = useQuery({
    queryKey: ["gift-design", props.slug],
    queryFn: () => api.giftDesign(props.slug)
  });
  const recipient = props.recipientName || props.recipientUsername;
  const target = recipient === "open gift" ? (ru ? "Первый участник, который заберёт подарок" : "First member to claim it") : recipient;
  const subtitle = tab === "resale"
    ? (design ? `${design.resale_count ?? design.resale.length} ${ru ? "на перепродаже" : "for resale"}` : "")
    : target ? `${ru ? "для" : "for"} ${target}` : (ru ? "в свою коллекцию" : "for your collection");
  return (
    <section className={styles.panel}>
      <div className={styles.bar}>
        <button type="button" className={styles.round} onClick={props.onBack} aria-label={ru ? "Назад в каталог" : "Back to catalog"}>
          <ArrowLeft size={18} />
        </button>
        <span className={styles.balance} aria-label={`${t("Balance")}: ${props.balance} Stars`}>
          <Star size={16} weight="fill" /> {props.balance.toLocaleString(locale)}
        </span>
      </div>
      <header className={styles.heading}>
        <h2>{design?.name ?? t("Gift")}</h2>
        <p>{subtitle}</p>
      </header>
      <Tabs.Root value={tab} onValueChange={setTab}>
        {design && design.category !== "regular" && (
          <Tabs.List className={styles.tabs} aria-label={ru ? "Способ покупки" : "Purchase options"}>
            <Tabs.Trigger className={styles.tab} value="new">{ru ? "Отправить" : "Send"}</Tabs.Trigger>
            <Tabs.Trigger className={styles.tab} value="resale">{ru ? "Купить с рук" : "Buy resale"}</Tabs.Trigger>
          </Tabs.List>
        )}
        {design ? (
          <>
            <Tabs.Content value="new" forceMount hidden={tab !== "new"}>
              <SendForm key={props.slug} {...props} design={design} recipientName={target} />
            </Tabs.Content>
            {design.category !== "regular" && (
              <Tabs.Content value="resale">
                <GiftResalePanel design={design} balance={props.balance} />
              </Tabs.Content>
            )}
          </>
        ) : (
          <div className={styles.empty} role="status">
            {isLoading ? (ru ? "Загрузка подарка…" : "Loading gift…") : error?.message}
            {error && <button type="button" className={styles.secondary} onClick={() => void refetch()}>{t("Retry")}</button>}
          </div>
        )}
      </Tabs.Root>
    </section>
  );
}

function SendForm({
  design, recipientName, recipientAvatar, balance, actionLabel, submitting, errorMessage,
  allowMessage = true, allowQuantity = true, recipientReady = true, onSubmit
}: DesignProps & { design: GiftDesign }) {
  const { locale, t } = useLocale();
  const ru = locale === "ru";
  const [message, setMessage] = useState("");
  const [hideMyName, setHideMyName] = useState(false);
  const [requestedQuantity, setQuantity] = useState("1");
  const purchaseLimit = design.max_purchase_quantity;
  const maxQuantity = allowQuantity ? Math.min(purchaseLimit, design.remaining ?? purchaseLimit) : 1;
  const quantity = allowQuantity ? Number(requestedQuantity) : 1;
  const validQuantity = Number.isInteger(quantity) && quantity >= 1 && quantity <= maxQuantity;
  const total = validQuantity ? design.price_stars * quantity : null;
  const available = !design.sold_out;
  const canSend = recipientReady && available && total !== null && balance >= total && !submitting;
  const hintId = useId();
  const action = actionLabel === "Leave in the chat" && ru ? "Оставить в чате"
    : actionLabel === "Buy for myself" && ru ? "Купить себе" : t(actionLabel);
  const hint = !recipientReady ? (ru ? "Выберите доступного получателя в каталоге." : "Choose an available recipient in the catalog.")
    : !available ? (ru ? "Все подарки этого выпуска проданы." : "This edition is sold out.")
    : total === null ? (ru ? `Введите целое число от 1 до ${maxQuantity}.` : `Enter a whole number from 1 to ${maxQuantity}.`)
    : balance < total ? (ru ? "Недостаточно звёзд на балансе." : "Not enough Stars in your balance.") : null;
  return (
    <form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      if (canSend) onSubmit({ message: allowMessage ? message : "", hideMyName: allowMessage && hideMyName, quantity });
    }}>
      <div className={styles.preview}>
        <GiftImage {...giftArtProps(design)} upgraded={false} bare size={144} animate="always" rounded="" />
        <strong>{design.name}</strong>
        <p>{design.category === "regular"
          ? (ru ? "Обычный подарок. Тираж не ограничен." : "Regular gift with unlimited stock.")
          : (ru ? "При улучшении модель, узор и фон выбираются случайно." : "Upgrading reveals a random model, pattern and backdrop.")}</p>
      </div>
      {recipientName && (
        <div className={styles.recipient}>
          <UserAvatar src={recipientAvatar ?? undefined} name={recipientName} size={26} ringColor="transparent" />
          <span>{ru ? "Получатель" : "Recipient"}: <b>{recipientName}</b></span>
        </div>
      )}
      {allowMessage && (
        <>
          <textarea className={styles.note} maxLength={200} rows={3} value={message}
            onChange={(event) => setMessage(event.target.value)}
            aria-label={ru ? "Сообщение к подарку" : "Gift message"}
            placeholder={ru ? "Добавить сообщение (необязательно)" : "Add a message (optional)"} />
          <label className={styles.anonymous}>
            {ru ? "Скрыть моё имя" : "Hide my name"}
            <input type="checkbox" checked={hideMyName} onChange={(event) => setHideMyName(event.target.checked)} />
          </label>
        </>
      )}
      {allowQuantity && maxQuantity > 1 && (
        <label className={styles.quantityInput}>
          {ru ? "Количество" : "Quantity"}
          <input
            type="number"
            className="field w-24 px-3 py-2"
            min={1}
            max={maxQuantity}
            step={1}
            required
            inputMode="numeric"
            value={requestedQuantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </label>
      )}
      <button type="submit" className={styles.primary} disabled={!canSend} aria-describedby={hint ? hintId : undefined}>
        <GiftIcon size={18} />
        {submitting ? t("Sending…") : total === null ? action : `${action} · ${total.toLocaleString(locale)}`}
        {total !== null && <Star size={15} weight="fill" />}
      </button>
      {hint && <p className={styles.warning} id={hintId}>{hint}</p>}
      {recipientReady && errorMessage && <p className={styles.error} role="alert">{t(errorMessage)}</p>}
    </form>
  );
}

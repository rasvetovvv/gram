"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Gift } from "@/lib/types";
import { useToast } from "../ui/toast";
import { GiftImage, giftArtProps } from "./gift-image";

export function OwnedGiftPicker({
  recipient,
  transfer,
  onComplete
}: {
  recipient: string | null;
  transfer: (giftId: string, username: string) => Promise<unknown>;
  onComplete: () => void;
}) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [picked, setPicked] = useState<Gift | null>(null);
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const owner = me.data?.username;
  const collection = useQuery({
    queryKey: ["gifts", owner],
    queryFn: () => api.gifts(owner),
    enabled: Boolean(owner)
  });
  const send = useMutation({
    mutationFn: ({ gift, username }: { gift: Gift; username: string }) => transfer(gift.id, username),
    onSuccess: async (_, { gift }) => {
      await Promise.all([
        ...["gifts", "profile", "me", "gift-market", "chats", "messages", "stars-wallet", "stars"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] })
        ),
        queryClient.invalidateQueries({ queryKey: ["gift", gift.id] })
      ]);
      notify(ru ? "Подарок отправлен" : "Gift sent", {
        variant: "success", detail: `${gift.name} #${gift.serial_number}`
      });
      onComplete();
    }
  });
  const gifts = collection.data?.filter((gift) => gift.is_owned_by_me && gift.upgraded === true && !gift.auction_id) ?? [];

  if (picked) {
    const fee = picked.transfer_fee_stars ?? 25;
    const canAfford = (me.data?.stars_balance ?? 0) >= fee;
    return (
      <div className="mt-3 space-y-3 rounded-2xl bg-white/5 p-4">
        <p className="m-0 text-sm">
          {ru ? "Передать" : "Send"} <strong>{picked.name} #{picked.serial_number}</strong>{" "}
          {recipient ? <strong>@{recipient}</strong> : ""}?
        </p>
        <p className="m-0 text-sm text-[var(--muted)]">
          {ru ? `Подарок перейдёт получателю. Стоимость передачи — ${fee} ★.` : `The recipient will own this gift. The transfer costs ${fee} ★.`}
        </p>
        {!canAfford ? <p role="alert" className="m-0 text-sm text-red-300">{ru ? "Недостаточно звёзд" : "Not enough Stars"}</p> : null}
        {send.error ? <p role="alert" className="m-0 text-sm text-red-300">{send.error.message}</p> : null}
        <div className="flex gap-2">
          <button type="button" className="rounded-xl bg-white/10 px-4 py-2" disabled={send.isPending} onClick={() => {
            send.reset();
            setPicked(null);
          }}>{ru ? "Назад" : "Back"}</button>
          <button type="button" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={send.isPending || !recipient || !canAfford} onClick={() => {
            if (recipient) send.mutate({ gift: picked, username: recipient });
          }}>{ru ? `Передать за ${fee} ★` : `Transfer for ${fee} ★`}</button>
        </div>
      </div>
    );
  }

  if (me.isError || collection.isError) {
    return <p role="alert" className="mt-3 text-sm text-[var(--muted)]">{ru ? "Не удалось загрузить коллекцию" : "Could not load your collection"}</p>;
  }
  if (!owner || collection.isPending) {
    return <p className="mt-3 text-sm text-[var(--muted)]">{ru ? "Загружаем подарки…" : "Loading gifts…"}</p>;
  }
  if (!gifts.length) {
    return <p className="mt-3 text-sm text-[var(--muted)]">{ru ? "Передать можно только улучшенные подарки, которые не выставлены на аукцион." : "Only upgraded gifts outside an active auction can be transferred."}</p>;
  }
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {gifts.map((gift) => (
        <button key={gift.id} type="button" disabled={!recipient} onClick={() => setPicked(gift)} className="flex min-w-0 flex-col items-center gap-1 rounded-xl bg-white/5 p-2 text-center hover:bg-white/10 disabled:opacity-50">
          <GiftImage {...giftArtProps(gift)} size={70} />
          <span className="w-full truncate text-sm font-semibold">{gift.name}</span>
          <span className="text-xs text-[var(--muted)]">#{gift.serial_number}</span>
        </button>
      ))}
    </div>
  );
}

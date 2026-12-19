"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useRef, useState, type CSSProperties } from "react";
import { Check, RefreshCw, Sticker as StickerGlyph, Trash2, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Gift, ProfileSticker, User } from "@/lib/types";
import { GiftDetailTrigger, type RichGift } from "../gifts/gift-gallery";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import { useToast } from "../ui/toast";

/**
 * Stickers: gifts stuck wherever their owner put them — on the profile card or on the balance
 * card — as the reference lets you decorate a profile.
 *
 * A sticker's place is a fraction of its surface, so it lands in the same spot at any width; its
 * size is a share of the surface's width for the same reason. Editing happens on the surface
 * itself: drag a sticker to move it, drag its corner handle to turn and resize it.
 */

export type StickerDraft = { gift: Gift | ProfileSticker["gift"]; x: number; y: number; scale: number; rotation: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function StickerLayer({
  stickers,
  me,
  editing = false,
  selected = -1,
  onSelect,
  onChange,
  size = "14%"
}: {
  stickers: StickerDraft[];
  me?: string;
  editing?: boolean;
  selected?: number;
  onSelect?: (index: number) => void;
  onChange?: (index: number, next: StickerDraft) => void;
  /** The base width of a sticker as a share of the surface. */
  size?: string;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    index: number;
    mode: "move" | "turn";
    startX: number;
    startY: number;
    origin: StickerDraft;
    centre: { x: number; y: number };
    startAngle: number;
    startDistance: number;
  } | null>(null);

  const begin = (event: React.PointerEvent, index: number, mode: "move" | "turn") => {
    if (!editing || !surface.current) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect?.(index);
    const box = surface.current.getBoundingClientRect();
    const sticker = stickers[index];
    const centre = { x: box.left + sticker.x * box.width, y: box.top + sticker.y * box.height };
    gesture.current = {
      index,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      origin: sticker,
      centre,
      startAngle: Math.atan2(event.clientY - centre.y, event.clientX - centre.x),
      startDistance: Math.max(8, Math.hypot(event.clientX - centre.x, event.clientY - centre.y))
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const move = (event: React.PointerEvent) => {
    const current = gesture.current;
    if (!current || !surface.current) return;
    const box = surface.current.getBoundingClientRect();
    if (current.mode === "move") {
      onChange?.(current.index, {
        ...current.origin,
        x: clamp(current.origin.x + (event.clientX - current.startX) / box.width, 0, 1),
        y: clamp(current.origin.y + (event.clientY - current.startY) / box.height, 0, 1)
      });
    } else {
      const angle = Math.atan2(event.clientY - current.centre.y, event.clientX - current.centre.x);
      const distance = Math.hypot(event.clientX - current.centre.x, event.clientY - current.centre.y);
      let rotation = current.origin.rotation + ((angle - current.startAngle) * 180) / Math.PI;
      rotation = ((rotation + 540) % 360) - 180;
      onChange?.(current.index, {
        ...current.origin,
        rotation: Math.round(rotation),
        scale: Math.round(clamp((current.origin.scale * distance) / current.startDistance, 0.4, 2.5) * 100) / 100
      });
    }
  };
  const end = () => {
    gesture.current = null;
  };

  return (
    <div
      ref={surface}
      className="sticker-layer"
      data-editing={editing ? "true" : "false"}
      onPointerDown={editing ? () => onSelect?.(-1) : undefined}
    >
      {stickers.map((sticker, index) => {
        const style = {
          left: `${sticker.x * 100}%`,
          top: `${sticker.y * 100}%`,
          width: size,
          transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg) scale(${sticker.scale})`,
          "--glow": sticker.gift.accent ?? "#8b5cf6",
          "--sticker-scale": sticker.scale,
          animationDelay: `${(index * 0.7) % 3}s`
        } as CSSProperties;
        const art = <GiftImage {...giftArtProps(sticker.gift)} size={96} fill bare rounded="rounded-none" animate={editing ? "still" : "hover"} />;
        if (editing) {
          return (
            <div
              key={`${sticker.gift.id}-${index}`}
              className="sticker"
              data-selected={selected === index ? "true" : "false"}
              style={style}
              onPointerDown={(event) => begin(event, index, "move")}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            >
              {art}
              {selected === index ? (
                <span
                  className="sticker-handle"
                  onPointerDown={(event) => begin(event, index, "turn")}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={end}
                  aria-label="Turn and resize"
                >
                  <RefreshCw size={12} weight="bold" />
                </span>
              ) : null}
            </div>
          );
        }
        return (
          <GiftDetailTrigger
            key={`${sticker.gift.id}-${index}`}
            gift={sticker.gift as RichGift}
            me={me}
            className="sticker sticker-live"
            style={style}
            label={`${sticker.gift.name} #${sticker.gift.serial_number}`}
          >
            {art}
          </GiftDetailTrigger>
        );
      })}
    </div>
  );
}

/**
 * The editing tray: your gifts to stick on, the selected sticker's removal, the count against the
 * limit, and save / cancel. Shown at the bottom of the screen while a surface is being decorated.
 */
export function StickerTray({
  owner,
  draft,
  selected,
  premium,
  saving,
  onAdd,
  onRemove,
  onSave,
  onCancel,
  className = "sticker-tray"
}: {
  owner: User;
  draft: StickerDraft[];
  selected: number;
  premium: boolean;
  saving: boolean;
  onAdd: (gift: Gift) => void;
  onRemove: (index: number) => void;
  onSave: () => void;
  onCancel: () => void;
  className?: string;
}) {
  const { t } = useLocale();
  const limit = premium ? 8 : 3;
  const gifts = useQuery({ queryKey: ["gifts", "mine", owner.username], queryFn: () => api.gifts(owner.username) });
  const used = new Set(draft.map((item) => item.gift.id));
  const available = (gifts.data ?? [])
    .filter((gift) => !gift.hidden_in_profile && !used.has(gift.id))
    .sort((a, b) => Number(b.upgraded !== false) - Number(a.upgraded !== false));
  return (
    <motion.div
      className={className}
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="flex items-center gap-1.5 text-[13.5px] font-bold">
          <StickerGlyph size={16} weight="fill" className="text-[var(--stars)]" />
          {t("Stickers")} <span className="tabular text-[var(--muted)]">{draft.length}/{limit}</span>
        </span>
        <span className="text-[12px] text-[var(--muted)]">{t("Drag to move, pull the corner to turn")}</span>
      </div>
      <div className="sticker-tray-row">
        {available.length ? (
          available.map((gift) => (
            <button
              key={gift.id}
              type="button"
              className="sticker-tray-item"
              onClick={() => onAdd(gift)}
              disabled={draft.length >= limit}
              title={`${gift.name} #${gift.serial_number}`}
            >
              <GiftImage {...giftArtProps(gift)} size={48} bare rounded="rounded-none" animate="still" />
            </button>
          ))
        ) : (
          <span className="px-2 py-3 text-[13px] text-[var(--muted)]">{gifts.isLoading ? t("Loading…") : t("No gifts left to stick on")}</span>
        )}
      </div>
      {!premium && draft.length >= limit ? (
        <p className="m-0 px-1 text-[12px] text-[var(--muted)]">{t("Up to 8 stickers with GRAM Premium")}</p>
      ) : null}
      <div className="grid grid-cols-[auto_1fr_1fr] gap-2">
        <button type="button" className="sticker-tray-remove" onClick={() => onRemove(selected)} disabled={selected < 0} aria-label={t("Remove sticker")}>
          <Trash2 size={18} />
        </button>
        <button type="button" className="forge-secondary !min-h-11" onClick={onCancel} disabled={saving}>
          <X size={16} />
          {t("Cancel")}
        </button>
        <button type="button" className="forge-primary !min-h-11" onClick={onSave} disabled={saving}>
          <Check size={16} weight="bold" />
          {saving ? t("Saving…") : t("Save")}
        </button>
      </div>
    </motion.div>
  );
}

/** Local state and the save call for decorating one surface. */
export function useStickerEditor(owner: User | undefined, surface: "profile" | "balance") {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { t } = useLocale();
  const saved = (surface === "balance" ? owner?.balance_stickers : owner?.stickers) ?? [];
  const [draft, setDraft] = useState<StickerDraft[] | null>(null);
  const [selected, setSelected] = useState(-1);
  const save = useMutation({
    mutationFn: (items: StickerDraft[]) =>
      api.updateStickers(
        surface,
        items.map((item) => ({ gift_id: item.gift.id, x: item.x, y: item.y, scale: item.scale, rotation: item.rotation }))
      ),
    onSuccess: async (updated) => {
      queryClient.setQueryData(["profile", updated.username], updated);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      setDraft(null);
      setSelected(-1);
      notify(t("Stickers saved"), { variant: "success" });
    },
    onError: (error: Error) => notify(t("Couldn't save stickers"), { variant: "error", detail: error.message })
  });
  return {
    editing: draft !== null,
    stickers: draft ?? saved,
    selected,
    setSelected,
    saving: save.isPending,
    start: () => {
      setDraft(saved.map((item) => ({ ...item })));
      setSelected(-1);
    },
    cancel: () => {
      setDraft(null);
      setSelected(-1);
    },
    change: (index: number, next: StickerDraft) =>
      setDraft((current) => (current ? current.map((item, at) => (at === index ? next : item)) : current)),
    add: (gift: Gift) => {
      setDraft((current) => {
        const list = current ?? [];
        // A new sticker lands near the middle, nudged so a few added in a row do not stack.
        // On the balance card that is the empty right side, clear of the amount.
        const nudge = (list.length % 4) * 0.06;
        const base = surface === "balance" ? { x: 0.68, y: 0.36 } : { x: 0.41, y: 0.32 };
        return [...list, { gift, x: base.x + nudge, y: base.y + nudge, scale: 1, rotation: list.length % 2 ? 8 : -8 }];
      });
      setSelected(draft ? draft.length : 0);
    },
    remove: (index: number) => {
      if (index < 0) return;
      setDraft((current) => (current ? current.filter((_, at) => at !== index) : current));
      setSelected(-1);
    },
    save: () => draft && save.mutate(draft)
  };
}

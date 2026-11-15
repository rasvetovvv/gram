"use client";

import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import { Smile } from "@/components/icons";
import { memo, useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftModel } from "@/lib/types";
import { GiftImage, giftArtProps } from "../gifts/gift-image";

/**
 * The composer's emoji keyboard, following the reference's own panel: a translucent 20px
 * sheet above the field, a category strip, and a dense grid.
 *
 * The set is grouped the way the reference groups it ("Smileys & people" first). It is written
 * out rather than pulled from a package so the panel costs nothing to load.
 */
const GROUPS: { key: string; label: string; glyph: string; emoji: string[] }[] = [
  {
    key: "people",
    label: "Smileys & people",
    glyph: "😀",
    emoji: [
      "😀","😃","😄","😁","😆","😅","🤣","😂","🙂","🙃","😉","😊","😇","🥰","😍","🤩",
      "😘","😗","😚","😙","🥲","😋","😛","😜","🤪","😝","🤑","🤗","🤭","🤫","🤔","🤐",
      "🤨","😐","😑","😶","😏","😒","🙄","😬","😮‍💨","🤥","😌","😔","😪","🤤","😴","😷",
      "🤒","🤕","🤢","🤮","🤧","🥵","🥶","🥴","😵","🤯","🤠","🥳","🥸","😎","🤓","🧐",
      "😕","😟","🙁","☹️","😮","😯","😲","😳","🥺","😦","😧","😨","😰","😥","😢","😭",
      "😱","😖","😣","😞","😓","😩","😫","🥱","😤","😡","😠","🤬","😈","👿","💀","☠️",
      "💩","🤡","👹","👺","👻","👽","🤖","😺","😸","😹","😻","😼","😽","🙀","😿","😾",
      "👋","🤚","✋","🖖","👌","🤌","🤏","✌️","🤞","🫰","🤟","🤘","🤙","👈","👉","👆",
      "👇","☝️","👍","👎","✊","👊","🤛","🤜","👏","🙌","👐","🤲","🤝","🙏","💅","🤳",
      "💪","🦾","🦵","🦶","👂","🦻","👃","🧠","🫀","🫁","🦷","🦴","👀","👁️","👅","👄"
    ]
  },
  {
    key: "nature",
    label: "Animals & nature",
    glyph: "🐶",
    emoji: [
      "🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐻‍❄️","🐨","🐯","🦁","🐮","🐷","🐸","🐵",
      "🙈","🙉","🙊","🐔","🐧","🐦","🐤","🦆","🦅","🦉","🦇","🐺","🐗","🐴","🦄","🐝",
      "🪱","🐛","🦋","🐌","🐞","🐜","🪰","🕷️","🦂","🐢","🐍","🦎","🦖","🐙","🦑","🦐",
      "🦀","🐡","🐠","🐟","🐬","🐳","🐋","🦈","🐊","🐅","🐆","🦓","🦍","🐘","🦛","🐪",
      "🦙","🦒","🐃","🐄","🐎","🐖","🐏","🐑","🦌","🐕","🐩","🦮","🐈","🐓","🦃","🦚",
      "🌵","🎄","🌲","🌳","🌴","🪴","🌱","🌿","☘️","🍀","🎍","🍃","🍂","🍁","🍄","🌾",
      "💐","🌷","🌹","🥀","🌺","🌸","🌼","🌻","🌞","🌝","🌚","🌙","⭐","🌟","✨","⚡",
      "🔥","🌈","☀️","⛅","☁️","🌧️","⛈️","❄️","☃️","💧","🌊","🫧"
    ]
  },
  {
    key: "food",
    label: "Food & drink",
    glyph: "🍎",
    emoji: [
      "🍏","🍎","🍐","🍊","🍋","🍌","🍉","🍇","🍓","🫐","🍈","🍒","🍑","🥭","🍍","🥥",
      "🥝","🍅","🍆","🥑","🥦","🥬","🥒","🌶️","🫑","🌽","🥕","🫒","🧄","🧅","🥔","🍠",
      "🥐","🥯","🍞","🥖","🥨","🧀","🥚","🍳","🧈","🥞","🧇","🥓","🥩","🍗","🍖","🌭",
      "🍔","🍟","🍕","🥪","🥙","🧆","🌮","🌯","🥗","🥘","🍝","🍜","🍲","🍛","🍣","🍱",
      "🥟","🍤","🍙","🍚","🍘","🥠","🥮","🍢","🍡","🍧","🍨","🍦","🥧","🧁","🍰","🎂",
      "🍮","🍭","🍬","🍫","🍿","🍩","🍪","🌰","🥜","🍯","🥛","🍼","☕","🍵","🧃","🥤",
      "🧋","🍶","🍺","🍻","🥂","🍷","🥃","🍸","🍹","🧉","🍾","🧊"
    ]
  },
  {
    key: "activity",
    label: "Activities",
    glyph: "⚽",
    emoji: [
      "⚽","🏀","🏈","⚾","🥎","🎾","🏐","🏉","🥏","🎱","🪀","🏓","🏸","🏒","🏑","🥍",
      "🏏","🪃","🥊","🥋","🎽","🛹","🛼","🛷","⛸️","🥌","🎿","⛷️","🏂","🪂","🏋️","🤼",
      "🤸","⛹️","🤺","🤾","🏌️","🏇","🧘","🏄","🏊","🤽","🚣","🧗","🚵","🚴","🏆","🥇",
      "🥈","🥉","🏅","🎖️","🎗️","🎫","🎪","🤹","🎭","🩰","🎨","🎬","🎤","🎧","🎼","🎹",
      "🥁","🎷","🎺","🪗","🎸","🪕","🎻","🎲","♟️","🎯","🎳","🎮","🎰","🧩"
    ]
  },
  {
    key: "travel",
    label: "Travel & places",
    glyph: "🚗",
    emoji: [
      "🚗","🚕","🚙","🚌","🚎","🏎️","🚓","🚑","🚒","🚐","🛻","🚚","🚛","🚜","🦯","🦽",
      "🚲","🛴","🛵","🏍️","🛺","🚨","🚔","🚍","🚘","🚖","🚡","🚠","🚟","🚃","🚋","🚞",
      "🚝","🚄","🚅","🚈","🚂","🚆","🚇","🚊","🚉","✈️","🛫","🛬","🛩️","💺","🛰️","🚀",
      "🛸","🚁","🛶","⛵","🚤","🛥️","🛳️","⛴️","🚢","⚓","🪝","⛽","🚧","🚦","🚥","🗺️",
      "🗿","🗽","🗼","🏰","🏯","🏟️","🎡","🎢","🎠","⛲","⛱️","🏖️","🏝️","🏜️","🌋","⛰️",
      "🏔️","🗻","🏕️","⛺","🏠","🏡","🏘️","🏚️","🏗️","🏭","🏢","🏬","🏣","🏤","🏥","🏦",
      "🏨","🏪","🏫","🏩","💒","🏛️","⛪","🕌","🕍","🛕","🌁","🌃","🏙️","🌄","🌅","🌆"
    ]
  },
  {
    key: "objects",
    label: "Objects",
    glyph: "💡",
    emoji: [
      "⌚","📱","💻","⌨️","🖥️","🖨️","🖱️","💽","💾","💿","📀","📼","📷","📸","📹","🎥",
      "📞","☎️","📟","📠","📺","📻","🎙️","⏱️","⏲️","⏰","🕰️","⌛","⏳","📡","🔋","🔌",
      "💡","🔦","🕯️","🪔","🧯","🛢️","💸","💵","💴","💶","💷","🪙","💰","💳","💎","⚖️",
      "🪜","🧰","🪛","🔧","🔨","⚒️","🛠️","⛏️","🪚","🔩","⚙️","🧱","⛓️","🧲","🔫","💣",
      "🧨","🪓","🔪","🗡️","⚔️","🛡️","🚬","⚰️","🪦","⚱️","🏺","🔮","📿","🧿","💈","⚗️",
      "🔭","🔬","🕳️","🩹","🩺","💊","💉","🩸","🧬","🦠","🧫","🧪","🌡️","🧹","🧺","🧻",
      "🚽","🚰","🚿","🛁","🛀","🧼","🪥","🪒","🧽","🪣","🧴","🛎️","🔑","🗝️","🚪","🪑",
      "🛋️","🛏️","🛌","🧸","🖼️","🛍️","🛒","🎁","🎈","🎏","🎀","🪄","🪅","🎊","🎉","🎎"
    ]
  },
  {
    key: "symbols",
    label: "Symbols",
    glyph: "❤️",
    emoji: [
      "❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","💔","❣️","💕","💞","💓","💗","💖",
      "💘","💝","💟","☮️","✝️","☪️","🕉️","☸️","✡️","🔯","🕎","☯️","☦️","🛐","⛎","♈",
      "♉","♊","♋","♌","♍","♎","♏","♐","♑","♒","♓","🆔","⚛️","🉑","☢️","☣️",
      "📴","📳","🈶","🈚","🈸","🈺","🈷️","✴️","🆚","💮","🉐","㊙️","㊗️","🈴","🈵","🈹",
      "🈲","🅰️","🅱️","🆎","🆑","🅾️","🆘","❌","⭕","🛑","⛔","📛","🚫","💯","💢","♨️",
      "🚷","🚯","🚳","🚱","🔞","📵","❗","❕","❓","❔","‼️","⁉️","🔅","🔆","〽️","⚠️",
      "🔱","⚜️","🔰","♻️","✅","🈯","💹","❇️","✳️","❎","🌐","💠","Ⓜ️","🌀","💤","🏧"
    ]
  },
  {
    key: "flags",
    label: "Flags",
    glyph: "🏁",
    emoji: [
      "🏁","🚩","🎌","🏴","🏳️","🏳️‍🌈","🏳️‍⚧️","🏴‍☠️","🇷🇺","🇺🇦","🇧🇾","🇰🇿","🇺🇸","🇬🇧","🇩🇪","🇫🇷",
      "🇮🇹","🇪🇸","🇵🇹","🇳🇱","🇧🇪","🇨🇭","🇦🇹","🇸🇪","🇳🇴","🇩🇰","🇫🇮","🇵🇱","🇨🇿","🇸🇰","🇭🇺","🇷🇴",
      "🇬🇷","🇹🇷","🇬🇪","🇦🇲","🇦🇿","🇮🇱","🇦🇪","🇸🇦","🇪🇬","🇿🇦","🇮🇳","🇨🇳","🇯🇵","🇰🇷","🇹🇭","🇻🇳",
      "🇮🇩","🇸🇬","🇦🇺","🇳🇿","🇨🇦","🇧🇷","🇦🇷","🇲🇽","🇨🇱","🇨🇴","🇵🇪","🇨🇺"
    ]
  }
];

const RECENT_STICKERS = "gram:recent-stickers";

/** The last stickers sent from this browser — a per-device convenience, so storage may be absent. */
function readRecentStickers(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_STICKERS) ?? "[]");
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

function rememberSticker(slug: string) {
  try {
    localStorage.setItem(RECENT_STICKERS, JSON.stringify([slug, ...readRecentStickers().filter((item) => item !== slug)].slice(0, 8)));
  } catch {
    // Private mode or blocked storage: the shelf just has no "recent" row.
  }
}

function StickerChoice({ item, onPick }: { item: GiftModel; onPick: (slug: string) => void }) {
  return (
    <button type="button" className="sticker-choice" onClick={() => onPick(item.slug)} title={item.name} aria-label={item.name}>
      <GiftImage {...giftArtProps(item)} size={64} bare rounded="rounded-none" animate="hover" />
    </button>
  );
}

/**
 * The sticker shelf: every gift design as an animated sticker, with the ones sent lately first —
 * the reference's sticker tab, drawn from the art the app already has.
 */
function StickerShelf({ onPick }: { onPick: (slug: string) => void }) {
  const { t } = useLocale();
  const catalog = useQuery({ queryKey: ["gift-catalog", "stickers"], queryFn: () => api.giftCatalog(), staleTime: 10 * 60_000 });
  const [recent] = useState(readRecentStickers);
  const designs = catalog.data ?? [];
  const bySlug = new Map(designs.map((item) => [item.slug, item]));
  const lately = recent.map((slug) => bySlug.get(slug)).filter((item): item is GiftModel => Boolean(item));
  const pick = (slug: string) => {
    rememberSticker(slug);
    onPick(slug);
  };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
      {lately.length ? (
        <>
          <p className="sticker-shelf-label">{t("Recently used")}</p>
          <div className="sticker-shelf-grid">
            {lately.map((item) => (
              <StickerChoice key={`recent-${item.slug}`} item={item} onPick={pick} />
            ))}
          </div>
        </>
      ) : null}
      <p className="sticker-shelf-label">{t("GRAM gifts")}</p>
      {catalog.isLoading ? <p className="px-2 text-[13px] text-white/50">{t("Loading…")}</p> : null}
      <div className="sticker-shelf-grid">
        {designs.map((item) => (
          <StickerChoice key={item.slug} item={item} onPick={pick} />
        ))}
      </div>
    </div>
  );
}

function EmojiPickerPanel({ onPick, onSticker }: { onPick: (emoji: string) => void; onSticker?: (slug: string) => void }) {
  const { t } = useLocale();
  const [group, setGroup] = useState(GROUPS[0].key);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"emoji" | "stickers">("emoji");
  const active = GROUPS.find((item) => item.key === group) ?? GROUPS[0];
  const showStickers = mode === "stickers" && Boolean(onSticker);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex size-9 flex-none items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-white/10 hover:text-[var(--ink)] active:scale-95"
          aria-label="Emoji"
        >
          <Smile size={22} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={10}
          collisionPadding={8}
          className="z-[120] flex h-[420px] w-[min(374px,calc(100vw-1rem))] flex-col overflow-hidden rounded-[20px] border border-white/5 shadow-[0_18px_50px_rgba(0,0,0,.55)]"
          style={{ background: "rgba(33,33,33,.75)", backdropFilter: "blur(24px) saturate(1.4)" }}
        >
          {onSticker ? (
            <div className="picker-modes" role="tablist" aria-label={t("Emoji")}>
              <button type="button" role="tab" aria-selected={!showStickers} onClick={() => setMode("emoji")}>
                {t("Emoji")}
              </button>
              <button type="button" role="tab" aria-selected={showStickers} onClick={() => setMode("stickers")}>
                {t("Chat stickers")}
              </button>
            </div>
          ) : null}
          {showStickers && onSticker ? (
            <StickerShelf
              onPick={(slug) => {
                onSticker(slug);
                setOpen(false);
              }}
            />
          ) : (
          <>
          <div
            role="tablist"
            aria-label="Emoji categories"
            className="flex flex-none items-center gap-0.5 overflow-x-auto border-b border-white/[0.06] px-1.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {GROUPS.map((item) => (
              <button
                key={item.key}
                role="tab"
                aria-selected={item.key === group}
                aria-label={item.label}
                title={item.label}
                onClick={() => setGroup(item.key)}
                className="grid size-9 flex-none place-items-center rounded-[12px] text-[19px] transition"
                style={item.key === group ? { background: "rgba(255,255,255,.12)" } : undefined}
              >
                {item.glyph}
              </button>
            ))}
          </div>
          <p className="m-0 flex-none px-3 pt-2 text-[12px] font-semibold uppercase tracking-[.06em] text-white/45">
            {active.label}
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
            <div className="grid grid-cols-8 gap-0.5">
              {active.emoji.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onPick(emoji)}
                  aria-label={emoji}
                  className="grid aspect-square place-items-center rounded-[10px] text-[24px] leading-none transition hover:bg-white/10 active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
          </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * Memoised: it sits inside the composer, so without this it re-rendered — Radix root, portal
 * presence and all — on every single keystroke. The caller passes a stable `onPick`.
 */
export const EmojiPicker = memo(EmojiPickerPanel);

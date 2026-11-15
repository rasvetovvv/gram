"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "@/lib/i18n";

/**
 * Send effects, as in the reference: hold the send button (or right-click it) and pick one, and
 * the message lands with a burst of its emoji over the bubble. It plays once when the message
 * first arrives — for the sender and for whoever has the chat open — and again on a tap of the
 * little emoji beside the time.
 */
export const MESSAGE_EFFECTS = [
  { slug: "fire", glyph: "🔥", label: "Fire" },
  { slug: "like", glyph: "👍", label: "Like" },
  { slug: "heart", glyph: "❤️", label: "Heart" },
  { slug: "party", glyph: "🎉", label: "Party" },
  { slug: "poop", glyph: "💩", label: "Poop" },
  { slug: "dislike", glyph: "👎", label: "Dislike" }
] as const;

const GLYPH: Record<string, string> = Object.fromEntries(MESSAGE_EFFECTS.map((effect) => [effect.slug, effect.glyph]));

/** Where each flying bit goes: fixed, so every burst of one effect looks alike and renders purely. */
const BITS = Array.from({ length: 16 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2 + (index % 3) * 0.21;
  const distance = 70 + ((index * 37) % 60);
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance - 30,
    delay: (index % 5) * 0.04,
    scale: 0.55 + ((index * 13) % 5) * 0.12,
    rotate: ((index * 47) % 90) - 45
  };
});

/** Effects that already played in this tab, so a refetch or a re-render does not replay them. */
const played = new Set<string>();
const FRESH_MS = 20_000;

function Burst({ glyph, at, onDone }: { glyph: string; at: { x: number; y: number }; onDone: () => void }) {
  // Held in a ref: the parent re-renders while the burst plays, and a new callback must not
  // restart the clock that takes the burst down.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  useEffect(() => {
    const timer = setTimeout(() => done.current(), 1800);
    return () => clearTimeout(timer);
  }, []);
  // Plain CSS keyframes: each bit carries its own flight in custom properties.
  return createPortal(
    <div className="effect-burst" style={{ left: at.x, top: at.y }} aria-hidden>
      <span className="effect-burst-main">{glyph}</span>
      {BITS.map((bit, index) => (
        <span
          key={index}
          className="effect-burst-bit"
          style={
            {
              "--x": `${bit.x.toFixed(1)}px`,
              "--y": `${bit.y.toFixed(1)}px`,
              "--r": `${bit.rotate}deg`,
              "--s": bit.scale,
              animationDelay: `${(0.08 + bit.delay).toFixed(2)}s`
            } as CSSProperties
          }
        >
          {glyph}
        </span>
      ))}
    </div>,
    document.body
  );
}

/**
 * The effect's emoji beside a message's time. Plays the burst over the bubble when the message is
 * new, and again when tapped.
 */
export function EffectChip({ messageId, effect, createdAt }: { messageId: string; effect: string; createdAt: string }) {
  const { t } = useLocale();
  const reduceMotion = useReducedMotion();
  const chip = useRef<HTMLButtonElement | null>(null);
  const [burst, setBurst] = useState<{ x: number; y: number; key: number } | null>(null);
  const glyph = GLYPH[effect];

  const play = () => {
    if (reduceMotion || !chip.current) return;
    const bubble = chip.current.closest(".msg-bubble") ?? chip.current;
    const box = bubble.getBoundingClientRect();
    setBurst({ x: box.left + box.width / 2, y: box.top + box.height / 2, key: Date.now() });
  };
  const playRef = useRef(play);
  useEffect(() => {
    playRef.current = play;
  });

  useEffect(() => {
    if (!glyph || played.has(messageId) || messageId.startsWith("pending-")) return undefined;
    if (Date.now() - new Date(createdAt).getTime() > FRESH_MS) return undefined;
    played.add(messageId);
    // After layout, so the bubble has its place in the thread when the burst is aimed at it.
    const timer = setTimeout(() => playRef.current(), 120);
    return () => clearTimeout(timer);
  }, [messageId, createdAt, glyph]);

  if (!glyph) return null;
  return (
    <>
      <button
        ref={chip}
        type="button"
        className="effect-chip"
        onClick={(event) => {
          event.stopPropagation();
          play();
        }}
        aria-label={t("Replay effect")}
        title={t("Replay effect")}
      >
        {glyph}
      </button>
      {burst ? <Burst key={burst.key} glyph={glyph} at={burst} onDone={() => setBurst(null)} /> : null}
    </>
  );
}

/** The row of effects that opens over the send button. */
export function EffectPicker({ onPick, onClose }: { onPick: (slug: string) => void; onClose: () => void }) {
  const { t } = useLocale();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <button type="button" className="effect-picker-scrim" aria-label={t("Close")} onClick={onClose} />
      <motion.div
        className="effect-picker"
        role="menu"
        aria-label={t("Send with effect")}
        initial={{ opacity: 0, y: 10, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 28 }}
      >
        <span className="effect-picker-title">{t("Send with effect")}</span>
        <span className="flex gap-1">
          {MESSAGE_EFFECTS.map((effect, index) => (
            <motion.button
              key={effect.slug}
              type="button"
              role="menuitem"
              className="effect-picker-item"
              title={t(effect.label)}
              aria-label={t(effect.label)}
              onClick={() => onPick(effect.slug)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.03 }}
            >
              {effect.glyph}
            </motion.button>
          ))}
        </span>
      </motion.div>
    </>
  );
}

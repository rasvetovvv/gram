"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";

/**
 * A profile's own weather: a live background behind the page and a trail that follows a
 * visitor's pointer, the two decorations the reference sells alongside the name's lettering.
 *
 * Everything is DOM and CSS rather than a canvas. A few dozen absolutely placed elements, each
 * animating only `transform` and `opacity`, stay on the compositor, cost nothing to lay out and
 * pause on their own when the tab is hidden. Each particle gets its place, size, speed and
 * phase from a seeded generator, so the same profile always looks the same and a server render
 * matches the client's. Reduced motion turns both off entirely.
 */

export type ProfileEffectSlug =
  | "none"
  | "snow"
  | "rain"
  | "stars"
  | "fireflies"
  | "embers"
  | "sakura"
  | "hearts"
  | "confetti"
  | "bubbles"
  | "aurora"
  | "ripple"
  | "sweep"
  | "sparkle"
  | "blueprint";
export type ProfileTrailSlug = "none" | "petals" | "hearts" | "sparks" | "confetti" | "snow" | "bubbles" | "stars";

export const PROFILE_EFFECTS: { slug: ProfileEffectSlug; label: string }[] = [
  { slug: "none", label: "None" },
  { slug: "snow", label: "Snow" },
  { slug: "rain", label: "Storm" },
  { slug: "stars", label: "Starry sky" },
  { slug: "fireflies", label: "Fireflies" },
  { slug: "embers", label: "Embers" },
  { slug: "sakura", label: "Sakura" },
  { slug: "hearts", label: "Hearts" },
  { slug: "confetti", label: "Confetti" },
  { slug: "bubbles", label: "Bubbles" },
  { slug: "aurora", label: "Aurora" },
  // The GRAM app's backgrounds.
  { slug: "ripple", label: "Ripple" },
  { slug: "sweep", label: "Light sweep" },
  { slug: "sparkle", label: "Sparkles" },
  { slug: "blueprint", label: "Blueprint" }
];

export const PROFILE_TRAILS: { slug: ProfileTrailSlug; label: string }[] = [
  { slug: "none", label: "None" },
  { slug: "petals", label: "Petals" },
  { slug: "hearts", label: "Hearts" },
  { slug: "sparks", label: "Sparks" },
  { slug: "confetti", label: "Confetti" },
  { slug: "snow", label: "Snowflakes" },
  { slug: "bubbles", label: "Bubbles" },
  { slug: "stars", label: "Stars" }
];

const EFFECT_SET = new Set<string>(PROFILE_EFFECTS.map((item) => item.slug));
const TRAIL_SET = new Set<string>(PROFILE_TRAILS.map((item) => item.slug));

export function profileEffect(slug?: string | null): ProfileEffectSlug {
  return slug && EFFECT_SET.has(slug) ? (slug as ProfileEffectSlug) : "none";
}
export function profileTrail(slug?: string | null): ProfileTrailSlug {
  return slug && TRAIL_SET.has(slug) ? (slug as ProfileTrailSlug) : "none";
}

/** mulberry32: tiny, fast, and the same sequence for the same seed everywhere. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string) {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

const CONFETTI = ["#ff5f6d", "#ffc94b", "#6ef3a5", "#5fb8ff", "#a77bff", "#ff6fd8", "#ffffff"];
const PETALS = ["#ffd1e4", "#ffb7d2", "#ff9cc2", "#ffe3ee"];

type Particle = { key: number; style: CSSProperties; variant?: string };

/** How many of each, and how each one is placed and timed. */
function particlesFor(kind: ProfileEffectSlug, dense: boolean): Particle[] {
  const random = seeded(hash(kind));
  const between = (min: number, max: number) => min + random() * (max - min);
  const scale = dense ? 1 : 0.45;
  const make = (count: number, build: (index: number) => Particle) =>
    Array.from({ length: Math.max(3, Math.round(count * scale)) }, (_, index) => build(index));

  switch (kind) {
    case "snow":
      return make(56, (key) => {
        const size = between(3, 9);
        return {
          key,
          variant: size > 7 ? "flake" : "dot",
          style: {
            left: `${between(0, 100)}%`,
            width: size > 7 ? size * 1.9 : size,
            height: size > 7 ? size * 1.9 : size,
            opacity: between(0.45, 0.95),
            "--drift": `${between(-36, 36)}px`,
            animationDuration: `${between(7, 15)}s`,
            animationDelay: `${-between(0, 15)}s`
          } as CSSProperties
        };
      });
    case "rain":
      return make(64, (key) => ({
        key,
        style: {
          left: `${between(-10, 105)}%`,
          height: between(16, 34),
          opacity: between(0.35, 0.8),
          animationDuration: `${between(0.65, 1.15)}s`,
          animationDelay: `${-between(0, 1.2)}s`
        } as CSSProperties
      }));
    case "stars":
      return make(46, (key) => {
        const size = between(1.5, 3.6);
        return {
          key,
          style: {
            left: `${between(0, 100)}%`,
            top: `${between(0, 100)}%`,
            width: size,
            height: size,
            animationDuration: `${between(2.2, 5)}s`,
            animationDelay: `${-between(0, 5)}s`
          } as CSSProperties
        };
      });
    case "fireflies":
      return make(22, (key) => ({
        key,
        style: {
          left: `${between(4, 96)}%`,
          top: `${between(20, 96)}%`,
          "--dx": `${between(-60, 60)}px`,
          "--dy": `${between(-70, 30)}px`,
          animationDuration: `${between(6, 11)}s, ${between(1.8, 3.4)}s`,
          animationDelay: `${-between(0, 11)}s, ${-between(0, 3)}s`
        } as CSSProperties
      }));
    case "embers":
      return make(40, (key) => {
        const size = between(2, 5);
        return {
          key,
          style: {
            left: `${between(0, 100)}%`,
            width: size,
            height: size,
            "--drift": `${between(-50, 50)}px`,
            animationDuration: `${between(4.5, 9)}s`,
            animationDelay: `${-between(0, 9)}s`
          } as CSSProperties
        };
      });
    case "sakura":
      return make(28, (key) => {
        const size = between(9, 16);
        return {
          key,
          style: {
            left: `${between(-5, 100)}%`,
            width: size,
            height: size * 0.72,
            background: PETALS[key % PETALS.length],
            "--drift": `${between(40, 140)}px`,
            "--spin": `${between(240, 720) * (key % 2 ? 1 : -1)}deg`,
            animationDuration: `${between(8, 14)}s`,
            animationDelay: `${-between(0, 14)}s`
          } as CSSProperties
        };
      });
    case "hearts":
      return make(22, (key) => {
        const size = between(10, 22);
        return {
          key,
          style: {
            left: `${between(0, 96)}%`,
            width: size,
            height: size,
            opacity: between(0.5, 0.9),
            "--drift": `${between(-40, 40)}px`,
            animationDuration: `${between(7, 13)}s`,
            animationDelay: `${-between(0, 13)}s`
          } as CSSProperties
        };
      });
    case "confetti":
      return make(48, (key) => ({
        key,
        style: {
          left: `${between(0, 100)}%`,
          width: between(5, 9),
          height: between(9, 14),
          background: CONFETTI[key % CONFETTI.length],
          "--drift": `${between(-60, 60)}px`,
          "--spin": `${between(360, 1080) * (key % 2 ? 1 : -1)}deg`,
          animationDuration: `${between(5, 10)}s`,
          animationDelay: `${-between(0, 10)}s`
        } as CSSProperties
      }));
    case "bubbles":
      return make(24, (key) => {
        const size = between(10, 34);
        return {
          key,
          style: {
            left: `${between(0, 96)}%`,
            width: size,
            height: size,
            "--drift": `${between(-30, 30)}px`,
            animationDuration: `${between(7, 14)}s`,
            animationDelay: `${-between(0, 14)}s`
          } as CSSProperties
        };
      });
    case "aurora":
      return [0, 1, 2].map((key) => ({
        key,
        variant: String(key),
        style: { animationDelay: `${-key * 4}s` } as CSSProperties
      }));
    case "ripple":
      // Rings spreading from a few points, like rain on still water.
      return make(10, (key) => ({
        key,
        style: {
          left: `${between(8, 92)}%`,
          top: `${between(10, 90)}%`,
          animationDuration: `${between(4.5, 7)}s`,
          animationDelay: `${-between(0, 7)}s`
        } as CSSProperties
      }));
    case "sweep":
      return [0].map((key) => ({ key, style: {} as CSSProperties }));
    case "sparkle":
      return make(34, (key) => {
        const size = between(6, 13);
        return {
          key,
          style: {
            left: `${between(0, 100)}%`,
            width: size,
            height: size,
            "--drift": `${between(-30, 30)}px`,
            animationDuration: `${between(6, 11)}s, ${between(1.4, 2.6)}s`,
            animationDelay: `${-between(0, 11)}s, ${-between(0, 2.6)}s`
          } as CSSProperties
        };
      });
    case "blueprint":
      return [0].map((key) => ({ key, style: {} as CSSProperties }));
    default:
      return [];
  }
}

/**
 * The live background: a layer as tall as the screen that stays put while the page scrolls
 * under it, so the weather is always where the visitor is looking.
 *
 * `dense` is the full page; the editor's previews pass `false` for a lighter sky in a small tile.
 */
export function AmbientEffect({
  kind,
  dense = true,
  className = "profile-ambient"
}: {
  kind?: string | null;
  dense?: boolean;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const effect = profileEffect(kind);
  const particles = useMemo(() => particlesFor(effect, dense), [effect, dense]);
  if (effect === "none" || reduceMotion) return null;
  return (
    <div className={className} aria-hidden>
      <div className="ambient-fx" data-kind={effect}>
        {effect === "rain" ? (
          <>
            <i className="fx-cloud" data-n="0" />
            <i className="fx-cloud" data-n="1" />
            <i className="fx-flash" />
          </>
        ) : null}
        {effect === "stars" ? (
          <>
            <i className="fx-shoot" data-n="0" />
            <i className="fx-shoot" data-n="1" />
          </>
        ) : null}
        {particles.map((particle) => (
          <i key={particle.key} className="fx-p" data-v={particle.variant} style={particle.style} />
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------------------------- *
 * The pointer trail
 * -------------------------------------------------------------------------------------------- */

type TrailMotion = {
  /** Keyframes for one particle, given its random spread. */
  frames: (spread: { dx: number; dy: number; spin: number; size: number }) => Keyframe[];
  duration: [number, number];
  size: [number, number];
  /** Pixels the pointer must travel before the next particle: sparser trails read calmer. */
  every: number;
  colors?: string[];
};

const TRAILS: Record<Exclude<ProfileTrailSlug, "none">, TrailMotion> = {
  petals: {
    frames: ({ dx, spin }) => [
      { transform: "translate(-50%, -50%) rotate(0deg) scale(1)", opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + 70px)) rotate(${spin}deg) scale(0.7)`, opacity: 0 }
    ],
    duration: [900, 1400],
    size: [9, 14],
    every: 16,
    colors: PETALS
  },
  hearts: {
    frames: ({ dx }) => [
      { transform: "translate(-50%, -50%) scale(0.4)", opacity: 0 },
      { transform: "translate(-50%, -50%) scale(1.1)", opacity: 1, offset: 0.2 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% - 56px)) scale(0.8)`, opacity: 0 }
    ],
    duration: [800, 1200],
    size: [12, 20],
    every: 22,
    colors: ["#ff4d79", "#ff7aa2", "#ff2e63", "#ff9ebd"]
  },
  sparks: {
    frames: ({ dx, dy, spin }) => [
      { transform: "translate(-50%, -50%) scale(1) rotate(0deg)", opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0) rotate(${spin}deg)`, opacity: 0 }
    ],
    duration: [450, 750],
    size: [8, 14],
    every: 10,
    colors: ["#fff6c4", "#ffd24b", "#ffffff", "#9fd4ff"]
  },
  confetti: {
    frames: ({ dx, spin }) => [
      { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% - 24px)) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.3 },
      { transform: `translate(calc(-50% + ${dx * 1.4}px), calc(-50% + 80px)) rotate(${spin}deg)`, opacity: 0 }
    ],
    duration: [900, 1300],
    size: [6, 10],
    every: 12,
    colors: CONFETTI
  },
  snow: {
    frames: ({ dx, spin }) => [
      { transform: "translate(-50%, -50%) rotate(0deg) scale(1)", opacity: 0.95 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + 60px)) rotate(${spin}deg) scale(0.6)`, opacity: 0 }
    ],
    duration: [1000, 1500],
    size: [10, 16],
    every: 18
  },
  bubbles: {
    frames: ({ dx }) => [
      { transform: "translate(-50%, -50%) scale(0.3)", opacity: 0 },
      { transform: "translate(-50%, -50%) scale(1)", opacity: 0.9, offset: 0.25 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% - 60px)) scale(1.15)`, opacity: 0 }
    ],
    duration: [900, 1400],
    size: [10, 22],
    every: 20
  },
  stars: {
    frames: ({ dx, dy, spin }) => [
      { transform: "translate(-50%, -50%) scale(0.2) rotate(0deg)", opacity: 0 },
      { transform: "translate(-50%, -50%) scale(1.1) rotate(20deg)", opacity: 1, offset: 0.25 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${Math.abs(dy) + 30}px)) scale(0.3) rotate(${spin}deg)`, opacity: 0 }
    ],
    duration: [800, 1200],
    size: [10, 16],
    every: 16,
    colors: ["#ffd24b", "#ffe89c", "#fff6c4"]
  }
};

const MAX_ALIVE = 48;

/**
 * The trail a visitor's pointer leaves on this profile.
 *
 * One fixed layer over the page, and particles appended to it as the pointer travels — spaced by
 * distance, not by event count, so a fast flick does not dump a hundred elements at once. Each
 * particle runs one Web Animation and removes itself; at most a few dozen exist at a time.
 * Touch counts too: a finger dragging over the page leaves the same trail.
 */
/** Nothing to subscribe to: the value only differs between the server and the browser. */
const subscribeNothing = () => () => undefined;

export function CursorTrail({ kind }: { kind?: string | null }) {
  const reduceMotion = useReducedMotion();
  const trail = profileTrail(kind);
  const layer = useRef<HTMLDivElement>(null);
  // The layer lives in <body>, outside the page column: wide windows scale that column (CSS
  // zoom), and a fixed layer inside it multiplied the pointer's coordinates, so the trail drew
  // away from the cursor. Pointer coordinates and this layer now share the same unscaled space.
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);

  useEffect(() => {
    if (trail === "none" || reduceMotion || !mounted) return;
    const host = layer.current;
    if (!host) return;
    const motion = TRAILS[trail];
    let last: { x: number; y: number } | null = null;
    let alive = 0;
    const random = Math.random;

    const spawn = (x: number, y: number) => {
      if (alive >= MAX_ALIVE) return;
      const size = motion.size[0] + random() * (motion.size[1] - motion.size[0]);
      const node = document.createElement("i");
      node.className = "trail-p";
      node.dataset.k = trail;
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      node.style.width = `${size}px`;
      node.style.height = `${trail === "petals" ? size * 0.72 : trail === "confetti" ? size * 1.5 : size}px`;
      if (motion.colors) node.style.setProperty("--c", motion.colors[Math.floor(random() * motion.colors.length)]);
      host.appendChild(node);
      alive += 1;
      const spread = {
        dx: (random() - 0.5) * 60,
        dy: (random() - 0.5) * 60,
        spin: (random() - 0.5) * 540,
        size
      };
      const duration = motion.duration[0] + random() * (motion.duration[1] - motion.duration[0]);
      const animation = node.animate(motion.frames(spread), { duration, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
      animation.onfinish = () => {
        node.remove();
        alive -= 1;
      };
    };

    const onMove = (event: PointerEvent) => {
      const point = { x: event.clientX, y: event.clientY };
      if (!last) {
        last = point;
        return;
      }
      const distance = Math.hypot(point.x - last.x, point.y - last.y);
      if (distance < motion.every) return;
      // Fill a long jump with a few particles along the way, so a fast stroke still draws a line.
      const steps = Math.min(4, Math.floor(distance / motion.every));
      for (let step = 1; step <= steps; step += 1) {
        spawn(last.x + ((point.x - last.x) * step) / steps, last.y + ((point.y - last.y) * step) / steps);
      }
      last = point;
    };
    const onLeave = () => {
      last = null;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      host.replaceChildren();
    };
  }, [trail, reduceMotion, mounted]);

  if (trail === "none" || reduceMotion || !mounted) return null;
  return createPortal(<div ref={layer} className="trail-layer" aria-hidden />, document.body);
}

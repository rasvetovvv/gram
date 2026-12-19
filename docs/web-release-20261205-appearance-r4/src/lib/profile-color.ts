import type { CSSProperties } from "react";

/**
 * Profile colour schemes: one source of truth for names, accents and identity surfaces.
 *
 * The reference renders a themed name as a two-stop horizontal gradient clipped to the
 * glyphs, plus an 18px glow tinted with the closing stop at 40% alpha. `default` stays
 * plain white so an unthemed profile is never accidentally tinted.
 */
export type ProfileTheme = {
  slug: string;
  label: string;
  /** Gradient start, used for the left edge of a themed name. */
  from: string;
  /** Gradient end; also drives the glow and any flat accent use. */
  to: string;
  /** Flat accent colour for icons, rings and small marks. */
  accent: string;
  /** Text colour that reads on top of `accent`. */
  onAccent: string;
  /** Softer fill for large surfaces such as the collectible-username card. */
  soft: string;
};

const DEFAULT_THEME: ProfileTheme = {
  slug: "default",
  label: "Default",
  from: "#ffffff",
  to: "#ffffff",
  accent: "#e7e9ea",
  onAccent: "#000000",
  soft: "#8b8f98"
};

const THEMES: ProfileTheme[] = [
  DEFAULT_THEME,
  { slug: "platinum", label: "Platinum", from: "#d1d5db", to: "#a1a7b3", accent: "#a1a7b3", onAccent: "#16171c", soft: "#a1a7b3" },
  { slug: "champagne", label: "Champagne", from: "#f0e2be", to: "#d8c9a3", accent: "#d8c9a3", onAccent: "#211c10", soft: "#d8c9a3" },
  { slug: "ice_blue", label: "Ice Blue", from: "#9fd4ff", to: "#4aa8ff", accent: "#4aa8ff", onAccent: "#06192b", soft: "#4aa8ff" },
  { slug: "blue", label: "Blue", from: "#8fa2ff", to: "#4a63ff", accent: "#4a63ff", onAccent: "#070b26", soft: "#4a63ff" },
  { slug: "violet", label: "Violet", from: "#d3c2ff", to: "#a984ff", accent: "#a984ff", onAccent: "#150c2b", soft: "#a984ff" },
  { slug: "cyan", label: "Cyan", from: "#8ce8db", to: "#33ccb8", accent: "#33ccb8", onAccent: "#06231f", soft: "#33ccb8" },
  { slug: "emerald", label: "Emerald", from: "#a7ebb5", to: "#5fd97a", accent: "#5fd97a", onAccent: "#062312", soft: "#5fd97a" },
  { slug: "pink", label: "Pink", from: "#ff9dcb", to: "#ff58a6", accent: "#ff58a6", onAccent: "#2a0718", soft: "#ff58a6" },
  { slug: "orange", label: "Orange", from: "#ffc184", to: "#ff9430", accent: "#ff9430", onAccent: "#2a1405", soft: "#ff9430" },
  { slug: "gold", label: "Gold", from: "#ffe89c", to: "#ffd24b", accent: "#ffd24b", onAccent: "#2a1f05", soft: "#ffd24b" },
  { slug: "red", label: "Red", from: "#ff97a3", to: "#ff5468", accent: "#ff5468", onAccent: "#2a070c", soft: "#ff5468" }
];

const BY_SLUG = new Map(THEMES.map((theme) => [theme.slug, theme]));

export const PROFILE_THEMES = THEMES;

export function profileTheme(slug?: string | null): ProfileTheme {
  return BY_SLUG.get((slug ?? "").trim().toLowerCase()) ?? DEFAULT_THEME;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Readable ink on top of a colour: dark text on light fills, white on dark ones. */
function inkOn(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111114" : "#ffffff";
}

/**
 * The page theme of a profile: custom colours picked in the GRAM app when both are set,
 * otherwise the palette. Only the profile page uses it; names elsewhere follow the palette.
 */
export function ownTheme(profile: { profile_color?: string | null; theme_from?: string | null; theme_to?: string | null }): ProfileTheme {
  const from = profile.theme_from ?? "";
  const to = profile.theme_to ?? "";
  if (HEX_COLOR.test(from) && HEX_COLOR.test(to)) {
    return { slug: "custom", label: "Custom", from, to, accent: to, onAccent: inkOn(to), soft: to };
  }
  return profileTheme(profile.profile_color);
}

/** Flat name colour, for compact rows where a gradient would not survive truncation. */
export function nameColor(slug?: string | null): string | undefined {
  const theme = profileTheme(slug);
  return theme.slug === "default" ? undefined : theme.accent;
}

/** Gradient + glow treatment the reference applies to a themed display name. */
export function nameStyle(slug?: string | null): CSSProperties | undefined {
  const theme = profileTheme(slug);
  if (theme.slug === "default") return undefined;
  return {
    backgroundImage: `linear-gradient(to right, ${theme.from}, ${theme.to})`,
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
    color: "transparent",
    textShadow: `0 0 18px ${theme.to}66`
  };
}

/** Gradient stops as a CSS value, for rings and dividers that echo the name treatment. */
export function themeGradient(slug?: string | null): string {
  const theme = profileTheme(slug);
  return `linear-gradient(to right, ${theme.from}, ${theme.to})`;
}

/**
 * Colour for the anonymous +888 number shown under the username. The number is plain text — no
 * background pill — so a themed profile tints the digits with the theme's gradient (clipped to
 * the glyphs) and adds a soft glow, while a default profile stays a neutral muted colour.
 */
export function numberDigitStyle(slug?: string | null): CSSProperties {
  const theme = profileTheme(slug);
  if (theme.slug === "default") {
    return { color: "var(--muted)" };
  }
  return {
    backgroundImage: `linear-gradient(to right, ${theme.from}, ${theme.to})`,
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
    color: "transparent",
    // Consumed by the .number-badge glow keyframes; currentColor is transparent here because
    // the digits are a clipped gradient, so the glow needs its own colour.
    ["--number-glow" as string]: theme.to,
    filter: `drop-shadow(0 0 8px ${theme.to}66)`
  } as CSSProperties;
}

/* ------------------------------------------------------------------------------------------ *
 * Name lettering and effects (Premium)
 *
 * A name can carry its own face and its own light, on top of the colour scheme. The set is
 * closed and mirrored by the API (`NameFont` / `NameEffect`), so a stored value always names a
 * face the client ships. Every face is open source (OFL) and self-hosted through fontsource;
 * the browser fetches a face only when a name on screen actually uses it.
 * ------------------------------------------------------------------------------------------ */

export type NameFontSlug =
  | "default"
  | "literata"
  | "comfortaa"
  | "pixel"
  | "unbounded"
  | "caveat"
  | "stalinist"
  | "wetpaint"
  | "onest"
  | "golos"
  | "geologica"
  | "manrope"
  | "montserrat_alt"
  | "cormorant"
  | "playfair"
  | "yeseva"
  | "russo"
  | "oswald"
  | "poiret"
  | "lobster"
  | "marck"
  | "bad_script";
export type NameEffectSlug = "none" | "glow" | "shimmer" | "flow" | "rainbow" | "gold" | "neon";

type NameFace = {
  slug: NameFontSlug;
  label: string;
  /** Inline lettering: family, weight and the optical corrections each face needs. */
  style: CSSProperties;
};

export const NAME_FONTS: NameFace[] = [
  { slug: "default", label: "Rubik", style: {} },
  {
    slug: "literata",
    label: "Literata",
    style: { fontFamily: '"Literata Variable", Georgia, serif', fontWeight: 650, letterSpacing: "-0.01em" }
  },
  {
    slug: "comfortaa",
    label: "Comfortaa",
    style: { fontFamily: '"Comfortaa Variable", "Rubik Variable", sans-serif', fontWeight: 700 }
  },
  {
    slug: "pixel",
    label: "Pixel",
    style: { fontFamily: '"Pixelify Sans Variable", "Rubik Variable", monospace', fontWeight: 600, letterSpacing: "0.01em" }
  },
  {
    slug: "unbounded",
    label: "Unbounded",
    style: { fontFamily: '"Unbounded Variable", "Rubik Variable", sans-serif', fontWeight: 700, letterSpacing: "-0.02em" }
  },
  {
    slug: "caveat",
    label: "Caveat",
    style: { fontFamily: '"Caveat Variable", cursive', fontWeight: 700, fontSize: "1.2em", lineHeight: 1 }
  },
  {
    slug: "stalinist",
    label: "Stalinist",
    style: { fontFamily: '"Stalinist One", "Rubik Variable", sans-serif', fontWeight: 400, fontSize: "0.8em", letterSpacing: "0.01em" }
  },
  {
    slug: "wetpaint",
    label: "Wet Paint",
    style: { fontFamily: '"Rubik Wet Paint", "Rubik Variable", sans-serif', fontWeight: 400 }
  },
  // The GRAM app's faces.
  { slug: "onest", label: "Onest", style: { fontFamily: '"Onest Variable", "Rubik Variable", sans-serif', fontWeight: 700 } },
  { slug: "golos", label: "Golos", style: { fontFamily: '"Golos Text Variable", "Rubik Variable", sans-serif', fontWeight: 700 } },
  { slug: "geologica", label: "Geologica", style: { fontFamily: '"Geologica Variable", "Rubik Variable", sans-serif', fontWeight: 700 } },
  { slug: "manrope", label: "Manrope", style: { fontFamily: '"Manrope Variable", "Rubik Variable", sans-serif', fontWeight: 800 } },
  { slug: "montserrat_alt", label: "Montserrat Alt", style: { fontFamily: '"Montserrat Alternates", "Rubik Variable", sans-serif', fontWeight: 700 } },
  { slug: "cormorant", label: "Cormorant", style: { fontFamily: '"Cormorant Garamond Variable", Georgia, serif', fontWeight: 700, fontSize: "1.08em" } },
  { slug: "playfair", label: "Playfair", style: { fontFamily: '"Playfair Display Variable", Georgia, serif', fontWeight: 700 } },
  { slug: "yeseva", label: "Yeseva One", style: { fontFamily: '"Yeseva One", Georgia, serif', fontWeight: 400 } },
  { slug: "russo", label: "Russo One", style: { fontFamily: '"Russo One", "Rubik Variable", sans-serif', fontWeight: 400 } },
  { slug: "oswald", label: "Oswald", style: { fontFamily: '"Oswald Variable", "Rubik Variable", sans-serif', fontWeight: 600, letterSpacing: "0.01em" } },
  { slug: "poiret", label: "Poiret One", style: { fontFamily: '"Poiret One", "Rubik Variable", sans-serif', fontWeight: 400 } },
  { slug: "lobster", label: "Lobster", style: { fontFamily: '"Lobster", cursive', fontWeight: 400 } },
  { slug: "marck", label: "Marck Script", style: { fontFamily: '"Marck Script", cursive', fontWeight: 400, fontSize: "1.1em" } },
  { slug: "bad_script", label: "Bad Script", style: { fontFamily: '"Bad Script", cursive', fontWeight: 400 } }
];

export const NAME_EFFECTS: { slug: NameEffectSlug; label: string }[] = [
  { slug: "none", label: "None" },
  { slug: "glow", label: "Glow" },
  { slug: "shimmer", label: "Shimmer" },
  { slug: "flow", label: "Flow" },
  { slug: "rainbow", label: "Rainbow" },
  { slug: "gold", label: "Gold" },
  { slug: "neon", label: "Neon" }
];

const EFFECT_SLUGS = new Set<string>(NAME_EFFECTS.map((effect) => effect.slug));

const FACE_BY_SLUG = new Map(NAME_FONTS.map((face) => [face.slug, face]));

export function nameFace(slug?: string | null): NameFace {
  return FACE_BY_SLUG.get((slug ?? "") as NameFontSlug) ?? NAME_FONTS[0];
}

export function nameEffect(slug?: string | null): NameEffectSlug {
  return slug && EFFECT_SLUGS.has(slug) ? (slug as NameEffectSlug) : "none";
}

export type NameStyled = {
  profile_color?: string | null;
  name_font?: string | null;
  name_effect?: string | null;
} | null | undefined;

/** The full spectrum, repeated so it can travel through a name without a seam. */
const RAINBOW =
  "linear-gradient(90deg, #ff5f6d, #ffb347, #fff275, #6ef3a5, #5fb8ff, #a77bff, #ff6fd8, #ff5f6d, #ffb347, #fff275)";

/** The highlight that sweeps across a shimmering name; layered over the name's own fill. */
const SHEEN = "linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.92) 50%, transparent 62%)";

/**
 * Everything a display name needs, inline: colour (flat or gradient), face, and effect.
 *
 * `gradient` is for the large names — the profile header, people cards — where the reference
 * clips the two-stop scheme to the glyphs. Compact rows keep a flat colour, which survives
 * truncation. Inline rather than classes so the twenty call sites only swap one `style` prop;
 * the global reduced-motion rule still stops the shimmer, because it is `!important`.
 */
export function nickStyle(user: NameStyled, options: { gradient?: boolean } = {}): CSSProperties | undefined {
  const theme = profileTheme(user?.profile_color);
  const face = nameFace(user?.name_font).style;
  const effect = nameEffect(user?.name_effect);
  const themed = theme.slug !== "default";
  const flat = themed ? theme.accent : undefined;
  const glowTint = themed ? theme.to : "rgba(255, 255, 255, 0.85)";
  const fill = themed && options.gradient
    ? `linear-gradient(to right, ${theme.from}, ${theme.to})`
    : `linear-gradient(${flat ?? "var(--ink)"}, ${flat ?? "var(--ink)"})`;

  const style: CSSProperties = { ...face };
  const clipped = {
    backgroundRepeat: "no-repeat",
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
    color: "transparent",
    WebkitTextFillColor: "transparent"
  } satisfies CSSProperties;

  // The palette pours through the letters: the scheme's two stops chasing each other.
  if (effect === "flow") {
    const from = themed ? theme.from : "#ffffff";
    const to = themed ? theme.to : "#8f7dff";
    Object.assign(style, clipped, {
      backgroundImage: `linear-gradient(90deg, ${from}, ${to}, ${from}, ${to}, ${from})`,
      backgroundSize: "300% 100%",
      animation: "nick-flow 5s linear infinite",
      filter: `drop-shadow(0 0 10px ${to}55)`
    } satisfies CSSProperties);
    return style;
  }
  if (effect === "rainbow") {
    Object.assign(style, clipped, {
      backgroundImage: RAINBOW,
      backgroundSize: "300% 100%",
      animation: "nick-flow 6s linear infinite",
      filter: "drop-shadow(0 0 10px rgba(255, 255, 255, 0.18))"
    } satisfies CSSProperties);
    return style;
  }
  // Gold leaf: a warm metallic ramp with the same sweep of light the shimmer uses.
  if (effect === "gold") {
    Object.assign(style, clipped, {
      backgroundImage: `${SHEEN}, linear-gradient(180deg, #fff6c4 0%, #ffd24b 38%, #c98a12 62%, #ffe89c 100%)`,
      backgroundSize: "240% 100%, 100% 100%",
      animation: "nick-sheen 3.4s cubic-bezier(0.45, 0, 0.2, 1) infinite",
      filter: "drop-shadow(0 0 8px rgba(255, 196, 64, 0.45)) drop-shadow(0 2px 0 rgba(90, 50, 0, 0.35))"
    } satisfies CSSProperties);
    return style;
  }
  // A neon tube: the colour as light, with the rare flicker of a sign that has seen some nights.
  if (effect === "neon") {
    const tube = themed ? theme.accent : "#7df9ff";
    Object.assign(style, {
      color: "#ffffff",
      textShadow: `0 0 2px #fff, 0 0 6px ${tube}, 0 0 14px ${tube}, 0 0 28px ${tube}cc, 0 0 44px ${tube}88`,
      animation: "nick-neon 4.5s linear infinite"
    } satisfies CSSProperties);
    return style;
  }

  if (effect === "shimmer") {
    Object.assign(style, {
      backgroundImage: `${SHEEN}, ${fill}`,
      backgroundSize: "240% 100%, 100% 100%",
      backgroundRepeat: "no-repeat",
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent",
      WebkitTextFillColor: "transparent",
      animation: "nick-sheen 3.8s cubic-bezier(0.45, 0, 0.2, 1) infinite",
      filter: `drop-shadow(0 0 10px ${themed ? `${theme.to}55` : "rgba(255,255,255,0.18)"})`
    } satisfies CSSProperties);
    return style;
  }

  if (themed && options.gradient) {
    Object.assign(style, {
      backgroundImage: fill,
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent"
    } satisfies CSSProperties);
  } else if (flat) {
    style.color = flat;
  }

  if (effect === "glow") {
    style.textShadow = `0 0 6px ${themed ? `${glowTint}cc` : glowTint}, 0 0 18px ${themed ? `${glowTint}77` : "rgba(255,255,255,0.35)"}`;
  } else if (themed && options.gradient) {
    style.textShadow = `0 0 18px ${theme.to}66`;
  }

  return Object.keys(style).length ? style : undefined;
}

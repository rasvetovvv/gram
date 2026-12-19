/**
 * How a profile card is drawn: the choices the reference groups under "profile view".
 *
 * Every set is closed and mirrored by the API (`ProfileLayout`, `ProfileIcons`, `ProfileTint`,
 * `LevelColor`, `AvatarRing` in `api/app/schemas.py`), so a stored value always names something
 * the client knows how to draw. The drawing itself lives in CSS (`globals.css`, "Profile looks"),
 * keyed off data attributes on the page — the page markup stays one tree for every look.
 */

export type ProfileLayoutSlug = "classic" | "card" | "centered" | "telegram" | "discord" | "steam";
export type ProfileIconsSlug = "color" | "accent" | "tinted" | "outline" | "mono" | "plain";
export type ProfileTintSlug = "none" | "strip" | "card";
export type LevelColorSlug =
  | "violet"
  | "white"
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "pink"
  | "gray"
  | "gold";
export type AvatarRingSlug =
  | "none" | "spin" | "rainbow" | "gold" | "neon" | "double" | "dashed" | "laurel"
  | "bezel" | "segments" | "comet" | "viewfinder" | "dotted" | "aurora" | "nitro" | "chrome" | "pixel_pulse";
export type ProfileDecorationSlug = "none" | "sakura_wreath" | "flame" | "storm" | "crown" | "orbit" | "hearts" | "cat_ears";
export type CardFrameSlug =
  | "none"
  | "baguette"
  | "vine"
  | "frost"
  | "circuit"
  | "pixel"
  | "neon"
  | "blueprint"
  | "gold"
  | "winter";
export type CardPatternSlug = "none" | "grid" | "dots" | "flow" | "aurora" | "plate";
export type NamePlateSlug = "none" | "line" | "plate" | "engraved";

export const CARD_FRAMES: { slug: CardFrameSlug; label: string }[] = [
  { slug: "none", label: "No frame" },
  { slug: "baguette", label: "Baguette" },
  { slug: "vine", label: "Vine" },
  { slug: "frost", label: "Frost" },
  { slug: "circuit", label: "Circuit" },
  { slug: "pixel", label: "Pixels" },
  { slug: "neon", label: "Neon" },
  { slug: "blueprint", label: "Blueprint" },
  { slug: "gold", label: "Gold" },
  { slug: "winter", label: "Winter" }
];

export const CARD_PATTERNS: { slug: CardPatternSlug; label: string }[] = [
  { slug: "none", label: "Plain" },
  { slug: "grid", label: "Grid" },
  { slug: "dots", label: "Dots" },
  { slug: "flow", label: "Flow" },
  { slug: "aurora", label: "Aurora" },
  { slug: "plate", label: "Slab" }
];

export const NAME_PLATES: { slug: NamePlateSlug; label: string }[] = [
  { slug: "none", label: "None" },
  { slug: "line", label: "Line" },
  { slug: "plate", label: "Plate" },
  { slug: "engraved", label: "Engraved" }
];

export const PROFILE_LAYOUTS: { slug: ProfileLayoutSlug; label: string; hint: string }[] = [
  { slug: "classic", label: "Classic", hint: "Cover on top, avatar on the left" },
  { slug: "card", label: "Unixgram", hint: "One card: cover behind, avatar in the middle" },
  { slug: "centered", label: "Centered", hint: "Avatar and name in the middle" },
  { slug: "telegram", label: "Telegram", hint: "A coloured header with the avatar in it" },
  { slug: "discord", label: "Discord", hint: "Banner, status dot and info in cards" },
  { slug: "steam", label: "Steam", hint: "Square avatar on a steel card" }
];

export const PROFILE_ICON_STYLES: { slug: ProfileIconsSlug; label: string }[] = [
  { slug: "color", label: "Colourful" },
  { slug: "accent", label: "Your colour" },
  { slug: "tinted", label: "Tinted" },
  { slug: "outline", label: "Outline" },
  { slug: "mono", label: "Monochrome" },
  { slug: "plain", label: "No tiles" }
];

export const PROFILE_TINTS: { slug: ProfileTintSlug; label: string }[] = [
  { slug: "none", label: "None" },
  { slug: "strip", label: "Band on top" },
  { slug: "card", label: "Whole card" }
];

/** The level shield's fill, as two stops. A dark fill turns the digit light on its own. */
export const LEVEL_COLORS: { slug: LevelColorSlug; from: string; to: string; ink: string }[] = [
  { slug: "violet", from: "#8f7dff", to: "#5b4bc9", ink: "#ffffff" },
  { slug: "white", from: "#ffffff", to: "#d9dbe3", ink: "#111114" },
  { slug: "red", from: "#ff7a7a", to: "#e0303f", ink: "#ffffff" },
  { slug: "orange", from: "#ffb15c", to: "#f2741a", ink: "#ffffff" },
  { slug: "yellow", from: "#ffe46b", to: "#f5c518", ink: "#2a2000" },
  { slug: "green", from: "#6ee69a", to: "#22a75a", ink: "#ffffff" },
  { slug: "teal", from: "#6fe3d7", to: "#1fa99a", ink: "#ffffff" },
  { slug: "blue", from: "#6fb6ff", to: "#2468e8", ink: "#ffffff" },
  { slug: "pink", from: "#ff8ac4", to: "#e2367f", ink: "#ffffff" },
  { slug: "gray", from: "#a3a7b2", to: "#5d616c", ink: "#ffffff" },
  { slug: "gold", from: "#fff1a8", to: "#d79a12", ink: "#2a1a00" }
];

export const AVATAR_RINGS: { slug: AvatarRingSlug; label: string }[] = [
  { slug: "none", label: "Classic" },
  { slug: "spin", label: "Orbit" },
  { slug: "rainbow", label: "Rainbow" },
  { slug: "gold", label: "Gold" },
  { slug: "neon", label: "Neon" },
  { slug: "double", label: "Double" },
  { slug: "dashed", label: "Dashed" },
  { slug: "laurel", label: "Laurels" },
  // The GRAM app's frames.
  { slug: "bezel", label: "Bezel" },
  { slug: "segments", label: "Segments" },
  { slug: "comet", label: "Comet" },
  { slug: "viewfinder", label: "Viewfinder" },
  { slug: "dotted", label: "Dots" },
  { slug: "aurora", label: "Aurora" },
  { slug: "nitro", label: "Wave" },
  { slug: "chrome", label: "Chrome" },
  { slug: "pixel_pulse", label: "Pixel" }
];

/** What sits around the avatar, from the GRAM app's catalog. */
export const PROFILE_DECORATIONS: { slug: ProfileDecorationSlug; label: string }[] = [
  { slug: "none", label: "None" },
  { slug: "sakura_wreath", label: "Sakura wreath" },
  { slug: "flame", label: "Flame" },
  { slug: "storm", label: "Storm" },
  { slug: "crown", label: "Crown" },
  { slug: "orbit", label: "Orbit" },
  { slug: "hearts", label: "Hearts" },
  { slug: "cat_ears", label: "Cat ears" }
];

function pick<T extends { slug: string }>(list: T[], slug: string | null | undefined): T {
  return list.find((item) => item.slug === slug) ?? list[0];
}

export function profileLayout(slug?: string | null): ProfileLayoutSlug {
  return pick(PROFILE_LAYOUTS, slug).slug;
}
export function profileIcons(slug?: string | null): ProfileIconsSlug {
  return pick(PROFILE_ICON_STYLES, slug).slug;
}
export function profileTint(slug?: string | null): ProfileTintSlug {
  return pick(PROFILE_TINTS, slug).slug;
}
export function levelColor(slug?: string | null) {
  return pick(LEVEL_COLORS, slug);
}
export function avatarRing(slug?: string | null): AvatarRingSlug {
  return pick(AVATAR_RINGS, slug).slug;
}
export function cardFrame(slug?: string | null): CardFrameSlug {
  return pick(CARD_FRAMES, slug).slug;
}
export function cardPattern(slug?: string | null): CardPatternSlug {
  return pick(CARD_PATTERNS, slug).slug;
}
export function profileDecoration(slug?: string | null): ProfileDecorationSlug {
  return pick(PROFILE_DECORATIONS, slug).slug;
}
export function namePlate(slug?: string | null): NamePlateSlug {
  return pick(NAME_PLATES, slug).slug;
}

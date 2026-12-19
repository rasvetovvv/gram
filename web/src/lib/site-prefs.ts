"use client";

/**
 * Site appearance: the parts of the interface a visitor may recolour.
 *
 * Kept in localStorage and applied as attributes on `<html>`, so a reload does not flash the
 * default first and every component can react through plain CSS rather than through props.
 */
export type ChatAccent = "violet" | "blue" | "teal" | "green" | "rose" | "orange" | "purple" | "red" | "amber" | "slate";
export type ChatWallpaper =
  | "graphite"
  | "aurora"
  | "dusk"
  | "forest"
  | "ink"
  | "plain"
  | "midnight"
  | "neon"
  | "constellation"
  | "ocean" | "ember" | "winter" | "copper" | "orchid" | "moss"
  | "darkrose" | "glacier" | "indigo" | "sand" | "cobalt" | "smoke";
export type SiteTheme = "dark" | "midnight" | "oled";
export const SITE_FONTS = [
  ["Rubik", "Rubik Variable"], ["Comfortaa", "Comfortaa Variable"], ["Unbounded", "Unbounded Variable"],
  ["Literata", "Literata Variable"], ["Caveat", "Caveat Variable"], ["Onest", "Onest Variable"],
] as const;
export const CHAT_PATTERNS = [
  ["doodles", "Рисунки", "Doodles"], ["dots", "Точки", "Dots"], ["stars", "Звёзды", "Stars"],
  ["orbits", "Орбиты", "Orbits"], ["waves", "Волны", "Waves"], ["weave", "Плетение", "Weave"],
  ["grid", "Сетка", "Grid"], ["snow", "Снег", "Snow"]
] as const;
export type ChatPattern = (typeof CHAT_PATTERNS)[number][0];

export type SitePrefs = {
  theme: SiteTheme;
  chatAccent: ChatAccent;
  chatWallpaper: ChatWallpaper;
  chatPattern: boolean;
  accentOverride: string;
  outgoing: string;
  incoming: string;
  gradient: string;
  radius: number;
  textSize: number;
  patternOpacity: number;
  reduceMotion: boolean;
  font: string;
  wallpaperColors: [string, string] | null;
  localWallpaper: boolean;
  localFont: boolean;
  pattern: ChatPattern;
  patternColor: string;
  animateWallpaper: boolean;
  desktopScale: number;
  wallpaperAngle: number;
};

export const DEFAULT_PREFS: SitePrefs = {
  theme: "dark",
  chatAccent: "violet",
  chatWallpaper: "graphite",
  chatPattern: true,
  accentOverride: "",
  outgoing: "",
  incoming: "",
  gradient: "",
  radius: 18,
  textSize: 16,
  patternOpacity: 70,
  reduceMotion: false,
  font: "Rubik",
  wallpaperColors: null,
  localWallpaper: false,
  localFont: false,
  pattern: "doodles",
  patternColor: "",
  animateWallpaper: false,
  desktopScale: 100,
  wallpaperAngle: 140
};

/**
 * Accent options, each carrying the outgoing-bubble colour it produces.
 *
 * The set and its order follow the reference's «Color» row, with the brand color in the lead
 * position it holds there.
 */
export const CHAT_ACCENTS: { value: ChatAccent; label: string; color: string }[] = [
  { value: "violet", label: "GRAM", color: "#6d5fc4" },
  { value: "blue", label: "Blue", color: "#2f80ed" },
  { value: "teal", label: "Teal", color: "#12a594" },
  { value: "green", label: "Green", color: "#1f9d63" },
  { value: "rose", label: "Rose", color: "#c2447c" },
  { value: "orange", label: "Orange", color: "#d97706" },
  { value: "purple", label: "Purple", color: "#8b5cf6" },
  { value: "red", label: "Red", color: "#b73f4b" },
  { value: "amber", label: "Amber", color: "#996d22" },
  { value: "slate", label: "Slate", color: "#55687b" }
];

export const CHAT_WALLPAPERS: {
  value: ChatWallpaper;
  label: string;
  preview: string;
  premium?: boolean;
  usePreview?: boolean;
  ru?: string;
}[] = [
  {
    value: "graphite",
    label: "Graphite",
    preview: "radial-gradient(120% 80% at 85% 0%,#221b3a 0%,transparent 55%),radial-gradient(90% 70% at 0% 100%,#10232b 0%,transparent 60%),#0c0c10"
  },
  {
    value: "aurora",
    label: "Aurora",
    preview: "linear-gradient(160deg,#7a5cc4 0%,#8f5fbd 38%,#c86fa8 72%,#e08aa0 100%)"
  },
  {
    value: "dusk",
    label: "Dusk",
    preview: "linear-gradient(160deg,#2b3d6b 0%,#3f4f86 45%,#6a5a9b 100%)"
  },
  {
    value: "forest",
    label: "Forest",
    preview: "linear-gradient(160deg,#1d4d3f 0%,#2f6b4f 45%,#5d8f5a 100%)"
  },
  { value: "ink", label: "Ink", preview: "linear-gradient(160deg,#191a20 0%,#25262f 100%)" },
  { value: "plain", label: "No wallpaper", preview: "var(--canvas)" },
  {
    value: "midnight",
    label: "Midnight",
    preview: "radial-gradient(circle at 22% 15%,#214b78 0%,transparent 38%),linear-gradient(155deg,#07111e,#111a31 62%,#241c3b)",
    premium: true
  },
  {
    value: "neon",
    label: "Neon",
    preview: "radial-gradient(circle at 78% 18%,#16b8b1 0%,transparent 30%),radial-gradient(circle at 18% 82%,#8c3cff 0%,transparent 38%),#0c0b18",
    premium: true
  },
  {
    value: "constellation",
    label: "Constellation",
    preview: "radial-gradient(circle at 28% 24%,#c4d9ff 0 1px,transparent 2px),radial-gradient(circle at 72% 68%,#ad8cff 0 1px,transparent 2px),linear-gradient(160deg,#080d1b,#19122e)",
    premium: true
  },
  { value: "ocean", label: "Deep sea", ru: "Глубина", preview: "radial-gradient(ellipse at 55% -20%, #137187, transparent 70%), linear-gradient(156deg,#0a2436,#08121d)", usePreview: true },
  { value: "ember", label: "Ember", ru: "Угли", preview: "radial-gradient(ellipse at 10% 100%,#722f1e,transparent 60%),linear-gradient(150deg,#352126,#110f16)", usePreview: true },
  { value: "winter", label: "Winter", ru: "Зима", preview: "radial-gradient(ellipse at 90% 0%,#43597d,transparent 70%),linear-gradient(150deg,#142238,#1c1733)", usePreview: true },
  { value: "copper", label: "Copper", ru: "Медь", preview: "linear-gradient(145deg,#502726,#7a4c35 43%,#281b26)", usePreview: true },
  { value: "orchid", label: "Orchid", ru: "Орхидея", preview: "radial-gradient(ellipse at 78% 72%,#5b2356,transparent 68%),linear-gradient(125deg,#201731,#392256)", usePreview: true },
  { value: "moss", label: "Moss", ru: "Мох", preview: "linear-gradient(130deg,#20332a,#37443b 52%,#182321)", usePreview: true },
  { value: "darkrose", label: "Velvet rose", ru: "Бархатная роза", preview: "radial-gradient(ellipse at 28% 4%,#663340,transparent 68%),linear-gradient(155deg,#301b2b,#211422)", usePreview: true },
  { value: "glacier", label: "Glacier", ru: "Ледник", preview: "linear-gradient(150deg,#395e76,#2f4770 55%,#142635)", usePreview: true },
  { value: "indigo", label: "Indigo", ru: "Индиго", preview: "radial-gradient(ellipse at 40% 45%,#333269,transparent 80%),#101128", usePreview: true },
  { value: "sand", label: "Dunes", ru: "Дюны", preview: "linear-gradient(155deg,#584230,#775a44 38%,#302327)", usePreview: true },
  { value: "cobalt", label: "Cobalt", ru: "Кобальт", preview: "linear-gradient(155deg,#193e80,#273557 52%,#141727)", usePreview: true },
  { value: "smoke", label: "Smoke", ru: "Дым", preview: "radial-gradient(ellipse at 50% 0,#40464e,transparent 85%),#17191e", usePreview: true }
];

let snapshot: SitePrefs | null = null;

function invalidate() {
  snapshot = null;
}

const KEY = "gram.site";
const HEX = /^#[0-9a-f]{6}$/i;
const hex = (value: unknown) => typeof value === "string" && HEX.test(value) ? value : "";
const bounded = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;

export function sanitizePrefs(value: unknown): SitePrefs {
  const parsed = (value && typeof value === "object" ? value : {}) as Partial<SitePrefs>;
  const wallpaperColors = parsed.wallpaperColors;
  return {
    theme: parsed.theme === "midnight" || parsed.theme === "oled" ? parsed.theme : "dark",
    chatAccent: CHAT_ACCENTS.some((item) => item.value === parsed.chatAccent) ? parsed.chatAccent! : DEFAULT_PREFS.chatAccent,
    chatWallpaper: CHAT_WALLPAPERS.some((item) => item.value === parsed.chatWallpaper) ? parsed.chatWallpaper! : DEFAULT_PREFS.chatWallpaper,
    chatPattern: parsed.chatPattern !== false,
    accentOverride: hex(parsed.accentOverride),
    outgoing: hex(parsed.outgoing),
    incoming: hex(parsed.incoming),
    gradient: hex(parsed.gradient),
    radius: bounded(parsed.radius, 4, 28, DEFAULT_PREFS.radius),
    textSize: bounded(parsed.textSize, 13, 24, DEFAULT_PREFS.textSize),
    patternOpacity: bounded(parsed.patternOpacity, 0, 100, DEFAULT_PREFS.patternOpacity),
    reduceMotion: parsed.reduceMotion === true,
    font: SITE_FONTS.some(([id]) => id === parsed.font) ? parsed.font! : DEFAULT_PREFS.font,
    wallpaperColors: Array.isArray(wallpaperColors) && hex(wallpaperColors[0]) && hex(wallpaperColors[1])
      ? [wallpaperColors[0], wallpaperColors[1]] : null,
    localWallpaper: parsed.localWallpaper === true,
    localFont: parsed.localFont === true,
    pattern: CHAT_PATTERNS.some(([id]) => id === parsed.pattern) ? parsed.pattern! : DEFAULT_PREFS.pattern,
    patternColor: hex(parsed.patternColor),
    animateWallpaper: parsed.animateWallpaper === true,
    desktopScale: bounded(parsed.desktopScale, 85, 125, DEFAULT_PREFS.desktopScale),
    wallpaperAngle: bounded(parsed.wallpaperAngle, 0, 360, DEFAULT_PREFS.wallpaperAngle),
  };
}

export function exportTheme(prefs: SitePrefs): string {
  return "gram-theme:" + btoa(JSON.stringify(sanitizePrefs({
    ...prefs, localWallpaper: false, localFont: false,
  })));
}

export function importTheme(code: string): SitePrefs {
  const value = code.trim();
  if (!value.startsWith("gram-theme:") || value.length > 4096) throw new Error("Invalid theme code");
  const data: unknown = JSON.parse(atob(value.slice("gram-theme:".length)));
  if (!data || typeof data !== "object" || !("chatAccent" in data)) throw new Error("Invalid theme code");
  return { ...sanitizePrefs(data), localWallpaper: false, localFont: false };
}

function relativeLight(color: string): number {
  const values = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16) / 255);
  const [r, g, b] = values.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readPrefs(): SitePrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Attributes, not inline styles: CSS then owns which values each choice maps to. */
export function applyPrefs(prefs: SitePrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.chatAccent = prefs.chatAccent;
  root.dataset.chatWallpaper = prefs.chatWallpaper;
  root.dataset.chatPattern = prefs.chatPattern ? "on" : "off";
  root.dataset.chatPatternStyle = prefs.pattern;
  root.dataset.siteTheme = prefs.theme;
  root.dataset.reduceMotion = prefs.reduceMotion ? "on" : "off";
  root.dataset.animateWallpaper = prefs.animateWallpaper ? "on" : "off";
  root.dataset.desktopScale = prefs.desktopScale === 100 ? "default" : "custom";
  const style = root.style;
  const font = SITE_FONTS.find(([id]) => id === prefs.font)?.[1];
  style.setProperty("--site-font", font ? `'${font}', 'Rubik Variable', system-ui` : "");
  style.setProperty("--chat-bubble-radius", `${prefs.radius}px`);
  style.setProperty("--chat-text-size", `${prefs.textSize}px`);
  style.setProperty("--chat-pattern-strength", String(prefs.patternOpacity / 100));
  style.setProperty("--chat-pattern-color", prefs.patternColor);
  style.setProperty("--desktop-scale", String(prefs.desktopScale / 100));
  style.setProperty("--chat-accent-custom", prefs.accentOverride);
  style.setProperty("--chat-accent", prefs.accentOverride || CHAT_ACCENTS.find((item) => item.value === prefs.chatAccent)?.color || "");
  const outgoing = prefs.outgoing || prefs.accentOverride || CHAT_ACCENTS.find((item) => item.value === prefs.chatAccent)!.color;
  const bright = relativeLight(outgoing) >= .18;
  const gradient = prefs.gradient ? `linear-gradient(135deg, ${outgoing}, ${prefs.gradient})` : "";
  const crosses = prefs.gradient && bright !== (relativeLight(prefs.gradient) >= .18);
  style.setProperty("--chat-out-custom", crosses ? `linear-gradient(#0007, #0007), ${gradient}` : gradient || prefs.outgoing);
  style.setProperty("--chat-out-text", bright && !crosses ? "#101016" : "white");
  style.setProperty("--chat-in-custom", prefs.incoming);
  style.setProperty("--chat-in-text", prefs.incoming ? (relativeLight(prefs.incoming) >= .18 ? "#101016" : "white") : "");
  const wallpaper = CHAT_WALLPAPERS.find((item) => item.value === prefs.chatWallpaper);
  const background = prefs.wallpaperColors
    ? `linear-gradient(${prefs.wallpaperAngle}deg, ${prefs.wallpaperColors.join(", ")})`
    : wallpaper?.usePreview ? wallpaper.preview : "";
  root.dataset.chatCustomWallpaper = background ? "on" : "off";
  style.setProperty("--chat-wallpaper-custom", background);
}

export function writePrefs(prefs: SitePrefs) {
  prefs = sanitizePrefs(prefs);
  snapshot = prefs;
  applyPrefs(prefs);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: the choice holds for this session and resets on the next one.
  }
  window.dispatchEvent(new Event("gram:site"));
}

/**
 * A cached snapshot, so `useSyncExternalStore` can compare by reference.
 *
 * Parsing on every read would hand React a fresh object each time and spin it forever, so the
 * parse happens once per change and the same object is returned until something writes.
 */

export function subscribePrefs(onChange: () => void) {
  const handle = () => {
    invalidate();
    onChange();
  };
  window.addEventListener("gram:site", onChange);
  window.addEventListener("storage", handle);
  return () => {
    window.removeEventListener("gram:site", onChange);
    window.removeEventListener("storage", handle);
  };
}

export function getPrefsSnapshot(): SitePrefs {
  snapshot ??= readPrefs();
  return snapshot;
}

export function getServerPrefsSnapshot(): SitePrefs {
  return DEFAULT_PREFS;
}

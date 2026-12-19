import type { CSSProperties } from "react";
import { profileTheme } from "./profile-color";

/**
 * Backdrops a post's text can sit on, as the server knows them (`PostBackground` in
 * `api/app/schemas.py`). The look of each lives in `globals.css` under `.post-backdrop`; this
 * list only names them, orders them in the picker and says which need dark lettering.
 */
export type PostBackgroundSlug =
  | "author"
  | "sunset"
  | "ocean"
  | "grape"
  | "mint"
  | "fire"
  | "candy"
  | "forest"
  | "rose"
  | "gold"
  | "graphite"
  | "night"
  | "aurora"
  | "hologram"
  | "lava"
  | "galaxy";

export type PostBackground = {
  slug: PostBackgroundSlug;
  label: string;
  /** Light backdrops take dark text; everything else is white on colour. */
  dark?: boolean;
  /** Moves on its own: the picker marks it so nobody is surprised by it in the feed. */
  live?: boolean;
};

export const POST_BACKGROUNDS: PostBackground[] = [
  { slug: "author", label: "My colour" },
  { slug: "sunset", label: "Sunset" },
  { slug: "ocean", label: "Ocean" },
  { slug: "grape", label: "Grape" },
  { slug: "candy", label: "Candy" },
  { slug: "fire", label: "Fire" },
  { slug: "forest", label: "Forest" },
  { slug: "mint", label: "Mint", dark: true },
  { slug: "rose", label: "Rose", dark: true },
  { slug: "gold", label: "Gold", dark: true },
  { slug: "graphite", label: "Graphite" },
  { slug: "night", label: "Night sky" },
  { slug: "aurora", label: "Aurora", live: true },
  { slug: "hologram", label: "Hologram", dark: true, live: true },
  { slug: "lava", label: "Lava", live: true },
  { slug: "galaxy", label: "Galaxy", live: true }
];

const BY_SLUG = new Map(POST_BACKGROUNDS.map((item) => [item.slug, item]));

export function postBackground(slug?: string | null): PostBackground | null {
  return slug ? BY_SLUG.get(slug as PostBackgroundSlug) ?? null : null;
}

/** Short words with nothing attached read as a poster: big, centred, on the colour alone. */
export const POSTER_MAX_LENGTH = 180;

/** «My colour» paints the backdrop in the author's profile colours; unthemed authors get violet. */
export function postBackgroundVars(profileColor?: string | null): CSSProperties {
  const theme = profileTheme(profileColor);
  const plain = theme.slug === "default";
  return {
    "--pb-from": plain ? "#8f7bff" : theme.from,
    "--pb-to": plain ? "#4b33d6" : theme.to
  } as CSSProperties;
}

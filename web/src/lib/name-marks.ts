/**
 * Special check-marks: seals the owner wears after their name — three for everyone, seven with
 * Premium. GRAM draws its own: a twelve-point rounded starburst in the mark's colour with a white
 * line glyph inside (components/name-marks.tsx). The server keeps only the slugs.
 *
 * Official marks and achievements are not here: those are granted by the system, never chosen.
 */
export type NameMarkGroup = "special" | "themed";

export type NameMarkOption = { slug: string; label: string; tone: string; group: NameMarkGroup };

export const NAME_MARKS: NameMarkOption[] = [
  { slug: "breeze", label: "Head in the clouds", tone: "#8e96a3", group: "special" },
  { slug: "messenger", label: "Messenger warrior", tone: "#2f9bff", group: "special" },
  { slug: "crown", label: "Best of the best", tone: "#f5a524", group: "special" },
  { slug: "gem", label: "God-tier aesthete", tone: "#9b5cff", group: "special" },
  { slug: "hundred", label: "Hundred percent real", tone: "#ff3d5a", group: "special" },
  { slug: "alien", label: "Alien", tone: "#62c13a", group: "special" },
  { slug: "heart", label: "Kind heart", tone: "#ff4d8d", group: "special" },
  { slug: "snow", label: "Cold as ice", tone: "#1fbfe3", group: "special" },
  { slug: "mask", label: "Anonymous hero", tone: "#5b6170", group: "special" },
  { slug: "skull", label: "Immortal", tone: "#9ea0aa", group: "special" },
  { slug: "flame", label: "On fire", tone: "#ff7a1a", group: "special" },
  { slug: "bolt", label: "Full of energy", tone: "#f2b600", group: "special" },
  { slug: "ghost", label: "Ghost", tone: "#a48bfa", group: "special" },
  { slug: "trophy", label: "Legend", tone: "#e09b0a", group: "special" },
  { slug: "cat", label: "Cat person", tone: "#ff9a3d", group: "special" },
  { slug: "frog", label: "Froggy", tone: "#2fbf55", group: "special" },
  { slug: "sigma", label: "Sigma", tone: "#4a4a55", group: "special" },
  { slug: "nerd", label: "Nerd", tone: "#b7791f", group: "special" },
  { slug: "eye", label: "Watcher", tone: "#64748b", group: "special" },
  { slug: "rocket", label: "Taking off", tone: "#6366f1", group: "special" },
  { slug: "money", label: "Big spender", tone: "#16a34a", group: "special" },
  { slug: "sparkles", label: "Sparkling", tone: "#e7a91a", group: "special" },
  { slug: "smile", label: "Good vibes", tone: "#f1b80f", group: "special" },
  { slug: "camera", label: "Photographer", tone: "#3b82f6", group: "themed" },
  { slug: "leaf", label: "Eco", tone: "#22b455", group: "themed" },
  { slug: "airplane", label: "Traveller", tone: "#0ea5e9", group: "themed" },
  { slug: "book", label: "Writer", tone: "#8b5cf6", group: "themed" },
  { slug: "dumbbell", label: "Athlete", tone: "#f97316", group: "themed" },
  { slug: "chef", label: "Chef", tone: "#ef4444", group: "themed" },
  { slug: "flask", label: "Scientist", tone: "#2563eb", group: "themed" },
  { slug: "brain", label: "Thinker", tone: "#a855f7", group: "themed" },
  { slug: "coin", label: "Crypto fan", tone: "#f39a0b", group: "themed" },
  { slug: "code", label: "Developer", tone: "#475569", group: "themed" },
  { slug: "gamepad", label: "Gamer", tone: "#7c3aed", group: "themed" },
  { slug: "music", label: "Music lover", tone: "#ec4899", group: "themed" },
  { slug: "palette", label: "Artist", tone: "#d97706", group: "themed" },
  { slug: "film", label: "Film buff", tone: "#52525b", group: "themed" },
  { slug: "paw", label: "Animal friend", tone: "#a16207", group: "themed" },
  { slug: "coffee", label: "Coffee addict", tone: "#92400e", group: "themed" }
];

export const NAME_MARK_BY_SLUG: Record<string, NameMarkOption> = Object.fromEntries(
  NAME_MARKS.map((mark) => [mark.slug, mark])
);

/** Slugs from the first, emoji-drawn set, read as their drawn successors. */
const RENAMED: Record<string, string> = {
  fire: "flame",
  diamond: "gem",
  game: "gamepad",
  eyes: "eye",
  star: "sparkles",
  cool: "smile",
  goat: "trophy",
  moai: "sigma"
};

/** A stored list, as marks this client can draw: renamed ones mapped, unknown ones dropped. */
export function knownNameMarks(marks?: string[] | null): string[] {
  const out: string[] = [];
  for (const slug of marks ?? []) {
    const known = RENAMED[slug] ?? slug;
    if (NAME_MARK_BY_SLUG[known] && !out.includes(known)) out.push(known);
  }
  return out;
}

export const NAME_MARKS_FREE = 3;
export const NAME_MARKS_PREMIUM = 7;

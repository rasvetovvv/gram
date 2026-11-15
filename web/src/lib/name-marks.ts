/**
 * Special check-marks: meme and themed seals the owner wears after their name, as on the
 * reference (three for everyone, seven with Premium). The server keeps only the slugs; the glyph
 * and the colour of each seal live here.
 */
export type NameMarkOption = { slug: string; glyph: string; label: string; tone: string };

export const NAME_MARKS: NameMarkOption[] = [
  { slug: "moai", glyph: "🗿", label: "Moai", tone: "#8d8d99" },
  { slug: "skull", glyph: "💀", label: "Skull", tone: "#b9bcc9" },
  { slug: "clown", glyph: "🤡", label: "Clown", tone: "#ff5a5a" },
  { slug: "frog", glyph: "🐸", label: "Frog", tone: "#3fc85c" },
  { slug: "fire", glyph: "🔥", label: "Fire", tone: "#ff7a1a" },
  { slug: "diamond", glyph: "💎", label: "Diamond", tone: "#3fb6ff" },
  { slug: "ghost", glyph: "👻", label: "Ghost", tone: "#a7a7ff" },
  { slug: "alien", glyph: "👽", label: "Alien", tone: "#5fdc7a" },
  { slug: "robot", glyph: "🤖", label: "Robot", tone: "#7f97b2" },
  { slug: "cat", glyph: "🐱", label: "Cat", tone: "#ffb84d" },
  { slug: "goat", glyph: "🐐", label: "GOAT", tone: "#cdb37a" },
  { slug: "brain", glyph: "🧠", label: "Big brain", tone: "#ff8fb1" },
  { slug: "rocket", glyph: "🚀", label: "Rocket", tone: "#6f8bff" },
  { slug: "game", glyph: "🎮", label: "Gamer", tone: "#8a5cff" },
  { slug: "music", glyph: "🎧", label: "Music", tone: "#ff4fd8" },
  { slug: "coffee", glyph: "☕", label: "Coffee", tone: "#a0704a" },
  { slug: "pizza", glyph: "🍕", label: "Pizza", tone: "#ffa62e" },
  { slug: "heart", glyph: "❤️", label: "Heart", tone: "#ff3b5c" },
  { slug: "star", glyph: "⭐", label: "Star", tone: "#f5b800" },
  { slug: "bolt", glyph: "⚡", label: "Bolt", tone: "#ffcf26" },
  { slug: "cap", glyph: "🧢", label: "Cap", tone: "#3d7bff" },
  { slug: "eyes", glyph: "👀", label: "Eyes", tone: "#9a9aae" },
  { slug: "nerd", glyph: "🤓", label: "Nerd", tone: "#c58b4a" },
  { slug: "cool", glyph: "😎", label: "Cool", tone: "#ffb627" },
  { slug: "money", glyph: "💸", label: "Money", tone: "#2fbf6f" },
  { slug: "sparkles", glyph: "✨", label: "Sparkles", tone: "#e6b84a" },
  { slug: "hundred", glyph: "💯", label: "100", tone: "#ff4d4d" },
  { slug: "rainbow", glyph: "🌈", label: "Rainbow", tone: "#ff7ad1" }
];

export const NAME_MARK_BY_SLUG: Record<string, NameMarkOption> = Object.fromEntries(
  NAME_MARKS.map((mark) => [mark.slug, mark])
);

export const NAME_MARKS_FREE = 3;
export const NAME_MARKS_PREMIUM = 7;

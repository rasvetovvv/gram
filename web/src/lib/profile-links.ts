import {
  DiscordLogo,
  GithubLogo,
  Globe,
  InstagramLogo,
  SpotifyLogo,
  TelegramLogo,
  TiktokLogo,
  TwitchLogo,
  XLogo,
  YoutubeLogo
} from "@/components/icons";

/**
 * The service behind a profile link, picked from the address — as the reference does it, the
 * owner never chooses an icon. Anything unknown is a website with a globe.
 */
const SERVICES = [
  { hosts: ["t.me", "telegram.me", "telegram.org"], name: "Telegram", icon: TelegramLogo, color: "#2aabee" },
  { hosts: ["github.com"], name: "GitHub", icon: GithubLogo, color: "#8b949e", tile: "#4a4e59" },
  { hosts: ["youtube.com", "youtu.be"], name: "YouTube", icon: YoutubeLogo, color: "#ff3d3d" },
  { hosts: ["instagram.com"], name: "Instagram", icon: InstagramLogo, color: "#e1306c" },
  { hosts: ["discord.gg", "discord.com"], name: "Discord", icon: DiscordLogo, color: "#5865f2" },
  { hosts: ["twitch.tv"], name: "Twitch", icon: TwitchLogo, color: "#9146ff" },
  { hosts: ["open.spotify.com", "spotify.com"], name: "Spotify", icon: SpotifyLogo, color: "#1ed760" },
  { hosts: ["tiktok.com"], name: "TikTok", icon: TiktokLogo, color: "#ff2d55" },
  { hosts: ["x.com", "twitter.com"], name: "X", icon: XLogo, color: "#e7e9ea", tile: "#2b2d33" }
] as const;

export function linkService(url: string) {
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    host = url;
  }
  const known = SERVICES.find((service) => service.hosts.some((name) => host === name || host.endsWith(`.${name}`)));
  return known
    ? { name: known.name, icon: known.icon, color: known.color, tile: "tile" in known ? known.tile : known.color, host }
    : { name: "Website", icon: Globe, color: "#3b9bff", tile: "#3b9bff", host };
}

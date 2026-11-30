"use client";

import { Globe } from "@/components/icons";
import { linkService } from "@/lib/profile-links";
import type { User } from "@/lib/types";

/**
 * The reference's row of link chips under a profile: a known service as a square in its own
 * colour, anything else as a pill with a globe and the site's name.
 */
export function ProfileLinkChips({ profile }: { profile: User }) {
  const links = [
    ...(profile.telegram_url ? [{ url: profile.telegram_url, title: "" }] : []),
    ...(profile.github_url ? [{ url: profile.github_url, title: "" }] : []),
    ...(profile.profile_links ?? [])
  ];
  if (!links.length) return null;
  return (
    <div className="profile-link-chips">
      {links.map((link, index) => {
        const service = linkService(link.url);
        const known = service.name !== "Website";
        const Icon = known ? service.icon : Globe;
        return (
          <a
            key={`${index}-${link.url}`}
            href={link.url}
            target="_blank"
            rel="noreferrer"
            className={known && !link.title ? "profile-link-square" : "profile-link-pill"}
            style={known ? ({ "--chip": service.tile } as React.CSSProperties) : undefined}
            aria-label={link.title || service.name || service.host}
            title={link.title || service.host}
          >
            <Icon size={known && !link.title ? 22 : 17} weight={known ? "fill" : "regular"} />
            {known && !link.title ? null : <span>{link.title || service.host}</span>}
          </a>
        );
      })}
    </div>
  );
}

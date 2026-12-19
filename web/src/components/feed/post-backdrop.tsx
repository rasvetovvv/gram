import type { ReactNode } from "react";
import { postBackground, postBackgroundVars } from "@/lib/post-backgrounds";
import { cn } from "@/lib/utils";

/**
 * The colour a post's words sit on. A poster (short text, nothing attached) is big and centred;
 * otherwise the text keeps its size and the colour is a rounded panel behind it. The composer
 * draws the same component around its textarea, so what the author sees is what goes out.
 */
export function PostBackdrop({
  slug,
  profileColor,
  poster,
  className,
  children
}: {
  slug?: string | null;
  profileColor?: string | null;
  poster: boolean;
  className?: string;
  children: ReactNode;
}) {
  const backdrop = postBackground(slug);
  if (!backdrop) return <>{children}</>;
  return (
    <div
      className={cn("post-backdrop", className)}
      data-bg={backdrop.slug}
      data-dark={backdrop.dark ? "true" : "false"}
      data-poster={poster ? "true" : "false"}
      style={postBackgroundVars(profileColor)}
    >
      {backdrop.slug === "night" || backdrop.slug === "galaxy" ? <i className="post-backdrop-stars" aria-hidden /> : null}
      <div className="post-backdrop-body">{children}</div>
    </div>
  );
}

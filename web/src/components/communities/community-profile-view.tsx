"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowLeft, BadgeCheck, ChartLineUp, ChevronRight, FileText, Flag, Gift, ImageIcon, Plus, Settings, ShareFat, ShieldChevron, Sparkles, Star, Users } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { socialApi } from "@/lib/social-api";
import { plural } from "@/lib/utils";
import { VerifiedMark } from "../verified-mark";
import { PostCard } from "../feed/post-card";
import { PostComposer } from "../feed/post-composer";
import { CommunityReportSheet } from "../chats/report-sheets";
import { UserAvatar } from "../user-avatar";
import { StaffCommunityControls } from "../admin/staff-controls";
import { useToast } from "../ui/toast";
import { ChannelMembersSheet } from "./channel-members-sheet";
import { ChannelSettingsDialog } from "./channel-settings-dialog";
import { PromoteSheet, communityTitle } from "./communities-directory";
import { useLocale } from "@/lib/i18n";
import styles from "./communities.module.css";



function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Couldn't complete the action";
}


/** Fallback hero tints when the picture cannot be read: one per channel, from its address. */
const HERO_TINTS = [
  [86, 62, 160],
  [44, 104, 150],
  [140, 58, 64],
  [58, 120, 72],
  [150, 96, 40]
] as const;

function seedTint(slug: string) {
  let hash = 0;
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return HERO_TINTS[hash % HERO_TINTS.length];
}

/**
 * The hero's colour, taken from the channel's picture like the reference does: the average of a
 * tiny copy, pushed towards its own saturation so a grey photo still reads as a colour.
 */
function useHeroTint(url: string | null | undefined, slug: string) {
  const [read, setRead] = useState<{ url: string; rgb: readonly [number, number, number] } | null>(null);
  useEffect(() => {
    if (!url || /\.(mp4|webm)$/i.test(url)) return;
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 8;
        canvas.height = 8;
        const context = canvas.getContext("2d");
        if (!context) return;
        context.drawImage(image, 0, 0, 8, 8);
        const data = context.getImageData(0, 0, 8, 8).data;
        let r = 0;
        let g = 0;
        let b = 0;
        for (let index = 0; index < data.length; index += 4) {
          r += data[index];
          g += data[index + 1];
          b += data[index + 2];
        }
        const count = data.length / 4;
        const avg = [r / count, g / count, b / count];
        const mean = (avg[0] + avg[1] + avg[2]) / 3;
        const rgb = avg.map((value) => Math.max(0, Math.min(200, mean + (value - mean) * 1.6))) as unknown as [number, number, number];
        setRead({ url, rgb });
      } catch {
        // A picture served without CORS cannot be read; the channel keeps its seeded colour.
      }
    };
    image.src = url;
  }, [url]);
  return read && read.url === url ? read.rgb : seedTint(slug);
}

function heroBackground([r, g, b]: readonly [number, number, number]) {
  const shade = (factor: number) => `rgb(${Math.round(r * factor)}, ${Math.round(g * factor)}, ${Math.round(b * factor)})`;
  return `radial-gradient(circle at 50% 104px, ${shade(0.9)} 0px, ${shade(0.7)} 70px, ${shade(0.38)} 260px)`;
}

export function CommunityProfileView({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { notify } = useToast();
  const [managing, setManaging] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [tab, setTab] = useState("posts");
  const [showMembers, setShowMembers] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [copied, setCopied] = useState(false);
  const storyInput = useRef<HTMLInputElement>(null);
  const { t, locale } = useLocale();
  const community = useQuery({ queryKey: ["community", slug], queryFn: () => socialApi.community(slug) });
  const posts = useQuery({ queryKey: ["community", slug, "posts"], queryFn: () => socialApi.communityPosts(slug) });
  // The channel's own stories, which live on it rather than on the owner's profile.
  const stories = useQuery({
    queryKey: ["community-stories", slug],
    queryFn: () => socialApi.communityStories(slug),
  });

  /*
   * A channel opened by one of its extra handles moves to its own address.
   *
   * The API answers to every handle, but everything that later refreshes this page — attaching an
   * address, joining, publishing — invalidates the canonical key. Left on an alias, the page kept
   * showing what the channel looked like before the change.
   */
  const canonical = community.data?.slug;
  useEffect(() => {
    if (canonical && canonical !== slug) router.replace(`/c/${canonical}`);
  }, [canonical, router, slug]);

  const membership = useMutation({
    mutationFn: (joined: boolean) => joined ? socialApi.leaveCommunity(slug) : socialApi.joinCommunity(slug),
    onSuccess: async (nextCommunity) => {
      queryClient.setQueryData(["community", slug], nextCommunity);
      await queryClient.invalidateQueries({ queryKey: ["communities"] });
    }
  });

  // Staff can tick a channel. The endpoint refuses everybody else, so the control only appears
  // for the people it would actually work for.
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const verification = useMutation({
    mutationFn: (verified: boolean) => socialApi.setCommunityVerified(slug, verified),
    onSuccess: async (nextCommunity) => {
      queryClient.setQueryData(["community", slug], nextCommunity);
      await queryClient.invalidateQueries({ queryKey: ["communities"] });
      notify(nextCommunity.is_verified ? "Verification granted" : "Verification removed", { variant: "success" });
    },
    onError: (error: unknown) =>
      notify("Couldn't change verification", { variant: "error", detail: messageFrom(error) })
  });


  // «+» on the picture: one file becomes a channel story, the way the reference adds one.
  const publishStory = useMutation({
    mutationFn: async (file: File) => {
      const uploaded = await api.uploadStoryMedia(file);
      return socialApi.createCommunityStory(slug, "", uploaded.url);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["community-stories", slug] });
      setTab("stories");
      notify(t("Channel story published"), { variant: "success" });
    },
    onError: (error: unknown) => notify(t("Couldn't publish"), { variant: "error", detail: messageFrom(error) })
  });
  const tint = useHeroTint(community.data?.avatar_url, slug);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/c/${community.data?.slug ?? slug}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      notify(t("Couldn't copy the link"), { variant: "error" });
    }
  }

  async function shareCommunity() {
    const url = window.location.href;
    const title = community.data ? communityTitle(community.data) : "GRAM community";
    let usedNativeShare = false;
    try {
      if (typeof navigator.share === "function") {
        usedNativeShare = true;
        await navigator.share({ title, url });
      } else {
        await navigator.clipboard.writeText(url);
      }
      setShareNotice(usedNativeShare ? "Link shared" : "Link copied");
    } catch (error) {
      if ((error as DOMException).name !== "AbortError") setShareNotice("Couldn't share the link");
    }
  }

  if (community.isPending) {
    return <main className={`${styles.page} ${styles.profilePage}`}><div className={styles.profileLoading}><span /><span /><span /></div></main>;
  }

  if (community.isError) {
    return (
      <main className={`${styles.page} ${styles.profilePage}`}>
        <div className={styles.emptyState}>
          <Users size={30} />
          <strong>Couldn&apos;t open the community</strong>
          <p>{messageFrom(community.error)}</p>
          <button type="button" onClick={() => community.refetch()}>Try again</button>
          <Link href="/communities">Back to the directory</Link>
        </div>
      </main>
    );
  }

  const item = community.data;
  const title = communityTitle(item);
  const mediaPosts = (posts.data ?? []).filter((post) => post.image_urls?.length || post.media_url);
  // The owner and the administrators they appointed publish as the channel; subscribers read.
  const canManage = Boolean(item.can_manage ?? item.is_owner);
  const canPublish = canManage;
  const handles = item.usernames?.length ? item.usernames : [item.slug];
  const created = new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "short", year: "numeric" }).format(new Date(item.created_at));
  const avatar = item.avatar_url?.replace(/["\\\n\r]/g, "");

  return (
    <main className={`${styles.page} ${styles.profilePage} ch-page`}>
      <section className="ch-hero">
        <span className="ch-hero-bg" aria-hidden style={{ background: heroBackground(tint) }} />
        <div className="ch-hero-top">
          <Link href="/communities" className="ch-round" aria-label={t("Back to channels")}>
            <ArrowLeft size={20} />
          </Link>
          {/* Staff only: the tick is GRAM's to give, so it is not in the owner's settings. */}
          {me.data?.is_admin ? (
            <button
              type="button"
              className="ch-round"
              aria-label={item.is_verified ? t("Remove channel verification") : t("Grant channel verification")}
              title={item.is_verified ? t("Remove channel verification") : t("Grant channel verification")}
              aria-pressed={item.is_verified}
              disabled={verification.isPending}
              onClick={() => verification.mutate(!item.is_verified)}
            >
              <BadgeCheck size={18} className={item.is_verified ? "text-[#4aa8ff]" : undefined} />
            </button>
          ) : null}
        </div>
        <div className="ch-hero-body">
          <span className="ch-avatar-wrap">
            <span className="ch-avatar">
              {avatar ? (
                /\.(mp4|webm)$/i.test(avatar) ? (
                  <video src={avatar} autoPlay muted loop playsInline />
                ) : (
                  <span className="ch-avatar-image" style={{ backgroundImage: `url("${avatar}")` }} />
                )
              ) : (
                <span className="ch-avatar-letter">{title.slice(0, 1).toUpperCase()}</span>
              )}
            </span>
            {canManage ? (
              <button
                type="button"
                className="ch-story-add"
                aria-label={t("Add a channel story")}
                disabled={publishStory.isPending}
                onClick={() => storyInput.current?.click()}
              >
                <Plus size={16} weight="bold" />
              </button>
            ) : null}
            <input
              ref={storyInput}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) publishStory.mutate(file);
              }}
            />
          </span>
          <h1 className="ch-name">
            <span className="truncate">{title}</span>
            {item.is_verified ? <VerifiedMark size={20} /> : null}
          </h1>
          <p className="ch-sub">{t("channel")} · @{item.slug}</p>
          <p className="ch-stats">
            <button type="button" className="ch-stat" onClick={() => setShowMembers(true)}>
              <strong>{item.members_count.toLocaleString("ru-RU")}</strong>{" "}
              {locale === "ru"
                ? ruPlural(item.members_count, "подписчик", "подписчика", "подписчиков")
                : plural(item.members_count, "subscriber", "subscribers", "subscribers")}
            </button>
            <span aria-hidden>·</span>
            <span>
              <strong>{item.posts_count.toLocaleString("ru-RU")}</strong>{" "}
              {locale === "ru"
                ? ruPlural(item.posts_count, "публикация", "публикации", "публикаций")
                : plural(item.posts_count, "post", "posts", "posts")}
            </span>
          </p>
          <div className="ch-tiles">
            {canManage ? (
              <button type="button" className="ch-tile" onClick={() => setManaging(true)}>
                <Settings size={22} />
                <span>{t("Manage")}</span>
              </button>
            ) : (
              <button
                type="button"
                className="ch-tile"
                disabled={membership.isPending}
                onClick={() => membership.mutate(item.is_member)}
              >
                {item.is_member ? <Users size={22} /> : <Plus size={22} />}
                <span>{item.is_member ? t("Unsubscribe") : t("Subscribe")}</span>
              </button>
            )}
            {item.is_owner ? (
              <button type="button" className="ch-tile" onClick={() => setPromoting(true)}>
                <ShieldChevron size={22} />
                <span>{t("Promote")}</span>
              </button>
            ) : item.owner ? (
              <Link className="ch-tile" href={`/u/${item.owner.username}?gift=1`}>
                <Gift size={22} />
                <span>{t("Gift")}</span>
              </Link>
            ) : null}
            {canManage ? (
              <button type="button" className="ch-tile" onClick={() => setShowMembers(true)}>
                <ChartLineUp size={22} />
                <span>{t("Subscribers")}</span>
              </button>
            ) : null}
            <button type="button" className="ch-tile" onClick={shareCommunity}>
              <ShareFat size={22} />
              <span>{shareNotice ? t(shareNotice) : t("Share")}</span>
            </button>
            {canManage ? null : (
              <button type="button" className="ch-tile" onClick={() => setReporting(true)}>
                <Flag size={22} />
                <span>{t("Report")}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="ch-column">
        {!canManage && !item.is_member ? (
          <button
            type="button"
            className="ch-subscribe"
            disabled={membership.isPending}
            onClick={() => membership.mutate(false)}
          >
            {membership.isPending ? t("Saving…") : t("Subscribe")}
          </button>
        ) : null}
        {membership.isError ? <p className={styles.pageError} role="alert">{messageFrom(membership.error)}</p> : null}

        <div className="ch-info">
          {item.description ? (
            <div className="ch-info-row">
              <span className="ch-info-value whitespace-pre-wrap break-words">{item.description}</span>
              <span className="ch-info-label">{t("Description")}</span>
            </div>
          ) : null}
          <button type="button" className="ch-info-row" onClick={copyLink}>
            <span className="ch-info-value">{handles.map((handle) => `@${handle}`).join(", ")}</span>
            <span className="ch-info-label">{copied ? t("Link copied") : t("Link — tap to copy")}</span>
          </button>
          {item.category ? (
            <div className="ch-info-row">
              <span className="ch-info-value">{item.category}</span>
              <span className="ch-info-label">{t("Category")}</span>
            </div>
          ) : null}
          {item.location ? (
            <div className="ch-info-row">
              <span className="ch-info-value">{item.location}</span>
              <span className="ch-info-label">{t("Location")}</span>
            </div>
          ) : null}
          {item.website_url ? (
            <a className="ch-info-row" href={websiteHref(item.website_url)} target="_blank" rel="noreferrer">
              <span className="ch-info-value text-[var(--link)]">{item.website_url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
              <span className="ch-info-label">{t("Website")}</span>
            </a>
          ) : null}
          <div className="ch-info-row">
            <span className="ch-info-value">{created}</span>
            <span className="ch-info-label">{t("Created")}</span>
          </div>
          {item.owner ? (
            <Link href={`/u/${item.owner.username}`} className="ch-owner">
              <UserAvatar src={item.owner.avatar_url} name={item.owner.display_name} size={44} />
              <span className="min-w-0">
                <span className="block truncate text-[16px] font-semibold">{item.owner.display_name}</span>
                <span className="block truncate text-[13.5px] text-[#8a8a8a]">
                  {t("Owner")} · @{item.owner.username}
                </span>
              </span>
            </Link>
          ) : null}
        </div>

        {/* Staff decisions about the community itself, without a trip to the panel. */}
        <StaffCommunityControls slug={item.slug} title={title} ownerUsername={item.owner?.username} />

        {item.is_owner ? (
          <button type="button" className="ch-promo" onClick={() => setPromoting(true)}>
            <span className="ch-promo-icon"><ShieldChevron size={22} /></span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[16px] font-semibold">{t("Promote the channel")}</span>
              <span className="block text-[13.5px] text-[#8a8a8a]">{t("Catalog, feed and search — from 100 stars")}</span>
            </span>
            <ChevronRight size={18} className="text-[#8a8a8a]" />
          </button>
        ) : null}
      </div>

      <Tabs.Root value={tab} onValueChange={setTab}>
        <Tabs.List className="ch-tabs" aria-label={t("Channel sections")}>
          <ChannelTab value="posts" label={t("Posts")} />
          <ChannelTab value="stories" label={t("Stories")} />
          <ChannelTab value="media" label={t("Media")} />
          <ChannelTab value="gifts" label={t("Gifts")} />
        </Tabs.List>

        <Tabs.Content value="posts" className="panel-enter outline-none">
      <section className={styles.postsSection} aria-labelledby="community-posts-title">
        <div className={styles.sectionHeading}>
          <div><h2 id="community-posts-title">Posts</h2><p>News and discussions from the space</p></div>
          <FileText size={20} />
        </div>

        {canPublish ? (
          <section
            className="border-b border-[var(--line)] px-3 py-3 sm:px-5"
            aria-label="New channel post"
          >
            {/*
              The product's own composer: pictures, a link card and a pasted music link, the
              same as a personal post, because a channel post is a post.
            */}
            <PostComposer
              avatarUrl={item.avatar_url ?? null}
              displayName={title}
              placeholder="Write to the channel's subscribers…"
              communitySlug={slug}
              onPublish={async (content, imageUrls, link, videoUrl, pollOptions, sensitive, file) => {
                await socialApi.createCommunityPost(slug, content, {
                  imageUrls,
                  videoUrl,
                  pollOptions,
                  sensitive,
                  file,
                  link: link ?? undefined
                });
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: ["community", slug, "posts"] }),
                  queryClient.invalidateQueries({ queryKey: ["community", slug] })
                ]);
              }}
            />
          </section>
        ) : item.is_member ? null : (
          <div className={styles.joinPrompt}>
            <Star size={22} />
            <p>Subscribe so you don&apos;t miss the channel&apos;s posts.</p>
            <button type="button" disabled={membership.isPending} onClick={() => membership.mutate(false)}>
              {item.is_paid ? `Subscribe for ${item.monthly_price} ★` : "Subscribe"}
            </button>
          </div>
        )}

        {posts.isPending ? (
          <div className={styles.postsLoading} aria-label="Posts are loading"><span /><span /></div>
        ) : posts.isError ? (
          <div className={styles.inlineLoadError}>
            <span>{messageFrom(posts.error)}</span>
            <button type="button" onClick={() => posts.refetch()}>Retry</button>
          </div>
        ) : posts.data.length ? (
          <div className="post-stream pb-4">
            {posts.data.map((post) => (
              <PostCard key={post.id} post={post} showPinned />
            ))}
          </div>
        ) : (
          <div className={styles.postsEmpty}>
            <FileText size={25} />
            <strong>No posts yet</strong>
            <p>{canPublish ? "Start the conversation with the first post." : "The first post will appear here."}</p>
          </div>
        )}
      </section>
        </Tabs.Content>

        <Tabs.Content value="stories" className="panel-enter outline-none">
          {stories.isPending ? (
            <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
              <div className="skeleton aspect-[3/4] rounded-[16px]" />
              <div className="skeleton aspect-[3/4] rounded-[16px]" />
            </div>
          ) : stories.data?.length ? (
            <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
              {stories.data.map((story) => (
                <figure
                  key={story.id}
                  className="m-0 overflow-hidden rounded-[16px] bg-[#121216] bg-cover bg-center"
                >
                  <span
                    role="img"
                    aria-label={story.title}
                    className="block aspect-[3/4] bg-cover bg-center"
                    style={{ backgroundImage: `url("${sanitizeUrl(story.media_url)}")` }}
                  />
                  <figcaption className="truncate px-2 py-1.5 text-[12px] text-[var(--muted)]">
                    {story.title}
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <div className={styles.postsEmpty}>
              <Sparkles size={25} />
              <strong>No stories yet</strong>
              <p>
                {item.is_owner
                  ? "Add a channel story — subscribers will see it."
                  : "New channel stories will appear here."}
              </p>
            </div>
          )}
        </Tabs.Content>

        <Tabs.Content value="gifts" className="panel-enter outline-none">
          <div className={styles.postsEmpty}>
            <Gift size={25} />
            <strong>No gifts yet</strong>
            <p>
              {item.is_owner
                ? "Subscribers will be able to send gifts to the channel."
                : "Be the first to send a gift to the channel."}
            </p>
            {/* Honest about what this button does today: the collectible goes to the owner,
                because a channel cannot yet hold one of its own. */}
            {item.owner && !item.is_owner ? (
              <Link className={styles.joinButton} href={`/u/${item.owner.username}?gift=1`}>
Gift the owner
              </Link>
            ) : null}
          </div>
        </Tabs.Content>

        <Tabs.Content value="media" className="panel-enter outline-none">
          {mediaPosts.length ? (
            <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
              {mediaPosts.map((post) => (
                <span
                  key={post.id}
                  role="img"
                  aria-label={`Post media: ${post.content.slice(0, 60)}`}
                  className="block aspect-square rounded-[16px] bg-[#121216] bg-cover bg-center"
                  style={{ backgroundImage: `url("${sanitizeUrl(post.image_urls?.[0] ?? post.media_url ?? "")}")` }}
                />
              ))}
            </div>
          ) : (
            <div className={styles.postsEmpty}>
              <ImageIcon size={25} />
              <strong>No media yet</strong>
              <p>Images from the channel&apos;s posts will appear here.</p>
            </div>
          )}
        </Tabs.Content>

      </Tabs.Root>

      <ChannelMembersSheet slug={item.slug} open={showMembers} onOpenChange={setShowMembers} />
      {item.is_owner ? <PromoteSheet open={promoting} onOpenChange={setPromoting} channels={[item]} /> : null}
      {canManage ? (
        <ChannelSettingsDialog community={item} open={managing} onOpenChange={setManaging} />
      ) : (
        <CommunityReportSheet
          slug={item.slug}
          title={title}
          open={reporting}
          onOpenChange={setReporting}
        />
      )}
    </main>
  );
}

/** Background images come from user input, so only URL-safe characters survive. */
function sanitizeUrl(value: string) {
  return value.replace(/[^A-Za-z0-9\-._~:/?#@!$&()*+,;=%]/g, "");
}

function ChannelTab({ value, label }: { value: string; label: string }) {
  return (
    <Tabs.Trigger value={value} className="ch-tab">
      {label}
    </Tabs.Trigger>
  );
}

/** A site written without a scheme still opens as one. */
function websiteHref(value: string) {
  const clean = value.trim();
  return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
}

function ruPlural(count: number, one: string, few: string, many: string) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

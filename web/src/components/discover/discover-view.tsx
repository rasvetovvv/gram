"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Hash, Plus, Search, X } from "@/components/icons";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { nickStyle, profileTheme } from "@/lib/profile-color";
import type { CommunityCompact, Post, User } from "@/lib/types";
import { compactNumber } from "@/lib/utils";
import { PostCard } from "../feed/post-card";
import { MobileMenuButton } from "../navigation";
import { UserAvatar } from "../user-avatar";
import { VerifiedMark } from "../verified-mark";

type ResultTab = "top" | "people" | "posts" | "tags";

/** One channel row, whether it came from the full list or from a search. */
type ChannelRow = CommunityCompact & { category?: string | null; is_member?: boolean; is_paid?: boolean };

/**
 * Explore, as the reference lays it out: «Поиск», a pill search field that stays at the top,
 * then trending hashtags as chips, who to follow and channels — each list one rounded card.
 * Typing switches to results with «Топ / Люди / Посты / Теги» pills; «Топ» shows a few of
 * each with «Показать все» leading to the full tab.
 */
export function DiscoverView() {
  const params = useSearchParams();
  const router = useRouter();
  const { t } = useLocale();
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [debounced, setDebounced] = useState(query.trim());
  const [tab, setTab] = useState<ResultTab>("top");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 220);
    return () => clearTimeout(timer);
  }, [query]);

  const searching = debounced.length > 0;
  const communities = useQuery({ queryKey: ["communities"], queryFn: api.communities });
  const trends = useQuery({ queryKey: ["trends"], queryFn: () => api.trends(8) });
  const recommended = useQuery({ queryKey: ["recommended"], queryFn: api.recommendedUsers });
  const results = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => api.search(debounced),
    enabled: searching
  });
  const posts = useQuery({
    queryKey: ["search-posts", debounced],
    queryFn: () => api.feed({ q: debounced.replace(/^[@#]/, ""), limit: 30 }),
    enabled: searching
  });

  const channels: ChannelRow[] = searching
    ? results.data?.communities ?? []
    : (communities.data ?? []).slice(0, 6).map((community) => ({
        slug: community.slug,
        title: community.title,
        avatar_url: community.avatar_url ?? null,
        members_count: community.members_count,
        is_verified: Boolean(community.is_verified),
        owner_verified: Boolean(community.owner?.verified),
        category: community.category,
        is_member: community.is_member || community.is_owner,
        is_paid: community.is_paid
      }));
  const tags = results.data?.tags ?? [];
  const people = results.data?.people ?? [];
  const foundPosts = posts.data ?? [];

  function clear() {
    setQuery("");
    setDebounced("");
    setTab("top");
    router.replace("/discover");
    field.current?.focus();
  }

  return (
    <div className="mx-auto w-full max-w-[640px] pb-24 md:pb-10">
      <div className="flex items-center justify-between">
        <h1 className="explore-title">{t("Search")}</h1>
        <span className="pr-3 md:hidden">
          <MobileMenuButton />
        </span>
      </div>

      <div className="explore-search-bar">
        <label className="explore-search">
          <Search size={19} className="flex-none text-[#6d6d6d]" />
          <input
            ref={field}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              if (!event.target.value.trim()) setTab("top");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && query.trim()) router.replace(`/discover?q=${encodeURIComponent(query.trim())}`);
              if (event.key === "Escape") clear();
            }}
            placeholder={t("Search in GRAM")}
            aria-label={t("Search in GRAM")}
            enterKeyHint="search"
          />
          {query ? (
            <button type="button" className="explore-search-clear" onClick={clear} aria-label={t("Clear")}>
              <X size={14} strokeWidth={3} />
            </button>
          ) : null}
        </label>
        {searching ? (
          <div className="explore-tabs" role="tablist" aria-label={t("Results")}>
            {(
              [
                ["top", "Top"],
                ["people", "People"],
                ["posts", "Posts"],
                ["tags", "Tags"]
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                data-active={tab === value}
                className="explore-tab"
                onClick={() => setTab(value)}
              >
                {t(label)}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {searching ? (
        <div key={tab} className="rise-in">
          {tab === "top" ? (
            <>
              {tags.length ? (
                <ExploreSection title="Tags" onMore={tags.length > 4 ? () => setTab("tags") : undefined}>
                  <ListCard>{tags.slice(0, 4).map((trend) => <TagRow key={trend.tag} tag={trend.tag} count={trend.posts_count} />)}</ListCard>
                </ExploreSection>
              ) : null}
              {people.length ? (
                <ExploreSection title="People" onMore={people.length > 4 ? () => setTab("people") : undefined}>
                  <ListCard>{people.slice(0, 4).map((user) => <PersonRow key={user.id} user={user} />)}</ListCard>
                </ExploreSection>
              ) : null}
              {channels.length ? (
                <ExploreSection title="Communities">
                  <ListCard>{channels.map((channel) => <ChannelRowView key={channel.slug} channel={channel} />)}</ListCard>
                </ExploreSection>
              ) : null}
              {foundPosts.length ? (
                <ExploreSection title="Posts" onMore={foundPosts.length > 5 ? () => setTab("posts") : undefined}>
                  <PostList posts={foundPosts.slice(0, 5)} />
                </ExploreSection>
              ) : null}
              {!tags.length && !people.length && !channels.length && !foundPosts.length ? (
                <Empty loading={results.isLoading || posts.isLoading} query={debounced} />
              ) : null}
            </>
          ) : tab === "people" ? (
            people.length ? (
              <ListCard className="mt-3">{people.map((user) => <PersonRow key={user.id} user={user} />)}</ListCard>
            ) : (
              <Empty loading={results.isLoading} query={debounced} />
            )
          ) : tab === "posts" ? (
            foundPosts.length ? (
              <div className="mt-3">
                <PostList posts={foundPosts} />
              </div>
            ) : (
              <Empty loading={posts.isLoading} query={debounced} />
            )
          ) : tags.length ? (
            <ListCard className="mt-3">{tags.map((trend) => <TagRow key={trend.tag} tag={trend.tag} count={trend.posts_count} />)}</ListCard>
          ) : (
            <Empty loading={results.isLoading} query={debounced} />
          )}
        </div>
      ) : (
        <div className="rise-in">
          <ExploreSection title="Trending now">
            {trends.data?.length ? (
              <div className="flex flex-wrap gap-2 px-3 sm:px-4">
                {trends.data.map((trend) => (
                  <Link key={trend.tag} href={`/tags/${encodeURIComponent(trend.tag)}`} className="explore-chip">
                    <span className="text-[#6d6d6d]">#</span>
                    {trend.tag}
                    <span className="explore-chip-count">{compactNumber(trend.posts_count)}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="explore-note">{trends.isLoading ? t("Loading trends…") : t("No hashtag topics yet")}</p>
            )}
          </ExploreSection>

          <ExploreSection title="Who to follow">
            {recommended.isLoading ? (
              <Skeleton />
            ) : recommended.data?.length ? (
              <ListCard>{recommended.data.map((user) => <PersonRow key={user.id} user={user} popular />)}</ListCard>
            ) : (
              <p className="explore-note">{t("No one found")}</p>
            )}
          </ExploreSection>

          <ExploreSection title="Communities" href="/communities">
            <ListCard>
              <Link href="/communities?create=1" className="explore-row">
                <span className="explore-row-icon">
                  <Plus size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="explore-row-title">{t("Create a community")}</span>
                  <span className="explore-row-sub">{t("Publish for your subscribers")}</span>
                </span>
              </Link>
              {communities.isLoading ? (
                <div className="space-y-2 p-4">
                  <div className="skeleton h-12 rounded-[16px]" />
                  <div className="skeleton h-12 rounded-[16px]" />
                </div>
              ) : (
                channels.map((channel) => <ChannelRowView key={channel.slug} channel={channel} />)
              )}
            </ListCard>
          </ExploreSection>
        </div>
      )}
    </div>
  );
}

function ExploreSection({
  title,
  href,
  onMore,
  children
}: {
  title: string;
  href?: string;
  onMore?: () => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <section>
      <div className="explore-section-head">
        <h2 className="explore-label">{t(title)}</h2>
        {href ? (
          <Link href={href} className="explore-more">
            {t("Show all")}
          </Link>
        ) : onMore ? (
          <button type="button" className="explore-more" onClick={onMore}>
            {t("Show all")}
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function ListCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`explore-card ${className}`}>{children}</div>;
}

function TagRow({ tag, count }: { tag: string; count: number }) {
  const { t, locale } = useLocale();
  return (
    <Link href={`/tags/${encodeURIComponent(tag)}`} className="explore-row">
      <span className="explore-row-icon">
        <Hash size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="explore-row-title">#{tag}</span>
        <span className="explore-row-sub">
          {compactNumber(count)} {locale === "ru" ? ruPlural(count, "пост", "поста", "постов") : count === 1 ? t("post") : t("posts")}
        </span>
      </span>
      <ChevronRight size={18} className="flex-none text-[#6d6d6d]" />
    </Link>
  );
}

function PersonRow({ user, popular = false }: { user: User; popular?: boolean }) {
  const queryClient = useQueryClient();
  const { t } = useLocale();
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  // Search results carry no `is_me`, so the reader's own row is recognised by id.
  const mine = Boolean(user.is_me) || me.data?.id === user.id;
  const follow = useMutation({
    mutationFn: () => (user.is_following ? api.unfollow(user.username) : api.follow(user.username)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recommended"] }),
        queryClient.invalidateQueries({ queryKey: ["search"] }),
        queryClient.invalidateQueries({ queryKey: ["profile", user.username] })
      ]);
    }
  });
  return (
    <div className="explore-row">
      <Link href={`/u/${user.username}`} className="flex-none">
        <UserAvatar src={user.avatar_url} name={user.display_name} online={user.is_online} size={44} ringColor="transparent" />
      </Link>
      <Link href={`/u/${user.username}`} className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="explore-row-title truncate" style={nickStyle(user)}>
            {user.display_name}
          </span>
          {user.verified ? <VerifiedMark /> : null}
        </span>
        <span className="explore-row-sub">
          @{user.username}
          {popular ? ` · ${t("Popular profile")}` : ""}
        </span>
      </Link>
      {mine ? null : (
        <button
          type="button"
          className="explore-follow"
          data-following={user.is_following ? "true" : "false"}
          onClick={() => follow.mutate()}
          disabled={follow.isPending}
        >
          {user.is_following ? t("Following") : t("Subscribe")}
        </button>
      )}
    </div>
  );
}

function ChannelRowView({ channel }: { channel: ChannelRow }) {
  const queryClient = useQueryClient();
  const { t, locale } = useLocale();
  const join = useMutation({
    mutationFn: () => (channel.is_member ? api.leaveCommunity(channel.slug) : api.joinCommunity(channel.slug)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["communities"] })
  });
  const members =
    locale === "ru"
      ? `${compactNumber(channel.members_count)} ${ruPlural(channel.members_count, "подписчик", "подписчика", "подписчиков")}`
      : `${compactNumber(channel.members_count)} ${channel.members_count === 1 ? "subscriber" : "subscribers"}`;
  return (
    <div className="explore-row">
      <Link href={`/c/${channel.slug}`} className="relative size-11 flex-none overflow-hidden rounded-full bg-white/[0.06]">
        {channel.avatar_url ? (
          <Image src={channel.avatar_url} alt="" fill sizes="44px" className="object-cover" />
        ) : (
          <span className="grid h-full place-items-center text-base font-semibold text-[#f7f7f7]">{channel.title.slice(0, 1).toUpperCase()}</span>
        )}
      </Link>
      <Link href={`/c/${channel.slug}`} className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="explore-row-title truncate">{channel.title}</span>
          {channel.is_verified ? <VerifiedMark /> : null}
        </span>
        <span className="explore-row-sub">
          {members}
          {channel.category ? ` · ${channel.category}` : ""}
        </span>
      </Link>
      {/* A paid channel is joined on its own page, where the price is shown first. */}
      {channel.is_member === undefined || channel.is_paid ? null : (
        <button
          type="button"
          className="explore-follow"
          data-following={channel.is_member ? "true" : "false"}
          onClick={() => join.mutate()}
          disabled={join.isPending}
        >
          {channel.is_member ? t("Following") : t("Subscribe")}
        </button>
      )}
    </div>
  );
}

/** Posts as the reference shows them in results: separate rounded cards, tinted by the author. */
function PostList({ posts }: { posts: Post[] }) {
  return (
    <div className="grid gap-2 px-2 sm:px-3">
      {posts.map((post) => {
        const theme = profileTheme(post.author.profile_color);
        const tinted = theme.slug !== "default";
        return (
          <div
            key={post.id}
            className="wall-post"
            data-tinted={tinted ? "true" : "false"}
            style={{ "--wall-tint": tinted ? theme.to : "transparent" } as CSSProperties}
          >
            <PostCard post={post} />
          </div>
        );
      })}
    </div>
  );
}

function Empty({ loading, query }: { loading: boolean; query: string }) {
  const { t } = useLocale();
  if (loading) return <Skeleton />;
  return (
    <div className="explore-empty">
      <Search size={30} />
      <strong>{t("Nothing found")}</strong>
      <span>
        {t("No results for")} «{query}»
      </span>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="explore-card space-y-2 p-4">
      <div className="skeleton h-11 rounded-[14px]" />
      <div className="skeleton h-11 rounded-[14px]" />
      <div className="skeleton h-11 rounded-[14px]" />
    </div>
  );
}

function ruPlural(count: number, one: string, few: string, many: string) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

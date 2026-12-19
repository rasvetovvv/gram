"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Megaphone, Plus, Search, Users, X } from "@/components/icons";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { useLocale } from "@/lib/i18n";
import { socialApi } from "@/lib/social-api";
import type { Community } from "@/lib/social-types";
import { BottomSheet } from "../ui/bottom-sheet";
import { useToast } from "../ui/toast";
import { VerifiedMark } from "../verified-mark";
import styles from "./communities.module.css";
import { NewChannelDialog } from "./new-channel-dialog";


export function communityTitle(community: Community) {
  return community.title || community.name;
}

export function CommunityAvatar({ community, size = "large" }: { community: Community; size?: "small" | "large" }) {
  const title = communityTitle(community);
  return (
    <span className={styles.avatar} data-size={size} data-seed={community.slug.length % 4}>
      {community.avatar_url ? <span className={styles.avatarImage} style={{ backgroundImage: `url("${community.avatar_url.replace(/["\\\n\r]/g, "")}")` }} /> : null}
      <span className={styles.avatarFallback}>{title.slice(0, 2).toUpperCase()}</span>
    </span>
  );
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Couldn't complete the action";
}

export function CommunitiesDirectory() {
  const queryClient = useQueryClient();
  const params = useSearchParams();
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(params.get("create") === "1");
  const deferredQuery = useDeferredValue(query);

  const communities = useQuery({ queryKey: ["communities"], queryFn: () => socialApi.communities() });

  const membership = useMutation({
    mutationFn: ({ slug, joined }: { slug: string; joined: boolean }) =>
      joined ? socialApi.leaveCommunity(slug) : socialApi.joinCommunity(slug),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["communities"] });
    }
  });

  const visibleCommunities = useMemo(() => {
    const scoped = communities.data ?? [];
    const needle = deferredQuery.trim().toLocaleLowerCase("ru-RU").replace(/^@/, "");
    if (!needle) return scoped;
    return scoped.filter((community) =>
      `${communityTitle(community)} ${community.slug} ${community.description}`
        .toLocaleLowerCase("ru-RU")
        .includes(needle)
    );
  }, [communities.data, deferredQuery]);

  const { t, locale } = useLocale();
  const [category, setCategory] = useState<string>("all");
  const [promoteOpen, setPromoteOpen] = useState(false);
  const all = useMemo(() => communities.data ?? [], [communities.data]);
  const mine = all.filter((community) => community.is_owner);
  // Categories as their owners wrote them, most used first — the reference's chip row.
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const community of all) {
      const name = community.category?.trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [all]);
  const filtering = Boolean(deferredQuery.trim()) || category !== "all";
  const filtered = visibleCommunities.filter((community) =>
    category === "all" ? true : category === "mine" ? community.is_member || community.is_owner : community.category?.trim() === category
  );
  const promoted = all.filter((community) => community.is_promoted);
  const growing = all
    .filter((community) => (community.weekly_growth ?? 0) > 0)
    .sort((a, b) => (b.weekly_growth ?? 0) - (a.weekly_growth ?? 0))
    .slice(0, 8);
  const popular = [...all].sort((a, b) => b.members_count - a.members_count).slice(0, 30);
  const fresh = [...all].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);

  const join = (community: Community) => membership.mutate({ slug: community.slug, joined: community.is_member });
  const pending = (community: Community) => membership.isPending && membership.variables?.slug === community.slug;
  const subscribers = (count: number) =>
    locale === "ru" ? `${count.toLocaleString("ru-RU")} ${ruPlural(count, "подписчик", "подписчика", "подписчиков")}` : `${count.toLocaleString("en-US")} ${count === 1 ? "subscriber" : "subscribers"}`;

  return (
    <main className="mx-auto w-full max-w-[744px] pb-24 md:pb-10">
      <header className="flex items-center justify-between gap-3 px-4 pb-1 pt-4 sm:px-5">
        <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.01em] text-[#f7f7f7]">{t("Communities")}</h1>
        <button className="chn-create" type="button" onClick={() => setCreateOpen(true)}>
          <Plus size={17} /> {t("Create")}
        </button>
      </header>
      <p className="m-0 px-4 text-[14.5px] leading-[21px] text-[#8a8a8a] sm:px-5">
        {t("Join a community to see its posts in your feed.")}
      </p>

      <div className="chn-sticky">
        <label className="explore-search">
          <Search size={19} className="flex-none text-[#6d6d6d]" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search communities")}
            aria-label={t("Search communities")}
          />
          {query ? (
            <button type="button" className="explore-search-clear" onClick={() => setQuery("")} aria-label={t("Clear")}>
              <X size={14} strokeWidth={3} />
            </button>
          ) : null}
        </label>
        <div className="chn-chips" role="tablist" aria-label={t("Categories")}>
          {[
            ["all", t("All")],
            ["mine", t("Mine")],
            ...categories.map((name) => [name, name])
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={category === value}
              data-active={category === value}
              className="chn-chip"
              onClick={() => setCategory(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {communities.isPending ? (
        <div className="explore-card mt-3 space-y-2 p-4">
          <div className="skeleton h-14 rounded-[14px]" />
          <div className="skeleton h-14 rounded-[14px]" />
          <div className="skeleton h-14 rounded-[14px]" />
        </div>
      ) : communities.isError ? (
        <div className="explore-empty">
          <Users size={30} />
          <strong>{t("Couldn't load communities")}</strong>
          <span>{messageFrom(communities.error)}</span>
          <button type="button" className="chn-follow mt-2" onClick={() => communities.refetch()}>{t("Try again")}</button>
        </div>
      ) : filtering ? (
        filtered.length ? (
          <div key={`${category}-${deferredQuery}`} className="explore-card rise-in mt-3">
            {filtered.map((community) => (
              <ChannelRow key={community.id} community={community} meta={subscribers(community.members_count)} onJoin={() => join(community)} pending={pending(community)} />
            ))}
          </div>
        ) : (
          <div className="explore-empty">
            <Search size={30} />
            <strong>{t("Nothing found")}</strong>
            <span>{t("Try another search or create your own community.")}</span>
          </div>
        )
      ) : (
        <div className="rise-in">
          <ExploreHead title={t("Promoted communities")} />
          <div className="chn-cards">
            {promoted.map((community) => (
              <ChannelCard key={community.id} community={community} meta={subscribers(community.members_count)} onJoin={() => join(community)} pending={pending(community)} />
            ))}
            <button
              type="button"
              className="chn-card chn-card-yours"
              onClick={() => (mine.length ? setPromoteOpen(true) : setCreateOpen(true))}
            >
              <span className="chn-yours-icon"><Megaphone size={24} /></span>
              <strong>{t("Your community could be here")}</strong>
              <span>{t("Create a community and promote it for stars.")}</span>
              <span className="chn-yours-action">{mine.length ? t("Promote a community") : t("Create a community")}</span>
            </button>
          </div>

          {growing.length ? (
            <>
              <ExploreHead title={t("Growing this week")} />
              <div className="explore-card">
                {growing.map((community) => (
                  <ChannelRow
                    key={community.id}
                    community={community}
                    meta={
                      <>
                        <span className="text-[#62d48a]">+{subscribers(community.weekly_growth ?? 0)}</span> {t("this week")}
                      </>
                    }
                    onJoin={() => join(community)}
                    pending={pending(community)}
                  />
                ))}
              </div>
            </>
          ) : null}

          <ExploreHead title={t("Popular")} />
          <div className="explore-card">
            {popular.map((community, index) => (
              <ChannelRow
                key={community.id}
                community={community}
                rank={index + 1}
                meta={
                  <>
                    {subscribers(community.members_count)}
                    {community.category ? ` · ${community.category}` : ""}
                  </>
                }
                onJoin={() => join(community)}
                pending={pending(community)}
              />
            ))}
          </div>

          <ExploreHead title={t("New communities")} />
          <div className="chn-cards">
            {fresh.map((community) => (
              <ChannelCard key={community.id} community={community} meta={subscribers(community.members_count)} onJoin={() => join(community)} pending={pending(community)} />
            ))}
          </div>
        </div>
      )}
      {membership.isError ? <p className={styles.pageError} role="alert">{messageFrom(membership.error)}</p> : null}
      <NewChannelDialog open={createOpen} onOpenChange={setCreateOpen} />
      <PromoteSheet open={promoteOpen} onOpenChange={setPromoteOpen} channels={mine} />
    </main>
  );
}

function ExploreHead({ title }: { title: string }) {
  return (
    <div className="explore-section-head">
      <h2 className="explore-label">{title}</h2>
    </div>
  );
}

/** A deterministic colour band for a channel without a cover, so every card has one of its own. */
function bandFor(community: Community) {
  if (community.cover_url) return { backgroundImage: `url("${community.cover_url.replace(/["\\\n\r]/g, "")}")`, backgroundSize: "cover", backgroundPosition: "center" };
  let hash = 0;
  for (const char of community.slug) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return { background: `linear-gradient(135deg, hsl(${hash} 42% 30%), hsl(${(hash + 40) % 360} 38% 16%))` };
}

function JoinButton({ community, onJoin, pending, wide = false }: { community: Community; onJoin: () => void; pending: boolean; wide?: boolean }) {
  const { t } = useLocale();
  if (community.is_owner) {
    return (
      <span className={`chn-follow${wide ? " w-full" : ""}`} data-state="owner">
        <Check size={15} /> {t("Owner")}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`chn-follow${wide ? " w-full" : ""}`}
      data-state={community.is_member ? "joined" : "idle"}
      disabled={pending}
      onClick={(event) => {
        event.preventDefault();
        onJoin();
      }}
    >
      {community.is_member ? t("Following") : community.is_paid ? `${t("Subscribe")} · ${community.monthly_price} ★` : t("Subscribe")}
    </button>
  );
}

function PromotedBadge() {
  const { t } = useLocale();
  return (
    <span className="chn-badge">
      <Megaphone size={12} /> {t("Promoted")}
    </span>
  );
}

function ChannelCard({ community, meta, onJoin, pending }: { community: Community; meta: React.ReactNode; onJoin: () => void; pending: boolean }) {
  return (
    <Link href={`/c/${community.slug}`} className="chn-card">
      <span className="chn-card-band" style={bandFor(community)} />
      {community.is_promoted ? <span className="absolute right-2 top-2"><PromotedBadge /></span> : null}
      <span className="flex flex-1 flex-col px-3.5 pb-3.5">
        <span className="chn-card-avatar"><CommunityAvatar community={community} /></span>
        <span className="mt-2 flex min-w-0 items-center gap-1">
          <span className="truncate text-[15px] font-semibold text-[#f7f7f7]">{communityTitle(community)}</span>
          {community.is_verified ? <VerifiedMark size={15} /> : null}
        </span>
        <span className="text-[13.5px] text-[#949494]">{meta}</span>
        {community.description ? <span className="chn-card-text">{community.description}</span> : null}
        <span className="mt-auto pt-3">
          <JoinButton community={community} onJoin={onJoin} pending={pending} wide />
        </span>
      </span>
    </Link>
  );
}

function ChannelRow({
  community,
  meta,
  rank,
  onJoin,
  pending
}: {
  community: Community;
  meta: React.ReactNode;
  rank?: number;
  onJoin: () => void;
  pending: boolean;
}) {
  return (
    <Link href={`/c/${community.slug}`} className="explore-row">
      {rank ? <span className="w-5 shrink-0 text-center text-[15px] font-semibold tabular-nums text-[#949494]">{rank}</span> : null}
      <span className="chn-row-avatar"><CommunityAvatar community={community} /></span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <span className="explore-row-title truncate">{communityTitle(community)}</span>
          {community.is_verified ? <VerifiedMark size={15} /> : null}
        </span>
        <span className="explore-row-sub">{meta}</span>
        {community.is_promoted ? (
          <span className="mt-0.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-[#949494]">
            <Megaphone size={12} /> <PromotedLabel />
          </span>
        ) : null}
      </span>
      <JoinButton community={community} onJoin={onJoin} pending={pending} />
    </Link>
  );
}

function PromotedLabel() {
  const { t } = useLocale();
  return <>{t("Promoted")}</>;
}

/** Pick one of your channels and a length; the price is the server's and is charged in stars. */
export function PromoteSheet({ open, onOpenChange, channels }: { open: boolean; onOpenChange: (open: boolean) => void; channels: Community[] }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [slug, setSlug] = useState<string | null>(null);
  const [days, setDays] = useState<1 | 3 | 7>(7);
  const chosen = channels.find((community) => community.slug === slug) ?? channels[0];
  const promote = useMutation({
    mutationFn: () => socialApi.promoteCommunity(chosen!.slug, days),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] })
      ]);
      onOpenChange(false);
      notify(t("Community promotion started"), { variant: "success" });
    },
    onError: (error: Error) => notify(t("Couldn't promote"), { variant: "error", detail: error.message })
  });
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("Promote a community")}
      description={t("Promoted communities appear first in the directory.")}
      footer={
        <button className="chn-follow h-11 w-full text-[15px]" type="button" disabled={!chosen || promote.isPending} onClick={() => promote.mutate()}>
          {promote.isPending ? t("Promoting…") : `${t("Promote for")} ${PROMOTION_PRICES[days]} ★`}
        </button>
      }
    >
      <h2 className="m-0 text-[19px] font-bold">{t("Promote a community")}</h2>
      <p className="mb-3 mt-1 text-[14px] text-[#949494]">{t("Promoted communities appear first in the directory.")}</p>
      <div className="explore-card !mx-0">
        {channels.map((community) => (
          <button
            key={community.id}
            type="button"
            className="explore-row w-full text-left"
            aria-pressed={chosen?.slug === community.slug}
            onClick={() => setSlug(community.slug)}
          >
            <span className="chn-row-avatar"><CommunityAvatar community={community} /></span>
            <span className="min-w-0 flex-1">
              <span className="explore-row-title truncate">{communityTitle(community)}</span>
              <span className="explore-row-sub">@{community.slug}</span>
            </span>
            {chosen?.slug === community.slug ? <Check size={18} className="text-[#8e9bff]" /> : null}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {([1, 3, 7] as const).map((value) => (
          <button key={value} type="button" className="chn-duration" data-active={days === value} onClick={() => setDays(value)}>
            <strong>{value} {t(value === 1 ? "day" : value === 3 ? "days (few)" : "days")}</strong>
            <span>{PROMOTION_PRICES[value]} ★</span>
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}

/** Mirrors `CHANNEL_PROMOTION_PRICES` in `api/app/main.py`; the server charges its own figure. */
const PROMOTION_PRICES = { 1: 100, 3: 250, 7: 500 } as const;

function ruPlural(count: number, one: string, few: string, many: string) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, LockKeyhole, Megaphone, Plus, Search, Users, X } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useLocale } from "@/lib/i18n";
import { socialApi } from "@/lib/social-api";
import type { Community } from "@/lib/social-types";
import { BottomSheet } from "../ui/bottom-sheet";
import { useToast } from "../ui/toast";
import { VerifiedMark } from "../verified-mark";
import styles from "./communities.module.css";

const communitySchema = z
  .object({
    title: z.string().trim().min(3, "At least 3 characters").max(48, "No more than 48 characters"),
    slug: z
      .string()
      .trim()
      .min(3, "At least 3 characters")
      .max(32, "No more than 32 characters")
      .regex(/^[a-z][a-z0-9_-]+$/, "Start with a letter; then Latin letters, digits, _ or -"),
    description: z.string().trim().min(10, "Tell us a little more about the community").max(400),
    is_paid: z.boolean(),
    monthly_price: z.number().int().min(0).max(10000)
  })
  .superRefine((value, context) => {
    if (value.is_paid && value.monthly_price < 5) {
      context.addIssue({ code: "custom", path: ["monthly_price"], message: "From 5 stars per month" });
    }
  });

type CommunityForm = z.infer<typeof communitySchema>;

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
  const router = useRouter();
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

  const form = useForm<CommunityForm>({
    resolver: zodResolver(communitySchema),
    defaultValues: {
      title: "",
      slug: "",
      description: "",
      is_paid: false,
      monthly_price: 25
    }
  });

  const createCommunity = useMutation({
    mutationFn: socialApi.createCommunity,
    onSuccess: async (community) => {
      await queryClient.invalidateQueries({ queryKey: ["communities"] });
      setCreateOpen(false);
      form.reset();
      router.push(`/c/${community.slug}`);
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
        <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.01em] text-[#f7f7f7]">{t("Channels")}</h1>
        <button className="chn-create" type="button" onClick={() => setCreateOpen(true)}>
          <Plus size={17} /> {t("Create")}
        </button>
      </header>
      <p className="m-0 px-4 text-[14.5px] leading-[21px] text-[#8a8a8a] sm:px-5">
        {t("Follow authors and topics — new channel posts arrive in your feed.")}
      </p>

      <div className="chn-sticky">
        <label className="explore-search">
          <Search size={19} className="flex-none text-[#6d6d6d]" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search channels")}
            aria-label={t("Search channels")}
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
          <strong>{t("Couldn't load channels")}</strong>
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
            <span>{t("Try another search or create a channel yourself.")}</span>
          </div>
        )
      ) : (
        <div className="rise-in">
          <ExploreHead title={t("Promoted channels")} />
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
              <strong>{t("Your channel could be here")}</strong>
              <span>{t("Create a channel and promote it for stars.")}</span>
              <span className="chn-yours-action">{mine.length ? t("Promote a channel") : t("Create a channel")}</span>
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

          <ExploreHead title={t("New channels")} />
          <div className="chn-cards">
            {fresh.map((community) => (
              <ChannelCard key={community.id} community={community} meta={subscribers(community.members_count)} onJoin={() => join(community)} pending={pending(community)} />
            ))}
          </div>
        </div>
      )}
      {membership.isError ? <p className={styles.pageError} role="alert">{messageFrom(membership.error)}</p> : null}
      <BottomSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="New community"
        description="You can change the name, address and access rules later."
        headerRight={
          <Dialog.Close className={styles.iconButton} aria-label="Close"><X size={20} /></Dialog.Close>
        }
        footer={
          <>
            {createCommunity.isError ? <div className="pb-2"><p className={styles.formError} role="alert">{messageFrom(createCommunity.error)}</p></div> : null}
            {/* The submit control is pinned to the sheet footer, so it reaches the form by id. */}
            <button className={`${styles.primaryButton} w-full`} type="submit" form="create-community-form" disabled={createCommunity.isPending}>
              {createCommunity.isPending ? "Creating…" : "Create community"}
            </button>
          </>
        }
      >
        <div className={styles.dialogHeading}>
          <div>
            <h2>New community</h2>
            <p>You can change the name, address and access rules later.</p>
          </div>
        </div>
        <form
          id="create-community-form"
          className={styles.communityForm}
          onSubmit={form.handleSubmit((values) => createCommunity.mutate(values))}
        >
          <label>
            <span>Name</span>
            <input
              autoFocus
              placeholder="For example, Quiet Typography"
              aria-invalid={Boolean(form.formState.errors.title)}
              {...form.register("title", {
                onChange: (event) => {
                  if (!form.formState.dirtyFields.slug) {
                    form.setValue(
                      "slug",
                      event.target.value
                        .toLowerCase()
                        .replace(/\s+/g, "_")
                        .replace(/[^a-z0-9_]/g, "")
                        .slice(0, 32)
                    );
                  }
                }
              })}
            />
            {form.formState.errors.title ? <small role="alert">{form.formState.errors.title.message}</small> : null}
          </label>
          <label>
            <span>Address</span>
            <span className={styles.slugField}><b>gram.app/</b><input placeholder="quiet_type" {...form.register("slug")} /></span>
            {form.formState.errors.slug ? <small role="alert">{form.formState.errors.slug.message}</small> : null}
          </label>
          <label>
            <span>Description</span>
            <textarea rows={4} placeholder="What this space is about and who it's for" {...form.register("description")} />
            {form.formState.errors.description ? <small role="alert">{form.formState.errors.description.message}</small> : null}
          </label>
          <div className={styles.accessRow}>
            <span>
              <LockKeyhole size={18} />
              <span><strong>Paid access <em>Soon</em></strong><small>Not yet available for new communities</small></span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked="false"
              aria-label="Paid access isn't available yet"
              className={styles.switch}
              disabled
            ><i /></button>
          </div>
        </form>
      </BottomSheet>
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
function PromoteSheet({ open, onOpenChange, channels }: { open: boolean; onOpenChange: (open: boolean) => void; channels: Community[] }) {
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
      notify(t("The channel is promoted"), { variant: "success" });
    },
    onError: (error: Error) => notify(t("Couldn't promote"), { variant: "error", detail: error.message })
  });
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("Promote a channel")}
      description={t("Promoted channels are shown first on the channels page.")}
      footer={
        <button className="chn-follow h-11 w-full text-[15px]" type="button" disabled={!chosen || promote.isPending} onClick={() => promote.mutate()}>
          {promote.isPending ? t("Promoting…") : `${t("Promote for")} ${PROMOTION_PRICES[days]} ★`}
        </button>
      }
    >
      <h2 className="m-0 text-[19px] font-bold">{t("Promote a channel")}</h2>
      <p className="mb-3 mt-1 text-[14px] text-[#949494]">{t("Promoted channels are shown first on the channels page.")}</p>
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

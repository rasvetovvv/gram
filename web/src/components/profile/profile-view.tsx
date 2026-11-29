"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Popover from "@radix-ui/react-popover";
import * as Tabs from "@radix-ui/react-tabs";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Clock,
  FileText,
  AtSign,
  Copy,
  ChevronLeft,
  Crown,
  Edit3,
  ExternalLink,
  Flag,
  Ban,
  EyeOff,
  Flame,
  Gift as GiftIcon,
  Globe,
  Code2,
  Grid3X3,
  ImageIcon,
  Link2,
  Lock,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Pause,
  Phone,
  Pin,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Reply,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  UsersRound,
  X,
  Sticker as StickerIcon
} from "@/components/icons";
import Image from "next/image";
import Link from "next/link";
import { NameMarks } from "../name-marks";
import { useRouter, useSearchParams } from "next/navigation";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { API_URL, ApiError, api } from "@/lib/api";
import type { Community, Post, ProfileReply, User } from "@/lib/types";
import { presenceText, statusLine } from "@/lib/presence";
import { numberDigitStyle, profileTheme, themeGradient, nickStyle } from "@/lib/profile-color";
import { compactNumber, isVideoUrl, relativeTime } from "@/lib/utils";
import { GiftCard, GiftDetailTrigger, type RichGift } from "../gifts/gift-gallery";
import { UserReportSheet } from "./user-report-sheet";
import { GiftImage, giftArtProps } from "../gifts/gift-image";
import { GiftPurchaseSheet } from "../gifts/gift-purchase-sheet";
import { PostCard } from "../feed/post-card";
import { ProfileWall } from "./profile-wall";
import { UserAvatar } from "../user-avatar";
import { PremiumMark } from "../premium-mark";
import { AdminMark, AdminMarkExplained } from "../admin-mark";
import { VerifiedMark, VerifiedMarkExplained } from "../verified-mark";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { StaffUserControls } from "../admin/staff-controls";
import { ProfileStoryGrid } from "../stories/profile-story-grid";
import { StoryComposer } from "../stories/story-composer";
import { useToast } from "../ui/toast";
import { NoteDialog } from "./note-dialog";
import { BadgeStrip } from "./badge-detail";
import { BadgePickerSheet } from "./badge-picker-sheet";
import { CoverGiftsSheet } from "./cover-gifts-sheet";
import { GiftContextMenu } from "./gift-context-menu";
import { ProfileEditSheet } from "./profile-edit-sheet";
import { BalanceCard, BalancePill } from "./balance-card";
import { ProfileViewsButton } from "./profile-views";
import { StickerLayer, StickerTray, useStickerEditor } from "./stickers";
import { AmbientEffect, CursorTrail } from "./profile-effects";
import { avatarRing, cardFrame, cardPattern, levelColor, namePlate, profileIcons, profileLayout, profileTint } from "@/lib/profile-looks";
import { ConnectionsDialog, ProfileQrDialog } from "./profile-overlays";
import { RelatedUsernames } from "./username-ownership";
import { RatingBadge } from "./rating-badge";
import { useUiStore } from "@/store/ui";
import { useLocale } from "@/lib/i18n";

type RichProfile = User & {
  featured_gift_id?: string | null;
  name_gift_id?: string | null;
};

type ConnectionTab = "followers" | "following";

/** Secondary profile actions in the reference are outlined circles, not filled chips. */
const OUTLINE_ACTION =
  "inline-grid size-9 flex-none place-items-center rounded-full border border-[#3f3f46] bg-transparent text-[var(--ink)] transition-colors hover:bg-white/5 disabled:opacity-60";

/** Tab ids the URL may name; anything else falls back to the posts tab. */
const PROFILE_TABS = ["wall", "posts", "stories", "replies", "media", "gifts"];

export function ProfileView({ username }: { username: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [feedback, setFeedback] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connectionTab, setConnectionTab] = useState<ConnectionTab>("followers");
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [storyUploadOpen, setStoryUploadOpen] = useState(false);
  const [badgePickerOpen, setBadgePickerOpen] = useState(false);
  const [songPlaying, setSongPlaying] = useState(false);
  /**
   * The tab can arrive in the URL, so "My stories" in the feed menu can land on the right
   * section instead of the visitor hunting for it.
   */
  const requestedTab = searchParams.get("tab");
  // Until a tab is picked, the wall leads when the profile has one, as on the reference.
  const { t: tr, locale } = useLocale();
  const [pickedTab, setTab] = useState<string | null>(
    requestedTab && PROFILE_TABS.includes(requestedTab) ? requestedTab : null
  );
  const [giftSheetOpen, setGiftSheetOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelSubOpen, setCancelSubOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { notify } = useToast();
  const openPremium = useUiStore((state) => state.openPremium);
  const [coverSheet, setCoverSheet] = useState(false);
  // On phones the reference hides the compact bar until the cover scrolls away and puts
  // navigation on top of the cover instead.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 120);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const profileQuery = useQuery({ queryKey: ["profile", username], queryFn: () => api.profile(username) });
  const meQuery = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const profile = profileQuery.data as RichProfile | undefined;
  const canonicalUsername = profile?.username ?? username;
  // A closed account answers 403 on every content endpoint, so the tabs are not even asked:
  // one lock panel says it once instead of four identical errors saying it four times.
  const contentOpen = profile?.can_view_content !== false;
  const wallShown = profile?.wall_enabled !== false;
  const tab = pickedTab ?? (wallShown ? "wall" : "posts");
  const enabled = Boolean(profile) && contentOpen;
  const giftsQuery = useQuery({ queryKey: ["gifts", canonicalUsername], queryFn: () => api.gifts(canonicalUsername), enabled });
  const feedQuery = useQuery({ queryKey: ["feed", canonicalUsername], queryFn: () => api.feed({ author: canonicalUsername, limit: 100 }), enabled });
  const storiesQuery = useQuery({ queryKey: ["profile-stories", canonicalUsername], queryFn: () => api.profileStories(canonicalUsername), enabled });
  const repliesQuery = useQuery({ queryKey: ["profile-replies", canonicalUsername], queryFn: () => api.profileReplies(canonicalUsername), enabled });
  /*
   * A profile may advertise a few of its owner's communities, so the cards are one query per
   * slug rather than one query for "the" community. Someone the owner blocked sees none of the
   * page's content, these cards included.
   */
  const featuredSlugs = (
    profile?.featured_community_slugs?.length
      ? profile.featured_community_slugs
      : profile?.featured_community_slug
        ? [profile.featured_community_slug]
        : []
  ).slice(0, 3);
  const communityQueries = useQueries({
    queries: featuredSlugs.map((slug) => ({
      queryKey: ["profile-community", slug],
      queryFn: () => api.community(slug),
      enabled: contentOpen
    }))
  });
  const communityPostsQueries = useQueries({
    queries: featuredSlugs.map((slug) => ({
      queryKey: ["profile-community-posts", slug],
      queryFn: () => api.communityPosts(slug),
      enabled: contentOpen
    }))
  });

  const isMe = Boolean(profile && (profile.is_me || meQuery.data?.id === profile.id));
  // Stickers on the card: everyone sees them; the owner can switch the card into decorating.
  const stickerEditor = useStickerEditor(profile, "profile");
  const gifts = useMemo(() => (giftsQuery.data ?? []) as RichGift[], [giftsQuery.data]);
  /*
   * The server already answers "what is on this page": the person's own posts and whatever they
   * reposted. Filtering by author here threw the reposts away — a repost is someone else's post
   * by definition — so the button moved a counter and showed nothing.
   */
  const posts = useMemo(() => feedQuery.data ?? [], [feedQuery.data]);
  const stories = storiesQuery.data ?? [];
  const replies = repliesQuery.data ?? [];
  const featuredGift = gifts.find((gift) => gift.id === profile?.featured_gift_id || gift.id === profile?.featured_gift?.id) ?? (profile?.featured_gift as RichGift | null | undefined);
  const nameGift = gifts.find((gift) => gift.id === profile?.name_gift_id || gift.id === profile?.name_gift?.id) ?? (profile?.name_gift as RichGift | null | undefined);
  /**
   * Owned collectibles surface next to the name even before the owner pins one, which is
   * how the reference behaves — an empty slot would otherwise hide a real collection.
   */
  const rankedGifts = useMemo(() => {
    const order: Record<string, number> = { mythic: 4, legendary: 3, epic: 2, rare: 1 };
    return [...gifts].sort(
      (a, b) =>
        (order[b.rarity] ?? 0) - (order[a.rarity] ?? 0) ||
        (b.value_stars ?? 0) - (a.value_stars ?? 0) ||
        a.serial_number - b.serial_number
    );
  }, [gifts]);
  const identityGift = nameGift ?? featuredGift ?? rankedGifts[0];
  /*
   * Only what the owner put there. It used to be the pinned gift plus the two most valuable
   * ones, which meant a visitor saw a ranking the owner never chose and could not remove.
   */
  const coverGifts = ((profile?.cover_gifts ?? []) as RichGift[]).slice(0, 4);
  const tabGifts = useMemo(() => {
    const seen = new Set<string>();
    return rankedGifts.filter((gift) => (seen.has(gift.slug) ? false : seen.add(gift.slug))).slice(0, 3);
  }, [rankedGifts]);

  const mediaPosts = useMemo(() => posts.filter((post) => post.media_url), [posts]);
  // Tabs, related handles and the active-tab bar all echo the profile's colour scheme.
  const tabAccent = themeGradient(profile?.profile_color);

  const follow = useMutation({
    // A closed account turns a follow into a request, so the same button covers three states:
    // ask, wait (press again to withdraw), and unfollow.
    mutationFn: () =>
      profile?.is_following || profile?.follow_requested
        ? api.unfollow(canonicalUsername)
        : api.follow(canonicalUsername),
    onSuccess: async (result) => {
      const withdrew = Boolean(profile?.follow_requested);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile", username] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["profile-connections", canonicalUsername] })
      ]);
      setFeedback(
        result.requested
          ? `Request sent to @${canonicalUsername} — awaiting a reply`
          : result.is_following
            ? `You're now following @${canonicalUsername}`
            : withdrew
              ? "Request withdrawn"
              : "Unfollowed"
      );
    }
  });
  const subscription = useMutation({
    mutationFn: () => profile?.is_subscribed
      ? api.unsubscribe(canonicalUsername)
      : api.subscribe(canonicalUsername, profile?.subscription_price_stars ?? 50),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["profile", username] }), queryClient.invalidateQueries({ queryKey: ["me"] })]);
      setFeedback(profile?.is_subscribed ? "Paid subscription cancelled" : "Paid subscription started");
    }
  });
  const directChat = useMutation({
    mutationFn: () => api.directChat(canonicalUsername),
    onSuccess: (chat) => router.push(`/chats?chat=${chat.id}`)
  });
  const showcase = useMutation({
    mutationFn: ({ giftId, slot }: { giftId: string; slot: "featured" | "name" }) => api.updateShowcase(slot === "featured" ? { featured_gift_id: giftId } : { name_gift_id: giftId }),
    onSuccess: async (_, variables) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["profile", username] }), queryClient.invalidateQueries({ queryKey: ["me"] })]);
      setFeedback(variables.slot === "featured" ? "Gift pinned to your header" : "Gift now shows next to your name");
    }
  });

  if (profileQuery.isLoading) return <ProfileSkeleton />;
  if (!profile) {
    const missing = profileQuery.error instanceof ApiError && profileQuery.error.status === 404;
    return <div className="empty-state"><UsersRound className="mx-auto mb-3 text-[var(--primary-strong)]" /><p className="font-bold text-white">{missing ? "Profile not found" : "Couldn't open profile"}</p><p>{missing ? "The user may have changed their username." : profileQuery.error?.message ?? "Check your connection and try again."}</p><div className="mt-4 flex justify-center gap-2">{!missing ? <button className="quiet-button" onClick={() => profileQuery.refetch()}><RefreshCw size={17} />Retry</button> : null}<Link href="/discover" className="quiet-button">Search</Link></div></div>;
  }

  function openConnections(tab: ConnectionTab) {
    setConnectionTab(tab);
    setConnectionsOpen(true);
  }

  async function shareProfile() {
    const url = `${window.location.origin}/u/${profile!.username}`;
    try {
      if (navigator.share) await navigator.share({ title: `${profile!.display_name} on GRAM`, url });
      else {
        await navigator.clipboard.writeText(url);
        notify("Profile link copied");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setFeedback("Couldn't share profile");
    }
  }

  async function copyUsername() {
    const handle = `@${profile!.username}`;
    try {
      await navigator.clipboard.writeText(handle);
    } catch {
      // Clipboard access can be denied; say so rather than showing a false confirmation.
      notify("Couldn't copy username");
      return;
    }
    notify(`${handle} copied`);
    // A toast alone is easy to miss next to the tapped handle, so the control confirms too.
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  async function toggleSong() {
    const player = audioRef.current;
    if (!player) return;
    try {
      if (player.paused) {
        await player.play();
        setSongPlaying(true);
      } else {
        player.pause();
        setSongPlaying(false);
      }
    } catch {
      setFeedback("Couldn't play the track");
    }
  }

  const errorMessage = follow.error?.message || subscription.error?.message || directChat.error?.message || showcase.error?.message;
  const theme = profileTheme(profile.profile_color);

  return (
    <div
      className="pb-8"
      /*
       * The chosen colour drives this page's accents, not just the name: the presence dot and
       * the "online" line reads `--online`, so overriding it here themes them together. Scoped
       * to the page on purpose — a green dot still means "online" everywhere else.
       */
      style={pageLook(profile, theme)}
      data-layout={layoutAttribute(profileLayout(profile.profile_layout))}
      data-icons={profileIcons(profile.profile_icons)}
      data-tint={profileTint(profile.profile_tint)}
      data-themed={theme.slug === "default" ? "false" : "true"}
      data-plate={namePlate(profile.name_plate)}
    >
      {/* The owner's weather over their page, and the trail a visitor's pointer leaves on it. */}
      <AmbientEffect kind={profile.profile_effect} />
      <CursorTrail kind={profile.profile_trail} />
      <header
        className={`sticky top-0 z-40 flex min-h-[56px] items-center gap-3 border-b border-[var(--line-structural)] bg-[var(--header)] px-3 backdrop-blur-xl transition duration-200 sm:px-4 max-[899px]:fixed max-[899px]:inset-x-0 ${scrolled ? "" : "max-[899px]:pointer-events-none max-[899px]:-translate-y-full max-[899px]:opacity-0"}`}
      >
        <button onClick={() => router.back()} className="icon-button" aria-label="Back"><ArrowLeft size={20} /></button>
        <UserAvatar src={profile.avatar_url} name={profile.display_name} size={36} ringColor="transparent" />
        <div className="min-w-0 flex-1">
          {/* Both marks are tappable here too: this header replaces the identity block on
              scroll, and a mark that explains itself in one place but not the other reads
              as broken rather than as a different affordance. */}
          <div className="flex items-center gap-1.5"><strong className="truncate text-[15px] font-black leading-tight" style={nickStyle(profile, { gradient: true })}>{profile.display_name}</strong>{profile.is_admin ? <AdminMark size={14} /> : null}{profile.verified ? <VerifiedMarkExplained name={profile.display_name} label="Identity verified by GRAM" /> : null}<NameMarks marks={profile.name_marks} size={15} />{profile.is_premium ? <button type="button" onClick={() => openPremium()} className="inline-grid place-items-center border-0 bg-transparent p-0 transition-transform hover:scale-110 active:scale-95" aria-label="Open GRAM Premium"><PremiumMark size={14} profileColor={profile.profile_color} /></button> : null}</div>
          <span className="block truncate text-xs text-[var(--dim)]">{compactNumber(profile.posts_count ?? posts.length)} {tr("posts")}</span>
        </div>
        <button onClick={() => setQrOpen(true)} className="icon-button" aria-label="Profile QR code"><QrCode size={18} /></button>
      </header>

      {/* The card: cover and identity together, so a frame and a texture can wrap both. */}
      <div className="profile-card" data-frame={cardFrame(profile.card_frame)} data-pattern={cardPattern(profile.card_pattern)}>
      <section className="profile-cover relative h-[176px] overflow-hidden bg-[#121216] sm:h-[208px]">
        {isVideoUrl(profile.cover_url) ? (
          /* A living cover: the clip the owner uploaded, looping and silent, exactly as an
             image would sit here. */
          <video
            src={profile.cover_url ?? undefined}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={`${profile.display_name}'s live cover`}
            className="profile-cover-media absolute inset-0 h-full w-full object-cover"
          />
        ) : profile.cover_url ? (
          <Image src={profile.cover_url} alt={`${profile.display_name}'s profile cover`} fill priority unoptimized={profile.cover_url.startsWith(API_URL)} sizes="(max-width: 900px) 100vw, 780px" className="profile-cover-media object-cover" />
        ) : (
          <div className="profile-cover-media h-full w-full bg-[radial-gradient(circle_at_72%_18%,#1f3a63_0,transparent_28%),radial-gradient(circle_at_22%_110%,#17384d_0,transparent_42%),#0d0d11]" />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-3 pb-7 pt-[max(0.6rem,env(safe-area-inset-top))] min-[900px]:hidden">
          <button type="button" onClick={() => router.back()} className="pointer-events-auto grid size-11 place-items-center rounded-full border-0 bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/70 active:scale-95" aria-label="Back"><ArrowLeft size={21} /></button>
          <div className="pointer-events-auto flex items-center gap-2">
            {isMe ? (
              <button
                type="button"
                onClick={() => setCoverSheet(true)}
                className="relative grid size-11 place-items-center rounded-full border-0 bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/70 active:scale-95"
                aria-label="Arrange header gifts"
                title="Header gifts"
              >
                <Sparkles size={18} />
                {coverGifts.length ? (
                  <span className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-[var(--primary)] text-[10px] font-black text-white shadow-[0_2px_8px_rgba(0,0,0,.45)]">
                    {coverGifts.length}
                  </span>
                ) : null}
              </button>
            ) : null}
            <button type="button" onClick={() => setQrOpen(true)} className="grid size-11 place-items-center rounded-full border-0 bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/70 active:scale-95" aria-label="Profile QR code"><QrCode size={19} /></button>
          </div>
        </div>
        {/* Beside the avatar — and further out when gifts orbit it, so they never cover the note. */}
        {profile.note || isMe ? <div className="profile-note absolute bottom-3 z-10" data-orbit={coverGifts.length ? "true" : "false"}><NoteDialog username={profile.username} note={profile.note} canEdit={Boolean(profile.can_edit_note ?? isMe)} variant="bubble" /></div> : null}
        {/* The arranged gifts now orbit the avatar (below); the cover keeps only the way to
            arrange them. */}
        <CoverGifts gifts={[]} me={meQuery.data?.username} onArrange={isMe ? () => setCoverSheet(true) : undefined} />
      </section>

      <section className="profile-identity relative px-4 pb-5 sm:px-6">
        <div className="profile-avatar-row -mt-[54px] flex items-end justify-between gap-3 sm:-mt-[64px]">
          <div className="profile-avatar-slot relative z-20">
          <AvatarOrbit gifts={coverGifts} me={meQuery.data?.username} />
          <motion.div initial={{ scale: 0.94 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24 }} className="avatar-halo relative rounded-full p-[3px]" data-ring={avatarRing(profile.avatar_ring)} style={{ ["--halo" as string]: (profile.profile_color ?? "default") === "default" ? "linear-gradient(160deg, #3a3a44, #141419)" : themeGradient(profile.profile_color), ["--halo-glow" as string]: (profile.profile_color ?? "default") === "default" ? "rgba(255,255,255,.14)" : `${theme.to}66` } as CSSProperties}>
            <UserAvatar src={profile.avatar_url} name={profile.display_name} online={profile.is_online} size={104} ringColor="var(--canvas)" />
          </motion.div>
          </div>
          <div className="profile-actions relative z-20 mb-1 flex flex-wrap items-center justify-end gap-2">
            {isMe ? (
              <>
                {typeof profile.profile_views === "number" ? <ProfileViewsButton count={profile.profile_views} /> : null}
                <button type="button" className="views-pill" onClick={stickerEditor.start} aria-label="Stickers" title="Stickers">
                  <StickerIcon size={16} weight="fill" />
                  <span className="tabular">{profile.stickers?.length ?? 0}</span>
                </button>
                <ProfileMoreMenu profile={profile} isMe={isMe} shareProfile={shareProfile} />
                <button className="profile-primary-action" onClick={() => setEditOpen(true)}><Edit3 size={16} />{tr("Edit")}</button>
              </>
            ) : profile.blocked_me ? (
              // Blocked: writing, gifting and following would all be refused, so the page
              // offers only what still works — sharing it and reporting it.
              <ProfileMoreMenu profile={profile} isMe={isMe} shareProfile={shareProfile} />
            ) : (
              null
            )}
          </div>
        </div>

        {/* Moderation state, stated before anything else on the page: a visitor deciding whether
            to trust this account should not have to scroll to find out it is blocked, and the
            owner should read the same words everyone else does. */}
        {profile.banned_at ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-[16px] bg-[rgba(229,57,53,.12)] px-3.5 py-3 shadow-[inset_0_0_0_1px_rgba(229,57,53,.28)]">
            <Ban size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
            <div className="min-w-0">
              <strong className="block text-[14px] font-bold text-[var(--danger)]">
                {isMe ? "Your account is blocked" : "Account blocked by moderators"}
              </strong>
              {profile.ban_reason ? (
                <span className="mt-0.5 block text-[13px] leading-5 text-[var(--muted)]">
                  Reason: {profile.ban_reason}
                </span>
              ) : null}
            </div>
          </div>
        ) : profile.heavily_reported ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-[16px] bg-[rgba(245,158,11,.12)] px-3.5 py-3 shadow-[inset_0_0_0_1px_rgba(245,158,11,.26)]">
            <Flag size={18} className="mt-0.5 shrink-0 text-[#f59e0b]" />
            <div className="min-w-0">
              <strong className="block text-[14px] font-bold text-[#f59e0b]">
                This account has been reported
              </strong>
              <span className="mt-0.5 block text-[13px] leading-5 text-[var(--muted)]">
                {profile.reports_count} open reports under review. This isn&apos;t a moderator
                ruling — just a reason to be careful.
              </span>
            </div>
          </div>
        ) : null}

        {/* Staff controls where the content is: a moderator reading this profile already has the
            context the panel would make them rebuild. Renders for admins only. */}
        <StaffUserControls profile={profile} />

        <div className="profile-name-block mt-3.5">
          <div className="profile-name-row flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {profile.is_admin ? <AdminMarkExplained name={profile.display_name} size={20} /> : null}
            <h1 className="m-0 inline-block min-w-0 break-words text-[1.55rem] font-extrabold leading-tight tracking-[-0.02em]" style={nickStyle(profile, { gradient: true })}>{profile.display_name}</h1>
            {/* Last week's winner of the race for the crown wears it all this week. */}
            {profile.crown_until ? (
              <Link href="/forbes?tab=race" className="profile-crown" aria-label="Champion of the race for the crown" title="Champion of the race for the crown">
                <Crown size={20} weight="fill" />
              </Link>
            ) : null}
            {profile.verified ? <VerifiedMarkExplained name={profile.display_name} label="Identity verified by GRAM" size={20} /> : null}
            <NameMarks marks={profile.name_marks} size={20} />
            {profile.is_premium ? <button type="button" onClick={() => openPremium()} className="inline-grid place-items-center border-0 bg-transparent p-0 transition-transform hover:scale-110 active:scale-95" aria-label="Open GRAM Premium"><PremiumMark size={18} profileColor={profile.profile_color} /></button> : null}
            {identityGift ? <GiftDetailTrigger gift={identityGift} me={meQuery.data?.username} className="inline-grid size-7 place-items-center rounded-full border-0 bg-transparent p-0 transition-transform duration-150 hover:scale-[1.08] active:scale-95"><GiftImage {...giftArtProps(identityGift)} size={26} bare animate="hover" /></GiftDetailTrigger> : null}
            {(profile.streak_days ?? 0) > 0 ? <StreakBadge days={profile.streak_days ?? 0} isMe={isMe} /> : null}
          </div>
          {profile.role_title ? <p className="mb-0 mt-1 text-sm font-semibold text-[var(--muted)]">{profile.role_title}</p> : null}
          <button
            className="mt-1 flex min-h-9 items-center gap-1.5 rounded-md border-0 bg-transparent px-1 text-base text-[var(--dim)] transition-colors active:scale-[0.98]"
            onClick={copyUsername}
            aria-label={`Copy @${profile.username}`}
          >
            <span style={copied ? { color: "var(--online)" } : undefined}>@{profile.username}</span>
            <AnimatePresence initial={false} mode="wait">
              {copied ? (
                <motion.span
                  key="done"
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="grid size-[18px] place-items-center rounded-full bg-[var(--online)] text-black"
                >
                  <Check size={12} strokeWidth={3.4} />
                </motion.span>
              ) : (
                <motion.span
                  key="copy"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="text-[var(--faint)]"
                >
                  <Copy size={14} />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
          <div className="profile-presence mt-1 flex items-center gap-2">
            <RatingBadge profile={profile} isMe={isMe} />
            <p className={`m-0 text-sm ${profile.is_online ? "font-medium text-[var(--online)]" : "text-[var(--dim)]"}`}>{presenceText(profile)}</p>
          </div>
          {/* Followers and following under the presence line, as the reference sets them. */}
          <p className="profile-counts">
            <button type="button" onClick={() => openConnections("followers")}>
              <strong>{compactNumber(profile.followers_count)}</strong> {countWord(profile.followers_count, locale, "followers")}
            </button>
            <span aria-hidden>·</span>
            <button type="button" onClick={() => openConnections("following")}>
              <strong>{compactNumber(profile.following_count)}</strong> {countWord(profile.following_count, locale, "following")}
            </button>
          </p>
          {statusLine(profile) ? (
            <p className="mb-0 mt-1 inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-[var(--surface-raised)] px-2.5 py-1 text-[13px] text-[var(--muted)]">
              {statusLine(profile)}
            </p>
          ) : null}
        </div>

        {/* Layouts with the avatar in the middle have no room beside it: the note sits under the name. */}
        {profile.note || isMe ? (
          <div className="profile-note-inline">
            <NoteDialog username={profile.username} note={profile.note} canEdit={Boolean(profile.can_edit_note ?? isMe)} variant="bubble" />
          </div>
        ) : null}

        {/* A visitor's ways to reach this person, as one row of tiles: icon over label. */}
        {!isMe && !profile.blocked_me ? (
          <div className="profile-tiles mt-4 grid grid-cols-4 gap-2">
            <ActionTile icon={MessageCircle} label="Chat" onClick={() => directChat.mutate()} disabled={directChat.isPending} />
            <ActionTile icon={GiftIcon} label="Gift" onClick={() => setGiftSheetOpen(true)} />
            <ActionTile icon={QrCode} label="QR code" onClick={() => setQrOpen(true)} />
            <ProfileMoreMenu profile={profile} isMe={isMe} shareProfile={shareProfile} asTile />
          </div>
        ) : null}

        {/* The balance, public unless its owner hides it, opens as a card. */}
        {typeof profile.stars_balance === "number" && !profile.blocked_me ? (
          <div className="profile-balance mt-3 flex">
            <BalancePill balance={profile.stars_balance} onOpen={() => setBalanceOpen(true)} />
          </div>
        ) : null}

      </section>
      {stickerEditor.stickers.length || stickerEditor.editing ? (
        <StickerLayer
          stickers={stickerEditor.stickers}
          me={meQuery.data?.username}
          editing={stickerEditor.editing}
          selected={stickerEditor.selected}
          onSelect={stickerEditor.setSelected}
          onChange={stickerEditor.change}
        />
      ) : null}
      </div>

      {/* Below the card, as on the reference: «Читать», the rows, badges, the paid subscription. */}
      <section className="profile-details px-4 pb-5 sm:px-6">
        {/* The reference's wide white «Читать» under the card; once following, a quiet one. */}
        {!isMe && !profile.blocked_me ? (
          <button
            type="button"
            className="profile-follow-wide"
            data-state={profile.is_following ? "following" : profile.follow_requested ? "requested" : "idle"}
            onClick={() => follow.mutate()}
            disabled={follow.isPending}
            title={profile.follow_requested ? tr("Tap to cancel your request") : undefined}
          >
            {profile.is_following ? <><Check size={18} />{tr("Following")}</> : profile.follow_requested ? <><Clock size={17} />{tr("Requested")}</> : tr("Follow")}
          </button>
        ) : null}

        {/* Badges are a choice, so their owner gets the way to make it right where they show. */}
        {profile.badges?.length || isMe ? (
        <div className="profile-badges-row mt-4 flex flex-wrap items-center gap-2">
          <span className="profile-section-label !mb-0 mr-1">{tr("Badges")}</span>
          {profile.badges?.length ? <BadgeStrip badges={profile.badges} /> : null}
          {isMe ? (
            <button
              type="button"
              onClick={() => setBadgePickerOpen(true)}
              className="inline-flex min-h-8 items-center gap-1 rounded-full border-0 bg-[var(--surface-raised)] px-2.5 text-[12px] font-bold text-[var(--muted)] transition hover:brightness-125"
            >
              <Plus size={13} />
              {profile.badges?.length ? tr("Badges") : tr("Choose badges")}
            </button>
          ) : null}
        </div>
        ) : null}
        <ProfileMeta profile={profile} />

        {!isMe && !profile.blocked_me && profile.paid_subscription_enabled && (profile.subscription_price_stars ?? 0) > 0 ? (
          <button
            className={profile.is_subscribed ? "quiet-button mt-4 w-full" : "mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-full border-0 px-5 font-extrabold"}
            // Themed: the button that costs money is the loudest thing on the page, so it wears
            // the colour its owner chose rather than a flat white nobody picked.
            style={
              profile.is_subscribed
                ? undefined
                : { background: theme.accent, color: theme.onAccent }
            }
            // Cancelling costs the remaining period, so it routes through a confirmation.
            onClick={() => (profile.is_subscribed ? setCancelSubOpen(true) : subscription.mutate())}
            disabled={subscription.isPending}
          >
            <Star size={18} fill="currentColor" />{profile.is_subscribed ? tr("Paid subscription active") : `${tr("Subscribe to the author")} ${profile.subscription_price_stars} ★ / ${tr("mo")}`}
          </button>
        ) : null}
      </section>
      {stickerEditor.editing && meQuery.data ? (
        <StickerTray
          owner={meQuery.data}
          draft={stickerEditor.stickers}
          selected={stickerEditor.selected}
          premium={Boolean(meQuery.data.is_premium)}
          saving={stickerEditor.saving}
          onAdd={stickerEditor.add}
          onRemove={stickerEditor.remove}
          onSave={stickerEditor.save}
          onCancel={stickerEditor.cancel}
          className="sticker-tray sticker-tray-fixed"
        />
      ) : null}

      {/* One label over the group: repeating «CHANNEL» above each card read as three headings. */}
      {communityQueries.some((query) => query.data) ? (
        <section className="mx-4 mb-3">
          {/* The reference's label: «КАНАЛ» and the subscriber count as a chip beside it. */}
          <div className="profile-section-label">
            {communityQueries.filter((query) => query.data).length > 1 ? tr("Channels") : tr("Channel")}
            {communityQueries.filter((query) => query.data).length === 1 ? (
              <span className="profile-section-chip">
                {communityQueries.find((query) => query.data)?.data?.members_count ?? 0} {tr("subscribers")}
              </span>
            ) : null}
          </div>
          <div className="stagger-in grid gap-2">
            {communityQueries.map((query, index) =>
              query.data ? (
                <FeaturedCommunityCard
                  key={query.data.slug}
                  community={query.data}
                  latestPost={communityPostsQueries[index]?.data?.[0]?.content}
                />
              ) : null
            )}
          </div>
        </section>
      ) : null}
      {profile.profile_song_url ? <ProfileSong profile={profile} audioRef={audioRef} playing={songPlaying} toggle={toggleSong} onEnded={() => setSongPlaying(false)} /> : null}
      {stories.length ? <><StoryPreviewRow stories={stories} onOpen={() => setTab("stories")} /><ProfileRule /></> : null}

      {profile.verified ? <><div className="mx-4 mb-3 flex items-center gap-1.5 text-[13px] text-[var(--ink)]"><ShieldCheck size={15} className="flex-none text-[var(--verified)]" /><span>{tr("GRAM's team has confirmed this profile is official.")}</span></div><ProfileRule /></> : null}

      {contentOpen ? null : <ClosedAccountPanel profile={profile} />}

      {contentOpen ? (
      <Tabs.Root value={tab} onValueChange={setTab}>
        <Tabs.List className="profile-tab-strip sticky top-[56px] z-30 flex overflow-x-auto bg-[var(--header)] backdrop-blur-xl [scrollbar-width:none]" aria-label="Profile sections">
          {/* English, like every other tab strip in the product and in the reference. */}
          {wallShown ? <ProfileTab value="wall" label="Wall" accent={tabAccent} /> : null}
          <ProfileTab value="posts" label="Posts" accent={tabAccent} />
          <ProfileTab value="stories" label="Stories" accent={tabAccent} />
          <ProfileTab value="replies" label="Replies" accent={tabAccent} />
          <ProfileTab value="media" label="Media" accent={tabAccent} />
          <ProfileTab value="gifts" label="Gifts" accent={tabAccent} emblems={tabGifts} me={meQuery.data?.username} />
        </Tabs.List>

        {wallShown ? (
          <Tabs.Content value="wall" className="panel-enter outline-none">
            <ProfileWall profile={profile} me={meQuery.data} />
          </Tabs.Content>
        ) : null}

        <Tabs.Content value="posts" className="panel-enter post-stream pb-4 outline-none">
          {feedQuery.isLoading ? <ProfileFeedSkeleton /> : feedQuery.isError ? <SectionError text={feedQuery.error.message} retry={() => feedQuery.refetch()} /> : posts.length ? posts.map((post) => <PostCard key={post.id} post={post} showPinned />) : <EmptySection icon={Grid3X3} title="No posts yet" text="New posts will show up here." />}
        </Tabs.Content>

        <Tabs.Content value="stories" className="panel-enter outline-none">
          <div className="flex items-center justify-between px-4 pt-4 sm:px-5"><div><h2 className="m-0 text-lg font-bold">Stories</h2><p className="mb-0 mt-1 text-xs text-[var(--muted)]">Moments and pinned profile stories</p></div>{isMe ? <span className="flex flex-none gap-2"><button className="quiet-button !min-h-10 !px-3 text-xs" onClick={() => setStoryUploadOpen(true)}><Plus size={16} />Add</button><button className="quiet-button !min-h-10 !px-3 text-xs" onClick={() => setStoryComposerOpen(true)}><ImageIcon size={15} />From posts</button></span> : null}</div>
          {storiesQuery.isLoading ? <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:p-5"><div className="skeleton aspect-[3/4] rounded-[18px]" /><div className="skeleton aspect-[3/4] rounded-[18px]" /></div> : storiesQuery.isError ? <SectionError text={storiesQuery.error.message} retry={() => storiesQuery.refetch()} /> : stories.length ? <ProfileStoryGrid stories={stories} className="p-4 sm:p-5" /> : <EmptySection icon={Sparkles} title="No stories yet" text={isMe ? "Upload a photo or video — or pull media from one of your posts." : "New stories will show up here."} />}
        </Tabs.Content>

        <Tabs.Content value="replies" className="panel-enter space-y-3 px-3 py-4 outline-none sm:px-5">
          {repliesQuery.isLoading ? <ProfileFeedSkeleton /> : repliesQuery.isError ? <SectionError text={repliesQuery.error.message} retry={() => repliesQuery.refetch()} /> : replies.length ? replies.map((reply) => <ReplyCard key={reply.id} reply={reply} />) : <EmptySection icon={Reply} title="No replies yet" text="This user's replies to posts will show up here." />}
        </Tabs.Content>

        <Tabs.Content value="media" className="panel-enter outline-none">
          {feedQuery.isError ? <SectionError text={feedQuery.error.message} retry={() => feedQuery.refetch()} /> : mediaPosts.length ? <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 sm:p-5">{mediaPosts.map((post) => <Link href={`/post/${post.id}`} key={post.id} className="relative aspect-square overflow-hidden rounded-[16px] bg-[#121216] focus-visible:outline"><Image src={post.media_url!} alt={`Post media: ${post.content.slice(0, 80)}`} fill sizes="240px" className="object-cover transition-transform duration-300 hover:scale-[1.03]" /></Link>)}</div> : <EmptySection icon={ImageIcon} title="No media yet" text="Images from posts will show up here." />}
        </Tabs.Content>

        <Tabs.Content value="gifts" className="panel-enter outline-none">
          {giftsQuery.isLoading ? <div className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4 sm:p-5">{[0,1,2,3].map((item) => <div key={item} className="skeleton aspect-square rounded-[16px]" />)}</div> : giftsQuery.isError ? <SectionError text={giftsQuery.error.message} retry={() => giftsQuery.refetch()} /> : <ProfileCollection gifts={gifts} meUsername={meQuery.data?.username} isOwner={isMe} />}
        </Tabs.Content>

      </Tabs.Root>
      ) : null}

      <ProfileQrDialog open={qrOpen} onOpenChange={setQrOpen} profile={profile} />
      <BalanceCard
        open={balanceOpen}
        onOpenChange={setBalanceOpen}
        profile={profile}
        isMe={isMe}
        stickers={[...coverGifts, ...(featuredGift ? [featuredGift] : [])].filter((gift) => gift.upgraded !== false).slice(0, 2)}
        onGift={() => setGiftSheetOpen(true)}
        onQr={() => {
          setBalanceOpen(false);
          setQrOpen(true);
        }}
      />
      <ConnectionsDialog open={connectionsOpen} onOpenChange={setConnectionsOpen} username={profile.username} initialTab={connectionTab} />
      <StoryComposerDialog open={storyComposerOpen} onOpenChange={setStoryComposerOpen} posts={mediaPosts} username={profile.username} />
      {/* The upload path, next to the one that reuses a published picture. */}
      <StoryComposer open={storyUploadOpen} onOpenChange={setStoryUploadOpen} />
      {isMe ? (
        <BadgePickerSheet open={badgePickerOpen} onOpenChange={setBadgePickerOpen} />
      ) : null}
      <GiftPurchaseSheet recipient={profile.username} open={giftSheetOpen} onOpenChange={setGiftSheetOpen} />
      <ProfileEditSheet open={editOpen} onOpenChange={setEditOpen} />
      {isMe ? (
        <CoverGiftsSheet
          profile={profile}
          gifts={gifts}
          open={coverSheet}
          onOpenChange={setCoverSheet}
        />
      ) : null}
      <ConfirmDialog
        open={cancelSubOpen}
        onOpenChange={setCancelSubOpen}
        title="Cancel paid subscription?"
        description={`Access to @${canonicalUsername}'s paid content ends right away, and the ${profile.subscription_price_stars ?? 0} ★ charged for the current period aren't refunded.`}
        confirmLabel={subscription.isPending ? "Cancelling…" : "Cancel subscription"}
        cancelLabel="Keep"
        error={subscription.error?.message}
        pending={subscription.isPending}
        onConfirm={() => {
          subscription.mutate();
          setCancelSubOpen(false);
        }}
      />
      <p className="sr-only" aria-live="polite">{feedback || errorMessage}</p>
    </div>
  );
}

/** Active tab is marked by a short bar carrying the profile's own colour scheme. */
function ProfileTab({
  value,
  label,
  accent,
  emblems,
  me
}: {
  value: string;
  label: string;
  accent: string;
  emblems?: RichGift[];
  me?: string;
}) {
  const { t } = useLocale();
  // A pill per section, the open one white — the reference's tab strip.
  return (
    <Tabs.Trigger value={value} className="profile-tab-pill" style={{ "--tab-accent": accent } as CSSProperties}>
      {t(label)}
      {emblems?.length ? (
        <span className="flex items-center -space-x-1.5">
          {emblems.map((gift) => (
            <span
              key={gift.id}
              className="rounded-full ring-1 ring-[var(--canvas)]"
              title={`${gift.name} · ${me === gift.owner_username ? "yours" : gift.owner_username}`}
            >
              {/* Bare: these sit on the tab strip itself, where a coloured disc reads as a badge. */}
              <GiftImage {...giftArtProps(gift)} size={18} bare />
            </span>
          ))}
        </span>
      ) : null}
    </Tabs.Trigger>
  );
}

function ProfileMoreMenu({ profile, isMe, shareProfile, asTile = false }: { profile: User; isMe: boolean; shareProfile: () => Promise<void>; asTile?: boolean }) {
  const { t: tr } = useLocale();
  const item = "flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] px-3 text-[0.95rem] font-semibold outline-none focus:bg-[#27272a] data-[highlighted]:bg-[#27272a]";
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [giftPremiumOpen, setGiftPremiumOpen] = useState(false);
  // Only read once the dialog is open: the balance is for the confirmation line, and nobody
  // needs a wallet fetch behind every profile they visit.
  const wallet = useQuery({
    queryKey: ["stars-wallet"],
    queryFn: api.starsWallet,
    enabled: giftPremiumOpen
  });
  const plan = useQuery({
    queryKey: ["premium-plan"],
    queryFn: api.premiumPlan,
    enabled: giftPremiumOpen
  });
  const price = plan.data?.price_stars ?? 750;
  const giftPremium = useMutation({
    mutationFn: () => api.giftPremium(profile.username),
    onSuccess: async (entitlement) => {
      setGiftPremiumOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile", profile.username] }),
        queryClient.invalidateQueries({ queryKey: ["stars-wallet"] })
      ]);
      notify(`Premium gifted to @${profile.username}`, {
        variant: "success",
        kind: "premium",
        detail: `Until ${new Intl.DateTimeFormat("en-US", { day: "numeric", month: "long" }).format(new Date(entitlement.expires_at))} · −${entitlement.price_stars} ★`
      });
    },
    // The server already says exactly what went wrong — already has Premium, and until when;
    // how many stars are missing — so the notice repeats it instead of burying it.
    onError: (error: Error) =>
      notify("Couldn't gift Premium", { variant: "error", detail: error.message })
  });
  // Keyed rather than unmounted on close: a Radix dialog torn down while still open leaves
  // `pointer-events: none` on the page behind it.
  const [report, setReport] = useState({ open: false, seq: 0 });
  const [confirmBlock, setConfirmBlock] = useState(false);
  const block = useMutation({
    mutationFn: () =>
      profile.is_blocked ? api.unblockUser(profile.username) : api.blockUser(profile.username),
    onSuccess: async () => {
      setConfirmBlock(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile", profile.username] }),
        queryClient.invalidateQueries({ queryKey: ["chats"] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] })
      ]);
      notify(profile.is_blocked ? "User unblocked" : "User blocked", {
        variant: "success",
        detail: profile.is_blocked
          ? `@${profile.username} can message you again`
          : `@${profile.username} won't be able to message you`
      });
    },
    onError: (error: Error) =>
      notify("Something went wrong", { variant: "error", detail: error.message })
  });
  return (
    <>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        {asTile ? (
          <button type="button" className="action-tile action-tile-more" aria-label={tr("More")}>
            <MoreHorizontal size={22} weight="bold" />
            <span>{tr("More")}</span>
          </button>
        ) : (
          <button className={OUTLINE_ACTION} aria-label="More"><MoreHorizontal size={16} /></button>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="z-[90] min-w-[232px] rounded-[20px] bg-[#17171d] p-1.5 shadow-[0_18px_50px_rgba(0,0,0,.55)]">
          <DropdownMenu.Item className={item} onSelect={shareProfile}>
            <Link2 size={18} className="text-[var(--muted)]" />Copy link
          </DropdownMenu.Item>
          {/* Gifting, reporting and blocking only make sense towards someone else. */}
          {isMe ? null : (
            <>
              <DropdownMenu.Item asChild>
                <Link href={`/stars?to=${encodeURIComponent(profile.username)}`} className={item}>
                  <Star size={18} className="text-[var(--stars)]" />Send stars
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item className={item} onSelect={() => setGiftPremiumOpen(true)}>
                <Sparkles size={18} className="text-[var(--premium)]" />Gift Premium
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="mx-2 my-1.5 h-px bg-[var(--line)]" />
              <DropdownMenu.Item className={item} onSelect={() => setReport((current) => ({ open: true, seq: current.seq + 1 }))}>
                <Flag size={18} className="text-[var(--muted)]" />Report
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className={`${item} ${profile.is_blocked ? "" : "text-[var(--danger)]"}`}
                onSelect={() => (profile.is_blocked ? block.mutate() : setConfirmBlock(true))}
              >
                {profile.is_blocked ? <ShieldCheck size={18} /> : <Ban size={18} />}
                {profile.is_blocked ? "Unblock" : "Block"}
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
    <ConfirmDialog
      open={confirmBlock}
      onOpenChange={setConfirmBlock}
      title={`Block @${profile.username}?`}
      description="They won't be able to message you, and your conversation closes on both sides. You can unblock anytime."
      confirmLabel={block.isPending ? "Blocking…" : "Block"}
      error={block.error?.message}
      pending={block.isPending}
      onConfirm={() => block.mutate()}
    />
    <UserReportSheet
      key={`report-${report.seq}`}
      profile={profile}
      open={report.open}
      onOpenChange={(open) => setReport((current) => ({ ...current, open }))}
    />
    <ConfirmDialog
      open={giftPremiumOpen}
      onOpenChange={(next) => {
        setGiftPremiumOpen(next);
        if (!next) giftPremium.reset();
      }}
      tone="primary"
      title={`Gift Premium to @${profile.username}?`}
      description={`${profile.display_name} will get GRAM Premium for 30 days. We'll charge ${price} ★${
        typeof wallet.data?.balance === "number" ? ` — balance ${wallet.data.balance} ★` : ""
      }.`}
      confirmLabel={giftPremium.isPending ? "Gifting…" : `Gift for ${price} ★`}
      error={giftPremium.error?.message}
      pending={giftPremium.isPending}
      onConfirm={() => giftPremium.mutate()}
    />
    </>
  );
}

/**
 * The profile's facts as a list of rows, each led by a small coloured tile.
 *
 * A wrapped line of grey icon-and-text pairs read as footnotes; the facts somebody chose to share
 * deserve a row each, and a tile of its own colour lets the eye find "where" or "since when"
 * without reading every label. The colours are the tiles' own, drawn from a fixed set — they are
 * not the profile scheme, which stays reserved for the name and the identity marks.
 */
const INFO_TILES = {
  location: "linear-gradient(160deg, #5ee08c, #22b35e)",
  website: "linear-gradient(160deg, #5ab8ff, #1f7cf0)",
  joined: "linear-gradient(160deg, #ff7aa2, #e6386a)",
  birthday: "linear-gradient(160deg, #ffc35a, #ff8a1f)",
  github: "linear-gradient(160deg, #8a8f9c, #4a4e59)",
  telegram: "linear-gradient(160deg, #6ccdff, #229ed9)",
  number: "linear-gradient(160deg, #b9a8ff, #6d5fc4)",
  username: "linear-gradient(160deg, #9aa8ff, #4f63e0)",
  about: "linear-gradient(160deg, #c7c7d1, #7c7c8c)"
} as const;

/** The same tiles as one flat colour, for the styles that tint, outline or colour only the glyph. */
const INFO_SOLID: Record<keyof typeof INFO_TILES, string> = {
  location: "#34c771",
  website: "#3b9bff",
  joined: "#f2557f",
  birthday: "#ffa53a",
  github: "#9aa0ad",
  telegram: "#3bb3ee",
  number: "#9583f0",
  username: "#6f80f0",
  about: "#a3a3b5"
};

/**
 * The page's colours as variables: the owner's scheme (for tints, accent icons and rings) and
 * the level shield's fill. Scoped to the page, so a themed "online" never leaks elsewhere.
 */
function pageLook(profile: User, theme: ReturnType<typeof profileTheme>): CSSProperties {
  const level = levelColor(profile.level_color);
  const themed = theme.slug !== "default";
  return {
    ...(themed ? { "--online": theme.accent } : {}),
    "--theme-from": themed ? theme.from : "#c9c9d6",
    "--theme-to": themed ? theme.to : "#7c7c8c",
    "--theme-accent": themed ? theme.accent : "#a3a3b5",
    "--theme-on": themed ? theme.onAccent : "#111114",
    "--level-from": level.from,
    "--level-to": level.to,
    "--level-ink": level.ink
  } as CSSProperties;
}

/** «198 подписчиков», «1 подписка» — the Russian count words agree with the number. */
function countWord(count: number, locale: string, kind: "followers" | "following") {
  if (locale !== "ru") return kind === "followers" ? (count === 1 ? "follower" : "followers") : "following";
  const forms = kind === "followers" ? ["подписчик", "подписчика", "подписчиков"] : ["подписка", "подписки", "подписок"];
  const tens = count % 100;
  const ones = count % 10;
  if (tens >= 11 && tens <= 14) return forms[2];
  if (ones === 1) return forms[0];
  if (ones >= 2 && ones <= 4) return forms[1];
  return forms[2];
}

/** The layout slug as the page's attribute; "banner" was briefly the classic look's name. */
function layoutAttribute(slug: string) {
  return slug === "banner" ? "classic" : slug;
}

function InfoRow({
  tile,
  icon: Icon,
  value,
  label,
  href,
  wrap = false
}: {
  tile: keyof typeof INFO_TILES;
  icon: typeof MapPin;
  value: React.ReactNode;
  label: string;
  href?: string;
  /** Long text (the bio) wraps instead of being cut to one line. */
  wrap?: boolean;
}) {
  const { t } = useLocale();
  const body = (
    <>
      <span
        className="info-tile grid size-[34px] flex-none place-items-center rounded-[10px] text-white"
        style={{ "--tile": INFO_TILES[tile], "--tile-solid": INFO_SOLID[tile] } as CSSProperties}
        aria-hidden
      >
        <Icon size={18} weight="fill" />
      </span>
      <span className="min-w-0">
        <span className={`info-row-value block ${wrap ? "" : "truncate"} ${href ? "text-[var(--link)]" : "text-[var(--ink)]"}`}>{value}</span>
        <span className="info-row-label block">{t(label)}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="info-row group">
      {body}
      <ExternalLink size={14} className="ml-auto flex-none text-[var(--faint)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
    </a>
  ) : (
    <div className="info-row">{body}</div>
  );
}

/** A social link reads as the handle it points at (`@leon`), falling back to its host. */
function socialHandle(url: string): string {
  try {
    const segment = new URL(url).pathname.split("/").filter(Boolean)[0];
    return segment ? `@${segment.replace(/^@/, "")}` : websiteLabel(url);
  } catch {
    return websiteLabel(url);
  }
}

function ProfileMeta({ profile }: { profile: User }) {
  const { locale } = useLocale();
  const birthday = profile.birthday ? formatBirthday(profile.birthday) : null;
  // «17 августа 2026 г. • #5 390», as the reference writes the sign-up line.
  const since = new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "long", year: "numeric" }).format(new Date(profile.joined_at));
  const order = profile.registration_number ? profile.registration_number.toLocaleString(locale === "ru" ? "ru-RU" : "en-US") : null;
  return (
    <div className="profile-meta mt-4 grid">
      {profile.anonymous_number ? (
        <InfoRow
          tile="number"
          icon={Phone}
          value={
            <span
              className="number-badge font-bold"
              style={numberDigitStyle(profile.profile_color)}
              data-themed={(profile.profile_color ?? "default") !== "default"}
            >
              {profile.anonymous_number}
            </span>
          }
          label="Anonymous number"
        />
      ) : null}
      <InfoRow
        tile="username"
        icon={AtSign}
        value={<RelatedUsernames own={profile.username} handles={profile.related_usernames ?? []} profileColor={profile.profile_color} />}
        label="Username"
      />
      {profile.bio ? <InfoRow tile="about" icon={FileText} value={<span className="whitespace-pre-wrap break-words">{profile.bio}</span>} label="About" wrap /> : null}
      {profile.location ? <InfoRow tile="location" icon={MapPin} value={profile.location} label="Location" /> : null}
      {profile.website_url ? <InfoRow tile="website" icon={Globe} value={websiteLabel(profile.website_url)} label="Website" href={profile.website_url} /> : null}
      {birthday ? <InfoRow tile="birthday" icon={GiftIcon} value={birthday} label="Birthday" /> : null}
      {profile.github_url ? <InfoRow tile="github" icon={Code2} value={socialHandle(profile.github_url)} label="GitHub" href={profile.github_url} /> : null}
      {profile.telegram_url ? <InfoRow tile="telegram" icon={Send} value={socialHandle(profile.telegram_url)} label="Telegram" href={profile.telegram_url} /> : null}
      <InfoRow
        tile="joined"
        icon={Clock}
        value={
          <>
            {since}
            {order ? <span className="text-[var(--muted)]"> • #{order}</span> : null}
          </>
        }
        label="Registered in GRAM"
      />
    </div>
  );
}

/**
 * The channel a profile advertises.
 *
 * Two things here are the channel's own, and used to be borrowed from elsewhere. The tick is
 * `is_verified` — the channel's, granted by staff — not its owner's: reading the owner's tick put
 * one on every channel a verified person happened to run, and it vanished the moment you opened
 * the channel, which renders the real flag. And the right-hand figure is how many people read the
 * channel; it was the creation date, which answered a question nobody asked of a channel card.
 */
function FeaturedCommunityCard({ community, latestPost }: { community: Community; latestPost?: string }) {
  const { t } = useLocale();
  return (
    <Link href={`/c/${community.slug}`} className="profile-channel-card">
      <span className="relative size-[53px] flex-none overflow-hidden rounded-full bg-[var(--surface-raised)]">
        {community.avatar_url ? <Image src={community.avatar_url} alt={community.title} fill sizes="53px" className="object-cover" /> : <span className="grid h-full place-items-center font-black text-[var(--primary-strong)]">{community.title.slice(0, 1)}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <strong className="profile-channel-name">{community.title}</strong>
          {community.is_verified ? <VerifiedMark size={16} /> : null}
        </span>
        <span className="profile-channel-latest">{latestPost ?? t("No posts yet")}</span>
      </span>
    </Link>
  );
}

/**
 * The streak counts consecutive days with a visit, so the popover explains the rule
 * instead of leaving a bare number next to the name.
 */
/**
 * The gifts the owner arranged over their cover.
 *
 * Scattered rather than stacked in a corner, and kept to the right half so the avatar and the
 * name keep their room. Each one carries a glow in its own accent colour: the cover is a
 * photograph, and a bare sticker on top of one needs something to lift it off the image.
 *
 * Smaller than they were, too — four gifts in a row at 66px read as a sticker pack pasted on.
 */
const COVER_SPOTS = [
  { size: 46, style: { right: "4%", bottom: "13%" } },
  { size: 38, style: { right: "22%", top: "14%" } },
  { size: 32, style: { right: "38%", bottom: "24%" } },
  { size: 28, style: { right: "53%", top: "28%" } }
] as const;

/**
 * The gifts the owner arranged, orbiting the avatar instead of scattered over the cover photo.
 *
 * Placed on an arc over the top and the right of the picture — the left side is the screen edge
 * and the space below belongs to the name — the first and largest at the top, each with a glow in
 * its own colour and a slow bob, with a few sparks twinkling between them.
 */
const ORBIT_SPOTS = [
  { angle: -90, radius: 80, size: 42 },
  { angle: -128, radius: 78, size: 34 },
  { angle: -54, radius: 82, size: 34 },
  { angle: -158, radius: 74, size: 28 },
  { angle: -76, radius: 124, size: 30 },
  { angle: -106, radius: 124, size: 26 }
] as const;
const ORBIT_SPARKS = [
  { angle: -112, radius: 96, delay: 0 },
  { angle: -70, radius: 100, delay: 0.7 },
  { angle: -142, radius: 100, delay: 1.3 },
  { angle: -40, radius: 70, delay: 1.9 },
  { angle: -92, radius: 140, delay: 2.4 }
] as const;

function AvatarOrbit({ gifts, me }: { gifts: RichGift[]; me?: string }) {
  if (!gifts.length) return null;
  // Centre of the 110px avatar (104 + its 3px ring on each side).
  const centre = 55;
  const at = (angle: number, radius: number) => ({
    left: centre + Math.cos((angle * Math.PI) / 180) * radius,
    top: centre + Math.sin((angle * Math.PI) / 180) * radius
  });
  return (
    <div className="pointer-events-none absolute left-0 top-0 size-[110px]" aria-hidden={false}>
      {ORBIT_SPARKS.slice(0, Math.min(ORBIT_SPARKS.length, gifts.length + 2)).map((spark, index) => {
        const point = at(spark.angle, spark.radius);
        return <span key={`spark-${index}`} className="orbit-spark" style={{ left: point.left, top: point.top, animationDelay: `${spark.delay}s` }} aria-hidden />;
      })}
      {gifts.slice(0, ORBIT_SPOTS.length).map((gift, index) => {
        const spot = ORBIT_SPOTS[index];
        const point = at(spot.angle, spot.radius);
        return (
          <GiftDetailTrigger
            key={gift.id}
            gift={gift}
            me={me}
            className="orbit-gift pointer-events-auto absolute border-0 bg-transparent p-0 transition-transform duration-200 hover:scale-[1.14] active:scale-95"
            style={{
              left: point.left - spot.size / 2,
              top: point.top - spot.size / 2,
              animationDelay: `${index * 0.45}s`,
              filter: `drop-shadow(0 0 10px ${gift.accent ?? "#8b5cf6"}99) drop-shadow(0 6px 10px rgba(0,0,0,.5))`
            }}
            label={`Show gift ${gift.name} #${gift.serial_number}`}
          >
            <GiftImage {...giftArtProps(gift)} size={spot.size} bare rounded="rounded-none" />
          </GiftDetailTrigger>
        );
      })}
    </div>
  );
}

/** One of a visitor's actions on a profile: a rounded tile, icon over label. */
function ActionTile({
  icon: Icon,
  label,
  onClick,
  disabled
}: {
  icon: typeof MessageCircle;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  return (
    <button type="button" className="action-tile" onClick={onClick} disabled={disabled}>
      <Icon size={22} weight="fill" />
      <span>{t(label)}</span>
    </button>
  );
}

function CoverGifts({
  gifts,
  me,
  onArrange
}: {
  gifts: RichGift[];
  me?: string;
  /** Present only for the owner: opens the sheet that decides what sits here. */
  onArrange?: () => void;
}) {
  if (!gifts.length && !onArrange) return null;
  return (
    <>
      {gifts.map((gift, index) => {
        const spot = COVER_SPOTS[index] ?? COVER_SPOTS[COVER_SPOTS.length - 1];
        return (
          <GiftDetailTrigger
            key={gift.id}
            gift={gift}
            me={me}
            className="absolute z-20 border-0 bg-transparent p-0 transition-transform duration-200 hover:scale-[1.12] active:scale-95"
            style={{
              ...spot.style,
              filter: `drop-shadow(0 0 12px ${gift.accent ?? "#8b5cf6"}88) drop-shadow(0 8px 14px rgba(0,0,0,.5))`
            }}
            label={`Show gift ${gift.name} #${gift.serial_number}`}
          >
            <GiftImage
              {...giftArtProps(gift)}
              size={spot.size}
              bare
              rounded="rounded-none"
              className={index === 0 ? "gift-anim gift-bob" : undefined}
            />
          </GiftDetailTrigger>
        );
      })}
      {onArrange ? (
        <button
          type="button"
          onClick={onArrange}
          aria-label="Arrange header gifts"
          className="absolute right-2 top-2 z-20 hidden size-9 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65 active:scale-95 min-[900px]:grid"
        >
          <Sparkles size={16} />
        </button>
      ) : null}
    </>
  );
}

function StreakBadge({ days, isMe }: { days: number; isMe: boolean }) {
  const word = days === 1 ? "day" : "days";
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1 rounded-full border-0 bg-[#32191d] px-2 text-xs font-extrabold text-[#ff7285] transition-transform hover:scale-105 active:scale-95"
          aria-label={`Streak: ${days} ${word} in a row`}
        >
          <Flame size={14} fill="currentColor" />
          {days}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className="z-[90] w-[min(20rem,calc(100vw-24px))] rounded-[20px] border border-[var(--sheet-line)] bg-[var(--sheet)] px-5 py-[18px] outline-none"
        >
          <h3 className="m-0 text-xl font-extrabold">Streak</h3>
          <p className="mb-0 mt-3 text-[15px] leading-6 text-[var(--muted)]">
            A streak of {days} {word} in a row. One flame is added per day when you open GRAM,
            and it burns out if you miss a day.
          </p>
          {isMe ? (
            <p className="mb-0 mt-2 text-[13px] leading-5 text-[var(--dim)]">
              Today&apos;s visit already counts.
            </p>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
function ProfileRule() {
  return <div aria-hidden className="mb-3 h-px bg-[var(--line-structural)]" />;
}

/** Highlight row: 56px rings with tiny captions, scrolling horizontally like the reference. */
function StoryPreviewRow({ stories, onOpen }: { stories: { id: string; title: string; media_url: string }[]; onOpen: () => void }) {
  return <section className="mx-4 mb-3">
    <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {stories.map((story) => (
        <div key={story.id} className="relative w-[66px] shrink-0 text-center">
          <button type="button" onClick={onOpen} className="group block w-full border-0 bg-transparent p-0" aria-label={`Open story “${story.title}”`}>
            <span className="mx-auto block size-14 rounded-full bg-gradient-to-br from-zinc-700 via-zinc-900 to-black p-[2px] transition group-hover:from-violet-400 group-hover:via-sky-400 group-hover:to-fuchsia-500">
              <span className="block size-full overflow-hidden rounded-full bg-[#09090b] p-[2px]">
                <Image src={story.media_url} alt="" width={56} height={56} className="size-full rounded-full object-cover" />
              </span>
            </span>
            <span className="mt-1 block truncate text-[9px] font-semibold text-[#52525c]">{story.title}</span>
          </button>
        </div>
      ))}
    </div>
  </section>;
}

/** The reference renders profile music as a full-bleed hairline strip, not a card. */
function ProfileSong({ profile, audioRef, playing, toggle, onEnded }: { profile: User; audioRef: React.RefObject<HTMLAudioElement | null>; playing: boolean; toggle: () => void; onEnded: () => void }) {
  const { t } = useLocale();
  const title = profile.profile_song_title || t("Profile song");
  const artist = profile.profile_song_artist || "GRAM";
  const theme = profileTheme(profile.profile_color);
  const [length, setLength] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  // The reference's song card: the cover, the title over the artist, the time, a white play button.
  return (
    <section className="profile-song mx-4 mb-3" data-playing={playing ? "true" : "false"}>
      <span className="profile-song-cover" style={{ background: `linear-gradient(150deg, ${theme.from}, ${theme.to})` }} aria-hidden>
        {playing ? (
          <span className="profile-song-bars">
            <i />
            <i />
            <i />
          </span>
        ) : (
          <Music2 size={22} weight="fill" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="profile-song-title">{title}</strong>
        <span className="profile-song-artist">{artist}</span>
      </span>
      {length ? <span className="profile-song-time tabular">{clock(left ?? length)}</span> : null}
      <button type="button" className="profile-song-play" onClick={toggle} aria-label={playing ? t("Pause") : t("Play")}>
        {playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}
      </button>
      <audio
        ref={audioRef}
        src={profile.profile_song_url ?? undefined}
        preload="metadata"
        onLoadedMetadata={(event) => {
          const total = event.currentTarget.duration;
          if (Number.isFinite(total)) setLength(total);
        }}
        onTimeUpdate={(event) => {
          const node = event.currentTarget;
          if (Number.isFinite(node.duration)) setLeft(Math.max(0, node.duration - node.currentTime));
        }}
        onEnded={() => {
          setLeft(null);
          onEnded();
        }}
      />
    </section>
  );
}

function ReplyCard({ reply }: { reply: ProfileReply }) {
  return <Link href={`/post/${reply.post_id}`} className="block rounded-[20px] bg-[#121216] p-4 shadow-[inset_0_0_0_1px_var(--line)] hover:bg-[#17171d]"><div className="flex items-center gap-2 text-xs text-[var(--muted)]"><Reply size={15} /><span>Replying to <strong className="text-[var(--link)]">@{reply.parent_post.author.username}</strong></span><span className="ml-auto">{relativeTime(reply.created_at)}</span></div><p className="mb-0 mt-3 whitespace-pre-wrap text-sm leading-6 text-white">{reply.content}</p><blockquote className="mb-0 mt-3 rounded-[14px] bg-[#121216] px-3 py-2 text-xs leading-5 text-[var(--muted)] shadow-[inset_0_0_0_1px_var(--line)]">{reply.parent_post.content}</blockquote></Link>;
}

function StoryComposerDialog({ open, onOpenChange, posts, username }: { open: boolean; onOpenChange: (open: boolean) => void; posts: Post[]; username: string }) {
  const queryClient = useQueryClient();
  const createStory = useMutation({
    mutationFn: (post: Post) => api.createProfileStory({ title: post.content.slice(0, 80) || "Story", media_url: post.media_url!, highlight: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile-stories", username] });
      onOpenChange(false);
    }
  });
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm" /><Dialog.Content className="fixed inset-x-2 bottom-2 z-[90] mx-auto max-h-[86dvh] max-w-[640px] overflow-y-auto rounded-[28px] bg-[#121216] p-4 shadow-[0_28px_80px_rgba(0,0,0,.62)] sm:bottom-auto sm:inset-x-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2"><div className="flex items-center gap-3"><button className="icon-button" onClick={() => onOpenChange(false)} aria-label="Close"><ChevronLeft size={21} /></button><div className="min-w-0 flex-1"><Dialog.Title className="text-lg font-bold">New story</Dialog.Title><Dialog.Description className="mt-1 text-xs text-[var(--muted)]">Pick an image from one of your posts</Dialog.Description></div><Dialog.Close className="icon-button" aria-label="Close"><X size={20} /></Dialog.Close></div>{posts.length ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{posts.map((post) => <button key={post.id} className="group relative aspect-[3/4] overflow-hidden rounded-[18px] border-0 bg-[#17171d] p-0 text-left" onClick={() => createStory.mutate(post)} disabled={createStory.isPending}><Image src={post.media_url!} alt={post.content.slice(0,80)} fill sizes="200px" className="object-cover transition-transform group-hover:scale-[1.03]" /><span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent p-3 pt-10 text-xs font-bold text-white">{post.content.slice(0,55)}</span></button>)}</div> : <div className="empty-state"><ImageIcon className="mx-auto mb-3" /><p className="font-bold text-white">No posts with media</p><p className="text-sm">Add an image to a new post first.</p></div>}<p className="mb-0 mt-3 min-h-5 text-sm text-[var(--danger)]" aria-live="polite">{createStory.error?.message}</p></Dialog.Content></Dialog.Portal></Dialog.Root>;
}

function ProfileCollection({ gifts, meUsername, isOwner }: { gifts: RichGift[]; meUsername?: string; isOwner?: boolean }) {
  const openGifts = useUiStore((state) => state.openGifts);
  if (!gifts.length) return <EmptySection icon={GiftIcon} title="Collection is empty" text="This user's gifts will show up here." action={<button type="button" className="quiet-button mt-3" onClick={() => openGifts()}>Open gifts</button>} />;
  return <section className="px-3 py-4 sm:px-5"><div className="mb-4 flex items-center justify-between"><div><h2 className="m-0 text-lg font-bold">Gifts</h2><p className="mb-0 mt-1 text-xs text-[var(--muted)]">Collectibles with an ownership history</p></div><button type="button" className="border-0 bg-transparent p-0 text-sm font-semibold text-[var(--link)]" onClick={() => openGifts()}>All</button></div><div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">{gifts.map((gift, index) => <CollectionItem key={gift.id} gift={gift} index={index} meUsername={meUsername} owned={isOwner} />)}</div></section>;
}

/**
 * One item in the collection, marked when its owner pinned it.
 *
 * Pinning itself lives in the item's own sheet, next to the rest of what an owner can do with
 * it — a control floating over the artwork would cover the thing it is about.
 */
function CollectionItem({
  gift,
  index,
  meUsername,
  owned
}: {
  gift: RichGift;
  index: number;
  meUsername?: string;
  /** The owner gets the right-click menu and sees which of their items are hidden. */
  owned?: boolean;
}) {
  return (
    <GiftContextMenu gift={gift} owned={Boolean(owned)} username={meUsername}>
      {/*
        The card is a button, which would shrink to its content once it stops being the grid's
        own child; `[&>button]:w-full` keeps the tile the size of its cell.
      */}
      <div className="relative block w-full min-w-0 [&>button]:w-full">
        <GiftCard gift={gift} index={index} me={meUsername} />
        {gift.is_pinned ? (
          <span
            className="pointer-events-none absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/65 text-white backdrop-blur-sm"
            title="Pinned in collection"
            aria-label="Pinned in collection"
          >
            <Pin size={13} />
          </span>
        ) : null}
        {/*
          A hidden item is still the owner's, so it stays in their own grid — marked, because
          otherwise the only way to tell was to open each one.
        */}
        {gift.hidden_in_profile ? (
          <span
            className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-center justify-center gap-1 rounded-full bg-black/70 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm"
            title="Hidden from profile — visible only to you"
          >
            <EyeOff size={11} />
            Hidden
          </span>
        ) : null}
        {gift.offers_disabled ? (
          <span
            className="pointer-events-none absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/65 text-white backdrop-blur-sm"
            title="Offers on this gift are off"
            aria-label="Price offers disabled"
          >
            <Ban size={12} />
          </span>
        ) : null}
      </div>
    </GiftContextMenu>
  );
}

function EmptySection({ icon: Icon, title, text, action }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty-state"><Icon className="mx-auto mb-3 text-[var(--primary-strong)]" /><p className="font-bold text-white">{title}</p><p className="text-sm">{text}</p>{action}</div>;
}

function SectionError({ text, retry }: { text: string; retry: () => void }) {
  return <div className="empty-state"><RefreshCw className="mx-auto mb-3 text-[var(--danger)]" /><p className="font-bold text-white">Couldn&apos;t load this section</p><p className="text-sm">{text}</p><button className="quiet-button mt-3" onClick={retry}><RefreshCw size={16} />Retry</button></div>;
}

/**
 * What a stranger sees instead of a closed account's tabs.
 *
 * The profile above it stays whole — name, avatar, counts — so the decision to follow can be
 * made from something, which is the point of a private account rather than a hidden one.
 */
/**
 * Why the tabs are closed: the account is private, or its owner has blocked this reader.
 *
 * The second case is named rather than dressed up as the first — someone who has been blocked
 * would otherwise keep trying to subscribe to a page that will never open.
 */
function ClosedAccountPanel({ profile }: { profile: User }) {
  const blocked = Boolean(profile.blocked_me);
  return (
    <section className="mx-4 mb-4 grid justify-items-center gap-2 rounded-[22px] bg-[var(--surface)] px-5 py-8 text-center shadow-[inset_0_0_0_1px_var(--line)]">
      <span className="grid size-12 place-items-center rounded-full bg-[var(--surface-raised)] text-[var(--muted)]">
        {blocked ? <Ban size={22} /> : <Lock size={22} />}
      </span>
      <strong className="text-[16px]">
        {blocked ? `@${profile.username} has blocked you` : "Private account"}
      </strong>
      <p className="mb-0 max-w-[42ch] text-[14px] leading-6 text-[var(--muted)]">
        {blocked
          ? "This account's posts, stories and replies aren't available to you, and you can't message them."
          : `${profile.display_name}'s posts, stories and replies are visible only to followers. Follow to see them.`}
      </p>
    </section>
  );
}

function ProfileFeedSkeleton() {
  return <div className="space-y-3">{[0,1].map((item) => <div key={item} className="skeleton h-48 rounded-[22px]" />)}</div>;
}

function ProfileSkeleton() {
  return <div><div className="skeleton h-[62px]" /><div className="skeleton h-[252px]" /><div className="px-5"><div className="skeleton -mt-[54px] size-[112px] rounded-full" /><div className="skeleton mt-6 h-8 w-52 rounded" /><div className="skeleton mt-4 h-20 rounded-[18px]" /></div></div>;
}

function websiteLabel(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return url.replace(/^https?:\/\//, ""); }
}

function formatBirthday(value: string) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  const now = new Date();
  let age = now.getFullYear() - date.getFullYear();
  if (now.getMonth() < date.getMonth() || (now.getMonth() === date.getMonth() && now.getDate() < date.getDate())) age -= 1;
  const formatted = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", year: "numeric" }).format(date);
  return age >= 0 ? `${formatted} (${age})` : formatted;
}

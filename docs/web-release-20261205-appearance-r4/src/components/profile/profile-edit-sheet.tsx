"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Camera,
  Check,
  Crown,
  Hand,
  Hash,
  ImagePlus,
  Palette,
  Plug,
  Shield,
  LogOut,
  UserRound,
  Users,
  X,
} from "@/components/icons";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { API_URL, api } from "@/lib/api";
import { isVideoUrl } from "@/lib/utils";
import { AccountSwitcher, MAX_DEVICE_ACCOUNTS } from "../auth/account-switcher";
import { useLogout } from "../auth/use-logout";
import { NAME_EFFECTS, NAME_FONTS, PROFILE_THEMES, nameFace, nickStyle } from "@/lib/profile-color";
import { useLocale } from "@/lib/i18n";
import * as Dialog from "@radix-ui/react-dialog";
import { UserAvatar } from "../user-avatar";
import { NotificationSettings, PrivacySettings, StatusSettings } from "./settings-switches";
import { AmbientEffect, CursorTrail, PROFILE_EFFECTS, PROFILE_TRAILS } from "./profile-effects";
import { AVATAR_RINGS, CARD_FRAMES, CARD_PATTERNS, LEVEL_COLORS, NAME_PLATES, PROFILE_DECORATIONS, PROFILE_ICON_STYLES, PROFILE_LAYOUTS, PROFILE_TINTS, levelColor } from "@/lib/profile-looks";
import { NAME_MARKS, NAME_MARKS_FREE, NAME_MARKS_PREMIUM, knownNameMarks } from "@/lib/name-marks";
import { NameMark, NameMarks } from "../name-marks";
import { LinksEditor, TagsEditor } from "./profile-links-editor";
import { Gift as GiftGlyph, Globe, MapPin } from "@/components/icons";
import { profileTheme } from "@/lib/profile-color";

const TABS = [
  { value: "account", label: "Account", hint: "Name, username, avatar, about", icon: UserRound },
  { value: "appearance", label: "Appearance", hint: "Background, palette, font, effects", icon: Palette },
  { value: "frames", label: "Frames", hint: "Avatar ring, profile frame", icon: Hash },
  { value: "integrations", label: "Integrations", hint: "Music and services", icon: Plug },
  { value: "security", label: "Security", hint: "Password, sessions, email", icon: Shield },
  { value: "privacy", label: "Privacy", hint: "Who sees what", icon: Hand },
  { value: "notifications", label: "Notifications", hint: "What arrives and when", icon: Bell },
  { value: "accounts", label: "Accounts", hint: "Switch between accounts", icon: Users },
] as const;

const schema = z.object({
  display_name: z
    .string()
    .trim()
    .min(2, "Enter a name")
    .max(80, "No more than 80 characters"),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{3,31}$/, "a–z, 0–9, and _, at least 4 characters"),
  // Premium doubles this; the server refuses the difference for everybody else, so the form
  // accepts the larger number and the hint under the field says whose it is.
  bio: z.string().trim().max(560, "No more than 560 characters"),
  location: z.string().trim().max(80, "No more than 80 characters"),
  role_title: z.string().trim().max(100, "No more than 100 characters"),
  organization: z.string().trim().max(80, "No more than 80 characters"),
  ton_wallet: z
    .string()
    .trim()
    .max(80)
    .refine(
      (value) => !value || /^[EUk0]Q[A-Za-z0-9_-]{46}$/.test(value) || /^-?[0-9]:[0-9a-fA-F]{64}$/.test(value),
      "This doesn't look like a TON wallet address"
    ),
  interests: z.string().max(240, "That list is too long"),
  profile_links: z.array(
    z.object({
      url: z.string().trim().max(500, "That link is too long"),
      title: z.string().trim().max(40, "No more than 40 characters"),
    }),
  ),
  extra_tags: z.array(z.string()),
  profile_color: z.string(),
  name_font: z.string(),
  name_effect: z.string(),
  profile_effect: z.string(),
  profile_trail: z.string(),
  profile_layout: z.string(),
  profile_icons: z.string(),
  profile_tint: z.string(),
  level_color: z.string(),
  avatar_ring: z.string(),
  card_frame: z.string(),
  card_pattern: z.string(),
  name_plate: z.string(),
  profile_decoration: z.string(),
  // Custom page colours from the GRAM app: "" means "use the palette".
  theme_from: z.string().regex(/^(#[0-9a-fA-F]{6})?$/),
  theme_to: z.string().regex(/^(#[0-9a-fA-F]{6})?$/),
  name_marks: z.array(z.string()),
  website_url: z.string().trim().max(500, "That link is too long"),
  birthday: z.string().max(10),
  github_url: z.string().trim().max(500, "That link is too long"),
  telegram_url: z.string().trim().max(500, "That link is too long"),
  profile_song_title: z.string().trim().max(120, "No more than 120 characters"),
  profile_song_artist: z.string().trim().max(120, "No more than 120 characters"),
  profile_song_url: z.string().trim().max(500, "That link is too long"),
  // Comma-joined slugs and handles: the pickers below are the only things that write them.
  featured_communities: z.string(),
  visible_usernames: z.string(),
});
type EditForm = z.infer<typeof schema>;

/** Account editing lives in one sheet with six sections, like the reference. */
/** `"a,b"` → `["a", "b"]`, with `@` and casing normalised the way handles are stored. */
function splitHandles(value: string) {
  return value
    .split(",")
    .map((item) => item.trim().replace(/^@+/, "").toLowerCase())
    .filter(Boolean);
}

/**
 * A grid of things to put on the profile — communities, handles — that toggles on tap.
 *
 * A `<select>` could only ever hold one, which is what made "featuring a couple of communities"
 * impossible. The count is capped, and the cap is stated rather than silently enforced.
 */
function ChoiceGrid({
  options,
  selected,
  max,
  onChange
}: {
  options: { value: string; title: string; subtitle: string; imageUrl: string | null }[];
  selected: string[];
  max: number;
  onChange: (next: string[]) => void;
}) {
  /* What the grid can actually show as chosen. A value with no row of its own used to survive every
     toggle — `selected.filter(…)` kept it, and it went back to the server on save — so anything
     selected but not offered could not be switched off by any means the owner had. Narrowing here
     makes the rule "what you see is what is saved" true even when the two lists disagree. */
  const offered = new Set(options.map((option) => option.value));
  const picked = selected.filter((item) => offered.has(item));
  const full = picked.length >= max;
  return (
    <div className="grid gap-1.5">
      {options.map((option) => {
        const active = picked.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            role="checkbox"
            aria-checked={active}
            disabled={!active && full}
            onClick={() =>
              onChange(
                active
                  ? picked.filter((item) => item !== option.value)
                  : [...picked, option.value]
              )
            }
            className="flex items-center gap-3 rounded-[14px] bg-[var(--surface-raised)] p-2 text-left transition hover:brightness-110 disabled:opacity-45"
            style={active ? { boxShadow: "inset 0 0 0 1.5px var(--primary-strong)" } : undefined}
          >
            <span className="grid size-9 flex-none place-items-center overflow-hidden rounded-full bg-black/25 text-[13px] font-black text-[var(--primary-strong)]">
              {option.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={option.imageUrl} alt="" className="size-full object-cover" />
              ) : (
                option.title.replace(/^@/, "").slice(0, 1).toUpperCase()
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.9rem] font-semibold">{option.title}</span>
              <span className="block truncate text-[12px] text-[var(--muted)]">
                {option.subtitle}
              </span>
            </span>
            <span
              aria-hidden
              className="grid size-5 flex-none place-items-center rounded-md border"
              style={{
                borderColor: active ? "var(--primary-strong)" : "var(--line-strong)",
                background: active ? "var(--primary-strong)" : "transparent"
              }}
            >
              {active ? <Check size={13} /> : null}
            </span>
          </button>
        );
      })}
      <p className="m-0 text-[12px] text-[var(--muted)]">
        {picked.length} of {max} selected.
      </p>
    </div>
  );
}

export function ProfileEditSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const logout = useLogout();
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("account");
  const { t } = useLocale();
  const [feedback, setFeedback] = useState("");

  const me = useQuery({
    queryKey: ["me"],
    queryFn: api.currentUser,
    enabled: open,
  });
  // Only your own communities can go on your page, so the picker offers exactly those.
  const mine = useQuery({
    queryKey: ["my-communities"],
    queryFn: api.myCommunities,
    enabled: open,
  });
  // Same rule for handles: the profile can list the ones this account actually holds.
  const handles = useQuery({
    queryKey: ["usernames"],
    queryFn: api.usernames,
    enabled: open,
  });
  const ownedHandles = (handles.data ?? [])
    .filter((asset) => asset.is_owned_by_me && !asset.is_primary_handle)
    .map((asset) => asset.username.toLowerCase());
  const form = useForm<EditForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      display_name: "",
      username: "",
      bio: "",
      location: "",
      role_title: "",
      organization: "",
      ton_wallet: "",
      interests: "",
      profile_links: [],
      extra_tags: [],
      profile_color: "default",
      name_font: "default",
      name_effect: "none",
      profile_effect: "none",
      profile_trail: "none",
      profile_layout: "classic",
      profile_icons: "color",
      profile_tint: "none",
      level_color: "violet",
      avatar_ring: "none",
      card_frame: "none",
      card_pattern: "none",
      name_plate: "none",
      profile_decoration: "none",
      theme_from: "",
      theme_to: "",
      name_marks: [],
      website_url: "",
      birthday: "",
      github_url: "",
      telegram_url: "",
      profile_song_title: "",
      profile_song_artist: "",
      profile_song_url: "",
      featured_communities: "",
      visible_usernames: "",
    },
  });
  const profile = me.data;
  const passStyles = profile?.unlocked_pass_styles ?? [];
  /* The ceiling the server enforces, and how much of it is used. Read from the profile rather than
     hardcoded, so the picker and the API can never disagree about how many handles are allowed —
     they did, and the form silently capped at twelve while the server accepted twenty. */
  const maxHandles = profile?.max_usernames ?? 20;
  const ownedCount = profile?.owned_usernames?.length ?? ownedHandles.length + 1;

  /* Which account the form currently holds, so it is seeded once per opening.
   *
   * `me.data` is a fresh object on every refetch, and this effect used to depend on it directly: any
   * background refresh of the profile — a presence tick, a save elsewhere, the window regaining
   * focus — called `reset` and threw away whatever had not been saved yet. Unticking a handle and
   * pressing “Save” a moment later saved the list as it was before the tick, so the handle
   * came back and the form looked like it had ignored the change. It had: it never had it. */
  const seededFor = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      // Re-seed on the next opening, so a sheet reopened after a save shows what was saved.
      seededFor.current = null;
      return;
    }
    if (!profile || seededFor.current === profile.id) return;
    seededFor.current = profile.id;
    form.reset({
      display_name: profile.display_name,
      username: profile.username,
      bio: profile.bio ?? "",
      location: profile.location ?? "",
      role_title: profile.role_title ?? "",
      organization: profile.organization ?? "",
      ton_wallet: profile.ton_wallet ?? "",
      interests: (profile.interests ?? []).join(", "),
      profile_links: (profile.profile_links ?? []).map((link) => ({
        url: link.url,
        title: link.title ?? "",
      })),
      extra_tags: profile.extra_tags ?? [],
      profile_color: profile.profile_color ?? "default",
      name_font: profile.name_font ?? "default",
      name_effect: profile.name_effect ?? "none",
      profile_effect: profile.profile_effect ?? "none",
      profile_trail: profile.profile_trail ?? "none",
      profile_layout: profile.profile_layout ?? "classic",
      profile_icons: profile.profile_icons ?? "color",
      profile_tint: profile.profile_tint ?? "none",
      level_color: profile.level_color ?? "violet",
      avatar_ring: profile.avatar_ring ?? "none",
      card_frame: profile.card_frame ?? "none",
      card_pattern: profile.card_pattern ?? "none",
      name_plate: profile.name_plate ?? "none",
      profile_decoration: profile.profile_decoration ?? "none",
      theme_from: profile.theme_from ?? "",
      theme_to: profile.theme_to ?? "",
      name_marks: knownNameMarks(profile.name_marks),
      website_url: profile.website_url ?? "",
      birthday: profile.birthday ?? "",
      github_url: profile.github_url ?? "",
      telegram_url: profile.telegram_url ?? "",
      profile_song_title: profile.profile_song_title ?? "",
      profile_song_artist: profile.profile_song_artist ?? "",
      profile_song_url: profile.profile_song_url ?? "",
      featured_communities: (
        profile.featured_community_slugs ??
        (profile.featured_community_slug ? [profile.featured_community_slug] : [])
      ).join(","),
      visible_usernames: (profile.related_usernames ?? []).join(","),
    });
  }, [form, open, profile]);

  const chosenCommunities = useWatch({ control: form.control, name: "featured_communities" });
  const chosenHandles = useWatch({ control: form.control, name: "visible_usernames" });

  const save = useMutation({
    mutationFn: (values: EditForm) =>
      api.updateCurrentUser({
        display_name: values.display_name,
        username: values.username,
        bio: values.bio,
        location: values.location || null,
        role_title: values.role_title || null,
        organization: values.organization || null,
        ton_wallet: values.ton_wallet || null,
        profile_color: values.profile_color,
        name_font: values.name_font,
        name_effect: values.name_effect,
        profile_effect: values.profile_effect,
        profile_trail: values.profile_trail,
        profile_layout: values.profile_layout,
        profile_icons: values.profile_icons,
        profile_tint: values.profile_tint,
        level_color: values.level_color,
        avatar_ring: values.avatar_ring,
        card_frame: values.card_frame,
        card_pattern: values.card_pattern,
        name_plate: values.name_plate,
        profile_decoration: values.profile_decoration,
        // Both colours or neither: half a custom pair is no theme.
        theme_from: values.theme_from && values.theme_to ? values.theme_from.toLowerCase() : null,
        theme_to: values.theme_from && values.theme_to ? values.theme_to.toLowerCase() : null,
        name_marks: values.name_marks,
        interests: values.interests
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 12),
        // Empty rows are a half-typed draft, not a link.
        profile_links: values.profile_links.filter((link) => link.url.trim()),
        extra_tags: values.extra_tags,
        website_url: values.website_url || null,
        birthday: values.birthday || null,
        github_url: values.github_url || null,
        telegram_url: values.telegram_url || null,
        profile_song_title: values.profile_song_title || null,
        profile_song_artist: values.profile_song_artist || null,
        profile_song_url: values.profile_song_url || null,
        featured_community_slugs: splitHandles(values.featured_communities),
        related_usernames: splitHandles(values.visible_usernames),
      }),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({
          queryKey: ["profile", updated.username],
        }),
      ]);
      setFeedback("Profile saved");
    },
  });

  const upload = useMutation({
    mutationFn: async ({
      file,
      kind,
    }: {
      file: File;
      kind: "avatar" | "cover";
    }) => {
      // A clip is allowed too: an avatar or a cover can be alive, and the API keeps whichever
      // arrived. The two limits differ because a video is heavier by nature.
      const video = file.type.startsWith("video/");
      if (!video && !file.type.match(/^image\/(png|jpeg|webp)$/))
        throw new Error("PNG, JPG, WEBP, or MP4 / WEBM video are supported");
      if (video && !file.type.match(/^video\/(mp4|webm|quicktime)$/))
        throw new Error("A live photo can be MP4 or WEBM");
      const limit = video ? 20 : 5;
      if (file.size > limit * 1024 * 1024)
        throw new Error(`The file must be no larger than ${limit} MB`);
      return kind === "avatar" ? api.uploadAvatar(file) : api.uploadCover(file);
    },
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({
          queryKey: ["profile", profile?.username],
        }),
      ]);
      setFeedback(
        variables.kind === "avatar" ? "Avatar updated" : "Cover updated",
      );
    },
  });

  const color = useWatch({ control: form.control, name: "profile_color" });
  const face = useWatch({ control: form.control, name: "name_font" });
  const effect = useWatch({ control: form.control, name: "name_effect" });
  const backdrop = useWatch({ control: form.control, name: "profile_effect" });
  const trail = useWatch({ control: form.control, name: "profile_trail" });
  const layout = useWatch({ control: form.control, name: "profile_layout" });
  const icons = useWatch({ control: form.control, name: "profile_icons" });
  const tint = useWatch({ control: form.control, name: "profile_tint" });
  const level = useWatch({ control: form.control, name: "level_color" });
  const ring = useWatch({ control: form.control, name: "avatar_ring" });
  const frame = useWatch({ control: form.control, name: "card_frame" });
  const pattern = useWatch({ control: form.control, name: "card_pattern" });
  const plate = useWatch({ control: form.control, name: "name_plate" });
  const decoration = useWatch({ control: form.control, name: "profile_decoration" });
  const themeFrom = useWatch({ control: form.control, name: "theme_from" });
  const themeTo = useWatch({ control: form.control, name: "theme_to" });
  const marks = useWatch({ control: form.control, name: "name_marks" });
  const links = useWatch({ control: form.control, name: "profile_links" });
  const tags = useWatch({ control: form.control, name: "extra_tags" });
  const previewName = useWatch({ control: form.control, name: "display_name" });
  // What Premium unlocks on this sheet: a name colour, and twice the description.
  const premium = Boolean(me.data?.is_premium);
  const error = save.error?.message || upload.error?.message;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setFeedback("");
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="prem-overlay" />
        {/* The reference's «Профиль» window: sections on the left with what each holds, the chosen
            one on the right, and «Сохранить» / «Выйти из аккаунта» pinned under it. */}
        <Dialog.Content className="settings-modal" aria-describedby={undefined}>
          <nav className="settings-nav" aria-label={t("Settings sections")}>
            <div className="settings-nav-head">
              <Dialog.Title className="m-0 text-[20px] font-bold">{t("Profile")}</Dialog.Title>
              <Dialog.Close className="settings-close" aria-label={t("Close")}>
                <X size={18} />
              </Dialog.Close>
            </div>
            <div className="settings-nav-list" role="tablist">
              {TABS.map(({ value, label, hint, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  data-active={tab === value}
                  className="settings-nav-item"
                  onClick={() => setTab(value)}
                >
                  <Icon size={20} />
                  <span className="min-w-0">
                    <strong>{t(label)}</strong>
                    <small>{t(hint)}</small>
                  </span>
                </button>
              ))}
            </div>
          </nav>
          <div className="settings-pane">
        <div className="settings-body">
          {me.isLoading || !profile ? (
            <div className="space-y-3">
              <div className="skeleton h-40 rounded-[20px]" />
              <div className="skeleton h-24 rounded-[20px]" />
            </div>
          ) : (
            /* Keyed by the section, so moving between “Account”, “Appearance” and the rest fades the
               body instead of replacing a tall form with another one under a fixed heading. */
            <div key={tab} className="panel-enter">
              <h2 className="m-0 text-[1.3rem] font-extrabold">
                {t(TABS.find((item) => item.value === tab)?.label ?? "")}
              </h2>

              {tab === "account" ? (
                <div className="mt-4 grid gap-5">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => coverInput.current?.click()}
                      disabled={upload.isPending}
                      className="relative flex h-[132px] w-full items-center justify-center overflow-hidden rounded-[20px] border-0 bg-[#17171d] text-sm font-bold text-[var(--muted)]"
                    >
                      {isVideoUrl(profile.cover_url) ? (
                        /* Live cover: shown the same way it will appear on the profile. */
                        <video
                          src={profile.cover_url ?? undefined}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          aria-hidden
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      ) : profile.cover_url ? (
                        <Image
                          src={profile.cover_url}
                          alt=""
                          fill
                          unoptimized={profile.cover_url.startsWith(API_URL)}
                          sizes="620px"
                          className="object-cover"
                        />
                      ) : null}
                      <span className="relative flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 backdrop-blur-sm">
                        <ImagePlus size={16} />
                        {t("Profile cover")}
                      </span>
                    </button>
                    <div className="absolute -bottom-6 left-4 rounded-full bg-[#121216] p-[3px]">
                      <UserAvatar
                        src={profile.avatar_url}
                        name={profile.display_name}
                        size={84}
                        ringColor="#121216"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => avatarInput.current?.click()}
                      disabled={upload.isPending}
                      aria-label="Upload avatar"
                      className="absolute -bottom-2 left-[76px] grid size-9 place-items-center rounded-full border-0 bg-[var(--primary)] text-white"
                    >
                      <Camera size={17} />
                    </button>
                    <p className="absolute -bottom-5 right-1 m-0 text-[11px] text-[var(--dim)]">
                      {t("Photo or video — live avatar and cover")}
                    </p>
                    <input
                      ref={coverInput}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) upload.mutate({ file, kind: "cover" });
                        event.target.value = "";
                      }}
                    />
                    <input
                      ref={avatarInput}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) upload.mutate({ file, kind: "avatar" });
                        event.target.value = "";
                      }}
                    />
                  </div>
                  <div className="mt-7 grid gap-5">
                    <Field
                      label="Name"
                      hint="Your display name"
                      error={form.formState.errors.display_name?.message}
                    >
                      <input
                        className="field px-4"
                        {...form.register("display_name")}
                      />
                    </Field>
                    <Field
                      label="Username"
                      hint="A unique identifier. Allowed characters: a–z, 0–9, and _. Minimum length is 4 characters."
                      error={form.formState.errors.username?.message}
                    >
                      <input
                        className="field px-4"
                        autoCapitalize="none"
                        spellCheck={false}
                        {...form.register("username")}
                      />
                    </Field>
                    <Field
                      label="About"
                      hint="Tell people a little about yourself"
                      error={form.formState.errors.bio?.message}
                    >
                      <textarea
                        rows={4}
                        className="field resize-none p-4"
                        {...form.register("bio")}
                      />
                    </Field>
                    <Field
                      label="City"
                      hint="Where you’re based"
                      error={form.formState.errors.location?.message}
                    >
                      <input
                        className="field px-4"
                        placeholder="For example, Kyiv"
                        {...form.register("location")}
                      />
                    </Field>
                    <Field
                      label="Role"
                      hint="A short caption under your name"
                      error={form.formState.errors.role_title?.message}
                    >
                      <input
                        className="field px-4"
                        placeholder="Founder & photographer"
                        {...form.register("role_title")}
                      />
                    </Field>
                    <Field
                      label="Organization"
                      hint="Where you work or what you belong to"
                      error={form.formState.errors.organization?.message}
                    >
                      <input className="field px-4" placeholder="GRAM Studio" {...form.register("organization")} />
                    </Field>
                    <Field
                      label="TON wallet"
                      hint="A public address people can copy to send you TON. Never your seed phrase."
                      error={form.formState.errors.ton_wallet?.message}
                    >
                      <input
                        className="field px-4 font-mono text-[14px]"
                        placeholder="UQ…"
                        autoCapitalize="off"
                        spellCheck={false}
                        {...form.register("ton_wallet")}
                      />
                    </Field>
                    <Field
                      label="Interests"
                      hint="Comma-separated — up to 12 topics"
                      error={form.formState.errors.interests?.message}
                    >
                      <input
                        className="field px-4"
                        placeholder="design, music, collections"
                        {...form.register("interests")}
                      />
                    </Field>
                    <TagsEditor
                      value={tags ?? []}
                      onChange={(next) => form.setValue("extra_tags", next, { shouldDirty: true })}
                    />
                    <LinksEditor
                      value={links ?? []}
                      premium={premium}
                      onChange={(next) =>
                        form.setValue("profile_links", next, { shouldDirty: true })
                      }
                    />
                    <Field label="Birthday" hint="Shown on your profile">
                      <input
                        className="field px-4"
                        type="date"
                        {...form.register("birthday")}
                      />
                    </Field>
                    {/* Saved on its own the moment it changes, not with the form: a status is a
                        switch, not a draft. */}
                    <StatusSettings />
                    <DangerZone />
                  </div>
                </div>
              ) : null}
              {tab === "appearance" ? (
                <div className="mt-4 grid gap-4">
                  <p className="mb-0 text-[0.86rem] leading-5 text-[var(--muted)]">
                    Your profile color scheme — your name, accents, and the active elements
                    of your page.
                  </p>
                  {/* The palette is Premium's. A colour already chosen keeps working, so the lock
                      is on choosing a new one — which is what the subscription actually buys. */}
                  {premium ? null : (
                    <p className="m-0 flex items-start gap-2 rounded-[14px] bg-[var(--surface-raised)] p-3 text-[0.82rem] leading-5 text-[var(--muted)]">
                      <Crown size={15} className="mt-0.5 flex-none text-[var(--stars)]" />
                      <span>
                        A name color unlocks{" "}
                        <Link href="/premium" className="font-semibold text-[var(--link)]">
                          GRAM Premium
                        </Link>
                        . The color you choose stays with you even after the subscription ends.
                      </span>
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {PROFILE_THEMES.map((option) => (
                      <button
                        key={option.slug}
                        type="button"
                        disabled={!premium && option.slug !== "default"}
                        onClick={() =>
                          form.setValue("profile_color", option.slug, {
                            shouldDirty: true,
                          })
                        }
                        aria-pressed={color === option.slug}
                        className="flex min-h-[54px] items-center gap-3 rounded-[16px] border-0 px-3 text-left text-[0.92rem] font-bold"
                        style={{
                          background:
                            color === option.slug ? "#101724" : "#121216",
                          boxShadow: `inset 0 0 0 1px ${color === option.slug ? option.accent : "var(--line)"}`,
                        }}
                      >
                        <span
                          className="size-7 flex-none rounded-full"
                          style={{ background: option.accent }}
                        />
                        <span
                          className="min-w-0 flex-1 truncate"
                          style={{
                            color:
                              option.slug === "default"
                                ? undefined
                                : option.accent,
                          }}
                        >
                          {option.label}
                        </span>
                        {color === option.slug ? (
                          <Check
                            size={17}
                            className="flex-none"
                            style={{ color: option.accent }}
                          />
                        ) : null}
                      </button>
                    ))}
                  </div>
                  {/* The same scheme's last option, as in the GRAM app: two colours of one's own
                      instead of a palette colour, for the profile page. */}
                  <CustomThemePicker
                    from={themeFrom ?? ""}
                    to={themeTo ?? ""}
                    premium={premium}
                    saved={Boolean(profile?.theme_from && profile?.theme_to)}
                    onChange={(nextFrom, nextTo) => {
                      form.setValue("theme_from", nextFrom, { shouldDirty: true });
                      form.setValue("theme_to", nextTo, { shouldDirty: true });
                    }}
                  />
                  {/* The card itself, as the reference's "profile view": the layout, the icon
                      tiles, a tint behind it, the level shield and the avatar ring. */}
                  <ProfileLookPicker
                    color={color}
                    avatarUrl={profile?.avatar_url ?? null}
                    name={previewName || profile?.display_name || "GRAM"}
                    premium={premium}
                    passStyles={passStyles}
                    value={{ layout, icons, tint, level, ring, frame, pattern, plate }}
                    onChange={(field, slug) => form.setValue(field, slug, { shouldDirty: true })}
                    part="look"
                  />
                  {/* Special check-marks after the name: picked by tapping, previewed on the name. */}
                  <NameMarksPicker
                    value={marks ?? []}
                    premium={premium}
                    name={previewName || profile?.display_name || "GRAM"}
                    onChange={(next) => form.setValue("name_marks", next, { shouldDirty: true })}
                  />
                  {/* Name style: the lettering and the light of the name, previewed live on the
                      name itself so the choice is made by looking, not by reading labels. */}
                  <NameStylePicker
                    name={previewName || profile?.display_name || "GRAM"}
                    color={color}
                    face={face}
                    effect={effect}
                    premium={premium}
                    passStyles={passStyles}
                    onFace={(slug) => form.setValue("name_font", slug, { shouldDirty: true })}
                    onEffect={(slug) => form.setValue("name_effect", slug, { shouldDirty: true })}
                  />
                  {/* The page's own weather and the trail a visitor leaves on it: each tile plays
                      its effect, and the chosen trail follows the pointer right here. */}
                  <ProfileEffectsPicker
                    effect={backdrop}
                    trail={trail}
                    premium={premium}
                    onEffect={(slug) => form.setValue("profile_effect", slug, { shouldDirty: true })}
                    onTrail={(slug) => form.setValue("profile_trail", slug, { shouldDirty: true })}
                  />
                  <Field
                    label="Communities on your profile"
                    hint="Up to three of your own communities — as cards under the header. You can’t add others’."
                  >
                    {mine.data?.length ? (
                      <ChoiceGrid
                        options={mine.data.map((community) => ({
                          value: community.slug,
                          title: community.title ?? community.name,
                          subtitle: `@${community.slug}`,
                          imageUrl: community.avatar_url ?? null
                        }))}
                        selected={splitHandles(chosenCommunities ?? "")}
                        max={3}
                        onChange={(next) =>
                          form.setValue("featured_communities", next.join(","), {
                            shouldDirty: true
                          })
                        }
                      />
                    ) : (
                      <p className="m-0 text-[13px] text-[var(--muted)]">
                        You don’t have a community of your own yet.{" "}
                        <Link href="/communities" className="font-semibold text-[var(--link)]">
                          Create
                        </Link>
                      </p>
                    )}
                  </Field>
                  <Field
                    label="Usernames on your profile"
                    hint={
                      ownedHandles.length
                        ? `Choose which of your names others will see. Your primary name is always shown. ${ownedCount} of ${maxHandles} used.`
                        : "Choose which of your names others will see. Your primary name is always shown."
                    }
                  >
                    {ownedHandles.length ? (
                      <ChoiceGrid
                        options={ownedHandles.map((handle) => ({
                          value: handle,
                          title: `@${handle}`,
                          subtitle: "your username",
                          imageUrl: null
                        }))}
                        selected={splitHandles(chosenHandles ?? "")}
                        /* The cap the account actually has, so the picker can never refuse a handle
                           the profile is allowed to show. It used to be hardcoded at 12 while the
                           server accepted 20. */
                        max={maxHandles}
                        onChange={(next) =>
                          form.setValue("visible_usernames", next.join(","), { shouldDirty: true })
                        }
                      />
                    ) : (
                      <p className="m-0 text-[13px] text-[var(--muted)]">
                        No additional names yet.{" "}
                        <Link href="/market" className="font-semibold text-[var(--link)]">
                          Buy on the market
                        </Link>
                      </p>
                    )}
                  </Field>
                </div>
              ) : null}

              {tab === "frames" ? (
                <div className="mt-4 grid gap-4">
                  <p className="mb-0 text-[0.86rem] leading-5 text-[var(--muted)]">
                    {t("One frame around the avatar and one around the profile card. A new one replaces the old.")}
                  </p>
                  <ProfileLookPicker
                    color={color}
                    avatarUrl={profile?.avatar_url ?? null}
                    name={previewName || profile?.display_name || "GRAM"}
                    premium={premium}
                    passStyles={passStyles}
                    value={{ layout, icons, tint, level, ring, frame, pattern, plate }}
                    onChange={(field, slug) => form.setValue(field, slug, { shouldDirty: true })}
                    part="frames"
                  />
                  {/* From the GRAM app: what sits around the avatar. */}
                  <DecorationPicker
                    value={decoration ?? "none"}
                    avatarUrl={profile?.avatar_url ?? null}
                    name={previewName || profile?.display_name || "GRAM"}
                    premium={premium}
                    onChange={(slug) => form.setValue("profile_decoration", slug, { shouldDirty: true })}
                  />
                </div>
              ) : null}

              {tab === "integrations" ? (
                <div className="mt-4 grid gap-5">
                  <Field
                    label="Website"
                    hint="A link in your profile header"
                    error={form.formState.errors.website_url?.message}
                  >
                    <input
                      className="field px-4"
                      inputMode="url"
                      placeholder="https://example.com"
                      {...form.register("website_url")}
                    />
                  </Field>
                  <Field
                    label="GitHub"
                    error={form.formState.errors.github_url?.message}
                  >
                    <input
                      className="field px-4"
                      inputMode="url"
                      placeholder="https://github.com/name"
                      {...form.register("github_url")}
                    />
                  </Field>
                  <Field
                    label="Telegram"
                    error={form.formState.errors.telegram_url?.message}
                  >
                    <input
                      className="field px-4"
                      inputMode="url"
                      placeholder="https://t.me/name"
                      {...form.register("telegram_url")}
                    />
                  </Field>
                  <Field
                    label="Profile song"
                    hint="Title, artist, and a link to the audio"
                  >
                    <input
                      className="field px-4"
                      placeholder="Title"
                      {...form.register("profile_song_title")}
                    />
                  </Field>
                  <input
                    className="field px-4"
                    placeholder="Artist"
                    {...form.register("profile_song_artist")}
                  />
                  <input
                    className="field px-4"
                    inputMode="url"
                    placeholder="https://…/track.mp3"
                    {...form.register("profile_song_url")}
                  />
                </div>
              ) : null}

              {tab === "security" ? (
                <Link className="quiet-button mt-4" href="/settings#security" onClick={() => onOpenChange(false)}>
                  {t("Security")}
                </Link>
              ) : null}

              {tab === "accounts" ? (
                <div className="mt-4 grid gap-4">
                  <p className="mb-0 text-[0.86rem] leading-5 text-[var(--muted)]">
                    Up to {MAX_DEVICE_ACCOUNTS} accounts on this device. Switching is
                    instant: each has its own session in an httpOnly cookie, and no password is
                    needed again. Passwords are not stored here.
                  </p>
                  <AccountSwitcher variant="app" />
                </div>
              ) : null}

              {tab === "privacy" ? <PrivacySettings /> : null}

              {tab === "notifications" ? <NotificationSettings /> : null}
            </div>
          )}
        </div>
          <div className="settings-footer">
            <p className="m-0 min-h-5 text-center text-xs" aria-live="polite">
              {error ? (
                <span className="text-[var(--danger)]">{error}</span>
              ) : feedback ? (
                <span className="text-[var(--online)]">{t(feedback)}</span>
              ) : null}
            </p>
            <button
              type="button"
              className="settings-save"
              onClick={form.handleSubmit((values) => save.mutate(values))}
              disabled={save.isPending || upload.isPending}
            >
              {save.isPending ? t("Saving…") : t("Save")}
            </button>
            <button type="button" className="settings-logout" onClick={() => logout.mutate()} disabled={logout.isPending}>
              <LogOut size={17} /> {t("Log out of the account")}
            </button>
          </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <label className="grid gap-2">
      <span className="text-[0.98rem] font-extrabold">{t(label)}</span>
      {hint ? (
        <span className="text-[0.82rem] leading-5 text-[var(--muted)]">
          {t(hint)}
        </span>
      ) : null}
      {children}
      {error ? (
        <span className="text-xs text-[var(--danger)]">{error}</span>
      ) : null}
    </label>
  );
}

function DangerZone() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const remove = useMutation({
    mutationFn: () => api.deleteAccount(password),
    onSuccess: () => router.replace("/login"),
  });
  return (
    <div className="mt-3 rounded-[18px] bg-[#1e1214] p-3.5 shadow-[inset_0_0_0_1px_#3a1c22]">
      <strong className="text-[0.92rem] text-[var(--danger)]">
        Danger zone
      </strong>
      <p className="mb-0 mt-1 text-[0.8rem] leading-5 text-[#e0b4bb]">
        Deleting your account is irreversible: your profile, posts, messages, subscriptions, and
        gifts will be permanently deleted.
      </p>
      {open ? (
        <div className="mt-2.5 grid gap-2">
          <input
            className="field px-4"
            type="password"
            autoComplete="current-password"
            placeholder="Password to confirm"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="flex gap-2">
            <button
              className="quiet-button flex-1"
              onClick={() => {
                setOpen(false);
                setPassword("");
              }}
            >
              Cancel
            </button>
            <button
              className="flex min-h-[46px] flex-1 items-center justify-center rounded-full border-0 bg-[#7a1f2b] px-4 text-sm font-extrabold text-white"
              onClick={() => remove.mutate()}
              disabled={remove.isPending || password.length < 1}
            >
              {remove.isPending ? "Deleting…" : "Delete permanently"}
            </button>
          </div>
          {remove.error ? (
            <p className="mb-0 text-xs text-[var(--danger)]">
              {remove.error.message}
            </p>
          ) : null}
        </div>
      ) : (
        <button
          className="mt-2.5 min-h-11 w-full rounded-full border-0 bg-transparent text-sm font-extrabold text-[var(--danger)]"
          onClick={() => setOpen(true)}
        >
          Delete account
        </button>
      )}
    </div>
  );
}


function NameStylePicker({
  name,
  color,
  face,
  effect,
  premium,
  passStyles,
  onFace,
  onEffect
}: {
  name: string;
  color: string;
  face: string;
  effect: string;
  premium: boolean;
  passStyles: string[];
  onFace: (slug: string) => void;
  onEffect: (slug: string) => void;
}) {
  const { t } = useLocale();
  const styled = { profile_color: color, name_font: face, name_effect: effect };
  return (
    <section className="grid gap-3" aria-label={t("Name style")}>
      <div className="relative grid min-h-[92px] place-items-center overflow-hidden rounded-[20px] bg-[radial-gradient(120%_90%_at_50%_0%,#1b1a26_0%,#0b0b0e_70%)] px-4 shadow-[inset_0_0_0_1px_var(--line)]">
        <span className="max-w-full truncate text-[1.7rem] font-extrabold leading-tight" style={nickStyle(styled, { gradient: true })}>
          {name}
        </span>
      </div>
      <div>
        <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Name font")}</p>
        <div className="grid grid-cols-4 gap-2">
          {NAME_FONTS.map((option) => {
            const selected = face === option.slug;
            return (
              <button
                key={option.slug}
                type="button"
                disabled={!premium && option.slug !== "default" && option.slug !== face && !passStyles.includes(`name_font:${option.slug}`)}
                onClick={() => onFace(option.slug)}
                aria-pressed={selected}
                aria-label={option.label}
                className="grid min-h-[64px] place-items-center gap-0.5 rounded-[14px] border-0 px-1 pb-1.5 pt-2 transition-[box-shadow,background-color,transform] duration-200 active:scale-95 disabled:opacity-40"
                style={{
                  background: selected ? "#16152a" : "#121216",
                  boxShadow: `inset 0 0 0 ${selected ? 1.5 : 1}px ${selected ? "var(--primary-strong)" : "var(--line)"}`
                }}
              >
                <span className="text-[1.25rem] leading-none text-[var(--ink)]" style={nameFace(option.slug).style}>Aa</span>
                <span className="max-w-full truncate text-[10.5px] font-semibold text-[var(--muted)]">{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Name effect")}</p>
        <div className="grid grid-cols-4 gap-2" role="radiogroup">
          {NAME_EFFECTS.map((option) => {
            const selected = effect === option.slug;
            return (
              <button
                key={option.slug}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!premium && option.slug !== "none" && option.slug !== effect && !passStyles.includes(`name_effect:${option.slug}`)}
                onClick={() => onEffect(option.slug)}
                className="grid min-h-[60px] place-items-center gap-0.5 rounded-[14px] border-0 px-1 pb-1.5 pt-2 transition-[box-shadow,background-color,transform] duration-200 active:scale-95 disabled:opacity-40"
                style={{
                  background: selected ? "#16152a" : "#121216",
                  boxShadow: `inset 0 0 0 ${selected ? 1.5 : 1}px ${selected ? "var(--primary-strong)" : "var(--line)"}`
                }}
              >
                <span className="text-[1.15rem] font-extrabold leading-none" style={nickStyle({ profile_color: color, name_font: face, name_effect: option.slug }, { gradient: true })}>Aa</span>
                <span className="max-w-full truncate text-[10.5px] font-semibold text-[var(--muted)]">{t(option.label)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}


/**
 * The profile's live background and pointer trail, chosen by watching them.
 *
 * Every background tile runs its own effect at a lighter density, so the choice is made by
 * looking rather than by reading a label. The trail cannot be shown in a tile (it belongs to
 * the pointer), so the chosen one simply follows the pointer while the sheet is open.
 */
function ProfileEffectsPicker({
  effect,
  trail,
  premium,
  onEffect,
  onTrail
}: {
  effect: string;
  trail: string;
  premium: boolean;
  onEffect: (slug: string) => void;
  onTrail: (slug: string) => void;
}) {
  const { t } = useLocale();
  return (
    <section className="grid gap-4" aria-label={t("Profile effects")}>
      <div>
        <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Animated background")}</p>
        <div className="grid grid-cols-3 gap-2" role="radiogroup">
          {PROFILE_EFFECTS.map((option) => {
            const selected = effect === option.slug;
            return (
              <button
                key={option.slug}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!premium && option.slug !== "none" && option.slug !== effect}
                onClick={() => onEffect(option.slug)}
                className="effect-tile border-0"
                style={{ boxShadow: `inset 0 0 0 ${selected ? 1.5 : 1}px ${selected ? "var(--primary-strong)" : "var(--line)"}` }}
              >
                <AmbientEffect kind={option.slug} dense={false} className="effect-preview-layer" />
                <span className="effect-tile-label">{t(option.label)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Pointer trail for visitors")}</p>
        <div className="grid grid-cols-4 gap-2" role="radiogroup">
          {PROFILE_TRAILS.map((option) => {
            const selected = trail === option.slug;
            return (
              <button
                key={option.slug}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!premium && option.slug !== "none" && option.slug !== trail}
                onClick={() => onTrail(option.slug)}
                className="min-h-11 rounded-[14px] border-0 px-1 text-[0.8rem] font-bold transition-[box-shadow,background-color,transform] duration-200 active:scale-95 disabled:opacity-40"
                style={{
                  background: selected ? "#16152a" : "#121216",
                  color: selected ? "var(--ink)" : "var(--muted)",
                  boxShadow: `inset 0 0 0 ${selected ? 1.5 : 1}px ${selected ? "var(--primary-strong)" : "var(--line)"}`
                }}
              >
                {t(option.label)}
              </button>
            );
          })}
        </div>
        {trail !== "none" ? (
          <p className="mb-0 mt-2 text-[0.78rem] text-[var(--dim)]">{t("Move the pointer: this is what visitors will see.")}</p>
        ) : null}
        <CursorTrail kind={trail} />
      </div>
    </section>
  );
}


type LookField =
  | "profile_layout"
  | "profile_icons"
  | "profile_tint"
  | "level_color"
  | "avatar_ring"
  | "card_frame"
  | "card_pattern"
  | "name_plate";

/** «Украшение»: the GRAM app's decorations, previewed around the owner's own avatar. */
function DecorationPicker({
  value,
  avatarUrl,
  name,
  premium,
  onChange
}: {
  value: string;
  avatarUrl: string | null;
  name: string;
  premium: boolean;
  onChange: (slug: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div>
      <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Avatar decoration")}</p>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t("Avatar decoration")}>
        {PROFILE_DECORATIONS.map((option) => {
          const selected = value === option.slug;
          return (
            <button
              key={option.slug}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!premium && option.slug !== "none" && option.slug !== value}
              onClick={() => onChange(option.slug)}
              className="grid min-h-[84px] place-items-center gap-1 rounded-[16px] border-0 px-1 pb-1.5 pt-2.5 transition-[box-shadow,transform] duration-200 active:scale-95 disabled:opacity-40"
              style={{
                background: selected ? "#16152a" : "#121216",
                boxShadow: `inset 0 0 0 ${selected ? 1.5 : 1}px ${selected ? "var(--primary-strong)" : "var(--line)"}`
              }}
            >
              <span className="relative inline-grid rounded-full p-[3px]">
                <UserAvatar src={avatarUrl} name={name} size={40} ringColor="var(--canvas)" />
                {option.slug !== "none" ? <span className="avatar-decoration" data-decoration={option.slug} aria-hidden /> : null}
              </span>
              <span className="max-w-full truncate text-[10.5px] font-semibold text-[var(--muted)]">{t(option.label)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Two colour wells for the page's own gradient, as the GRAM app's custom theme; Premium. */
function CustomThemePicker({
  from,
  to,
  premium,
  saved,
  onChange
}: {
  from: string;
  to: string;
  premium: boolean;
  saved: boolean;
  onChange: (from: string, to: string) => void;
}) {
  const { t } = useLocale();
  const active = Boolean(from && to);
  // Without Premium a saved pair can be kept or removed, not changed.
  const editable = premium;
  return (
    <div>
      <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Your own colours")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[0.85rem] text-[var(--muted)]">
          <input
            type="color"
            value={from || "#8f7dff"}
            disabled={!editable}
            onChange={(event) => onChange(event.target.value, to || "#5b4bc9")}
            className="size-10 cursor-pointer rounded-[10px] border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={t("Gradient start")}
          />
          {t("Start")}
        </label>
        <label className="flex items-center gap-2 text-[0.85rem] text-[var(--muted)]">
          <input
            type="color"
            value={to || "#5b4bc9"}
            disabled={!editable}
            onChange={(event) => onChange(from || "#8f7dff", event.target.value)}
            className="size-10 cursor-pointer rounded-[10px] border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={t("Gradient end")}
          />
          {t("End")}
        </label>
        <span
          aria-hidden
          className="h-8 min-w-24 flex-1 rounded-[10px]"
          style={{ background: active ? `linear-gradient(to right, ${from}, ${to})` : "var(--surface-raised)" }}
        />
        {active ? (
          <button type="button" className="quiet-button" onClick={() => onChange("", "")}>
            {t("Use the palette")}
          </button>
        ) : null}
      </div>
      <p className="mb-0 mt-2 text-[0.8rem] leading-5 text-[var(--dim)]">
        {editable
          ? t("Instead of a palette colour: your own gradient for your profile page, the same in the GRAM app.")
          : saved
            ? t("Changing custom colours needs GRAM Premium; you can keep or remove the current ones.")
            : t("Custom colours are a GRAM Premium feature.")}
      </p>
    </div>
  );
}

/** A wireframe of each layout, drawn in the owner's colours, so a layout is chosen by its shape. */
function LayoutMini({ slug, from, to }: { slug: string; from: string; to: string }) {
  const band = `linear-gradient(135deg, ${from}, ${to})`;
  const avatar = { background: `linear-gradient(160deg, ${from}, ${to})`, boxShadow: "0 0 0 3px #0d0d11" };
  switch (slug) {
    case "card":
      return (
        <span className="layout-mini">
          <i style={{ left: 6, right: 6, top: 6, height: 92, borderRadius: 10, background: `radial-gradient(120% 90% at 30% 0%, ${from}, #141414 75%)` }} />
          <i style={{ ...avatar, left: "50%", top: 14, width: 30, height: 30, marginLeft: -15 }} />
          <i style={{ left: "30%", right: "30%", top: 50, height: 6, background: "rgba(255,255,255,.8)" }} />
          {[0, 1, 2, 3].map((n) => <i key={n} style={{ left: `${10 + n * 20.5}%`, width: "18%", top: 66, height: 16, borderRadius: 5, background: "rgba(255,255,255,.14)" }} />)}
          <i style={{ left: 10, right: 10, top: 104, height: 10, borderRadius: 6, background: "rgba(255,255,255,.85)" }} />
        </span>
      );
    case "centered":
      return (
        <span className="layout-mini">
          <i style={{ ...avatar, left: "50%", top: 14, width: 34, height: 34, marginLeft: -17 }} />
          <i style={{ left: "30%", right: "30%", top: 56, height: 6 }} />
          {[0, 1, 2].map((n) => <i key={n} style={{ left: `${14 + n * 25}%`, width: "21%", top: 72, height: 16, borderRadius: 5 }} />)}
          <i style={{ left: "14%", right: "14%", top: 96, height: 4 }} />
        </span>
      );
    case "telegram":
      return (
        <span className="layout-mini">
          <i style={{ left: 0, right: 0, top: 0, height: 84, borderRadius: 0, background: `radial-gradient(70% 60% at 50% 30%, ${from}, ${to} 75%, #0d0d11)` }} />
          <i style={{ ...avatar, left: "50%", top: 12, width: 32, height: 32, marginLeft: -16, background: "rgba(255,255,255,.85)", boxShadow: "none" }} />
          <i style={{ left: "32%", right: "32%", top: 50, height: 6, background: "rgba(255,255,255,.85)" }} />
          {[0, 1, 2].map((n) => <i key={n} style={{ left: `${14 + n * 25}%`, width: "21%", top: 64, height: 14, borderRadius: 5, background: "rgba(255,255,255,.25)" }} />)}
          <i style={{ left: "14%", right: "14%", top: 96, height: 4 }} />
        </span>
      );
    case "discord":
      return (
        <span className="layout-mini">
          <i style={{ left: 0, right: 0, top: 0, height: 34, borderRadius: 0, background: band }} />
          <i style={{ ...avatar, left: 12, top: 18, width: 32, height: 32, boxShadow: "0 0 0 4px #0d0d11" }} />
          <i style={{ left: 12, width: "40%", top: 58, height: 6 }} />
          <i style={{ left: 12, width: "46%", top: 70, height: 14, borderRadius: 5, background: band }} />
          <i style={{ left: "56%", width: "16%", top: 70, height: 14, borderRadius: 5 }} />
          <i style={{ left: "76%", width: "16%", top: 70, height: 14, borderRadius: 5 }} />
          <i style={{ left: 12, right: 12, top: 90, height: 14, borderRadius: 5, background: "rgba(255,255,255,.08)" }} />
        </span>
      );
    case "steam":
      return (
        <span className="layout-mini" style={{ background: "linear-gradient(180deg, #2a475e, #1b2838)" }}>
          <i style={{ left: 12, top: 14, width: 34, height: 34, borderRadius: 7, background: `linear-gradient(160deg, ${from}, ${to})` }} />
          <i style={{ left: 54, right: 16, top: 20, height: 6, background: "rgba(255,255,255,.75)" }} />
          <i style={{ left: 54, width: "30%", top: 32, height: 4 }} />
          {[0, 1, 2].map((n) => <i key={n} style={{ left: `${8 + n * 29}%`, width: "26%", top: 60, height: 16, borderRadius: 5, background: "rgba(103,193,245,.22)" }} />)}
          <i style={{ left: 12, right: 12, top: 88, height: 12, borderRadius: 4, background: "rgba(0,0,0,.25)" }} />
        </span>
      );
    default:
      return (
        <span className="layout-mini">
          <i style={{ left: 0, right: 0, top: 0, height: 40, borderRadius: 0, background: "linear-gradient(135deg, #2b3550, #141822)" }} />
          <i style={{ ...avatar, left: 12, top: 24, width: 32, height: 32 }} />
          <i style={{ right: 12, width: "24%", top: 46, height: 10, background: "rgba(255,255,255,.75)" }} />
          <i style={{ left: 12, width: "42%", top: 66, height: 6 }} />
          <i style={{ left: 12, width: "28%", top: 78, height: 4 }} />
          <i style={{ left: 12, right: 12, top: 94, height: 4 }} />
        </span>
      );
  }
}

/**
 * The profile card's look: layout, icon tiles, tint, level shield and avatar ring.
 *
 * Each option is drawn rather than named — a wireframe of the layout, a row of tiles in the
 * icon style, the shield in its colour, a small avatar inside the ring — and everything beyond
 * the default is Premium, keeping whatever was chosen before.
 */
function NameMarksPicker({
  value,
  premium,
  name,
  onChange
}: {
  value: string[];
  premium: boolean;
  name: string;
  onChange: (next: string[]) => void;
}) {
  const { t } = useLocale();
  const limit = premium ? NAME_MARKS_PREMIUM : NAME_MARKS_FREE;
  const toggle = (slug: string) =>
    onChange(value.includes(slug) ? value.filter((item) => item !== slug) : value.length >= limit ? value : [...value, slug]);
  return (
    <section className="grid gap-2.5">
      <div className="flex items-center justify-between">
        <p className="m-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Special check-marks")}</p>
        <span className="tabular text-[12px] font-bold text-[var(--muted)]">
          {value.length}/{limit}
        </span>
      </div>
      <div className="flex min-h-12 items-center justify-center gap-1.5 rounded-[16px] bg-white/[0.04] px-3 py-2">
        <span className="truncate text-[16px] font-extrabold">{name}</span>
        <NameMarks marks={value} size={20} />
      </div>
      {(["special", "themed"] as const).map((group) => (
        <div key={group} className="grid gap-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--dim)]">
            {group === "special" ? t("Special and meme") : t("Themed")}
          </span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {NAME_MARKS.filter((mark) => mark.group === group).map((mark) => {
              const on = value.includes(mark.slug);
              return (
                <button
                  key={mark.slug}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && value.length >= limit}
                  onClick={() => toggle(mark.slug)}
                  className="name-mark-choice"
                >
                  <NameMark slug={mark.slug} size={30} />
                  <span className="name-mark-choice-label">{t(mark.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="m-0 text-[12px] leading-[1.45] text-[var(--muted)]">
        {t("Put them on yourself: up to 3, or up to 7 with GRAM Premium. Official marks and achievements are given only by GRAM.")}
      </p>
    </section>
  );
}

function ProfileLookPicker({
  color,
  avatarUrl,
  name,
  premium,
  passStyles,
  value,
  onChange,
  part
}: {
  /** «Оформление» shows the look of the card; «Рамки» only the frame and the avatar ring. */
  part: "look" | "frames";
  color: string;
  avatarUrl: string | null;
  name: string;
  premium: boolean;
  passStyles: string[];
  value: {
    layout: string;
    icons: string;
    tint: string;
    level: string;
    ring: string;
    frame: string;
    pattern: string;
    plate: string;
  };
  onChange: (field: LookField, slug: string) => void;
}) {
  const { t } = useLocale();
  const theme = profileTheme(color);
  const themed = theme.slug !== "default";
  const from = themed ? theme.from : "#9aa0ff";
  const to = themed ? theme.to : "#5b4bc9";
  const vars = {
    "--theme-from": themed ? theme.from : "#c9c9d6",
    "--theme-to": themed ? theme.to : "#7c7c8c",
    "--theme-accent": themed ? theme.accent : "#a3a3b5",
    "--theme-on": themed ? theme.onAccent : "#111114"
  } as React.CSSProperties;
  const locked = (slug: string, plain: string, current: string) => !premium && slug !== plain && slug !== current;
  const tile = (selected: boolean) => ({
    background: selected ? "#16152a" : "#121216",
    boxShadow: `inset 0 0 0 ${selected ? 1.5 : 1}px ${selected ? "var(--primary-strong)" : "var(--line)"}`
  });
  const level = levelColor(value.level);
  return (
    <section className="grid gap-4" aria-label={t("Profile look")} style={vars}>
      {part === "look" ? (
      <div>
          <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Profile layout")}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup">
            {PROFILE_LAYOUTS.map((option) => {
              const selected = value.layout === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={locked(option.slug, "classic", value.layout)}
                  onClick={() => onChange("profile_layout", option.slug)}
                  className="grid gap-1.5 rounded-[16px] border-0 p-1.5 pb-2 text-left transition-[box-shadow,transform] duration-200 active:scale-[0.97] disabled:opacity-40"
                  style={tile(selected)}
                >
                  <LayoutMini slug={option.slug} from={from} to={to} />
                  <span className="px-1 text-[12.5px] font-bold text-[var(--ink)]">{t(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {part === "look" ? (
      <div>
          <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Profile icons")}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup">
            {PROFILE_ICON_STYLES.map((option) => {
              const selected = value.icons === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={locked(option.slug, "color", value.icons)}
                  onClick={() => onChange("profile_icons", option.slug)}
                  className="grid gap-2 rounded-[16px] border-0 p-2.5 text-left transition-[box-shadow,transform] duration-200 active:scale-[0.97] disabled:opacity-40"
                  style={tile(selected)}
                >
                  <span className="flex gap-1.5" data-icons={option.slug}>
                    {([
                      ["#34c771", "linear-gradient(160deg, #5ee08c, #22b35e)", MapPin],
                      ["#3b9bff", "linear-gradient(160deg, #5ab8ff, #1f7cf0)", Globe],
                      ["#ffa53a", "linear-gradient(160deg, #ffc35a, #ff8a1f)", GiftGlyph]
                    ] as const).map(([solid, gradient, Icon]) => (
                      <span
                        key={solid}
                        className="info-tile grid size-[28px] place-items-center rounded-[8px] text-white"
                        style={{ "--tile": gradient, "--tile-solid": solid } as React.CSSProperties}
                      >
                        <Icon size={15} weight="fill" />
                      </span>
                    ))}
                  </span>
                  <span className="text-[12px] font-bold text-[var(--ink)]">{t(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {part === "look" ? (
      <div>
          <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Card background")}</p>
          <div className="grid grid-cols-3 gap-1 rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]" role="radiogroup">
            {PROFILE_TINTS.map((option) => {
              const selected = value.tint === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={locked(option.slug, "none", value.tint)}
                  onClick={() => onChange("profile_tint", option.slug)}
                  className="min-h-10 rounded-full border-0 text-[0.84rem] font-bold transition-colors duration-200 disabled:opacity-40"
                  style={selected ? { background: "var(--selection-surface, #26232f)", color: "var(--ink)", boxShadow: "inset 0 0 0 1px rgba(143,125,255,.35)" } : { background: "transparent", color: "var(--muted)" }}
                >
                  {t(option.label)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {part === "look" ? (
      <div>
          <p className="mb-2 mt-0 flex items-center gap-2 text-[0.8rem] font-bold text-[var(--muted)]">
            {t("Level badge colour")}
            <span
              className="rating-badge"
              style={{ "--level-from": level.from, "--level-to": level.to, "--level-ink": level.ink, cursor: "default" } as React.CSSProperties}
            >
              7
            </span>
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {LEVEL_COLORS.map((option) => {
              const selected = value.level === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={option.slug}
                  disabled={locked(option.slug, "violet", value.level)}
                  onClick={() => onChange("level_color", option.slug)}
                  className="size-9 rounded-full border-0 transition-transform duration-200 active:scale-90 disabled:opacity-40"
                  style={{
                    background: `linear-gradient(160deg, ${option.from}, ${option.to})`,
                    boxShadow: selected ? "0 0 0 2px var(--canvas), 0 0 0 4px var(--primary-strong)" : "inset 0 0 0 1px rgba(255,255,255,.15)"
                  }}
                />
              );
            })}
          </div>
        </div>
      ) : null}

      {part === "frames" ? (
      <div>
          <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Card frame")}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup">
            {CARD_FRAMES.map((option) => {
              const selected = value.frame === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={locked(option.slug, "none", value.frame) && !passStyles.includes(`card_frame:${option.slug}`)}
                  onClick={() => onChange("card_frame", option.slug)}
                  className="grid gap-2 rounded-[16px] border-0 p-2.5 transition-[box-shadow,transform] duration-200 active:scale-95 disabled:opacity-40"
                  style={tile(selected)}
                >
                  <span className="profile-card frame-mini" data-frame={option.slug} data-pattern="none" />
                  <span className="truncate text-[11.5px] font-bold text-[var(--ink)]">{t(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {part === "look" ? (
      <div>
          <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Card pattern")}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="radiogroup">
            {CARD_PATTERNS.map((option) => {
              const selected = value.pattern === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={locked(option.slug, "none", value.pattern)}
                  onClick={() => onChange("card_pattern", option.slug)}
                  className="grid gap-2 rounded-[16px] border-0 p-2 transition-[box-shadow,transform] duration-200 active:scale-95 disabled:opacity-40"
                  style={tile(selected)}
                >
                  <span className="profile-card pattern-mini" data-frame="none" data-pattern={option.slug} />
                  <span className="truncate text-[11.5px] font-bold text-[var(--ink)]">{t(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {part === "look" ? (
      <div>
          <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Name plate")}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
            {NAME_PLATES.map((option) => {
              const selected = value.plate === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={locked(option.slug, "none", value.plate) && !passStyles.includes(`name_plate:${option.slug}`)}
                  onClick={() => onChange("name_plate", option.slug)}
                  className="grid min-h-[72px] place-items-center gap-1 rounded-[16px] border-0 p-2 transition-[box-shadow,transform] duration-200 active:scale-95 disabled:opacity-40"
                  style={tile(selected)}
                >
                  <span data-plate={option.slug} className="plate-mini">
                    <span className="profile-name-row inline-flex">
                      <span className="text-[15px] font-extrabold">{name.split(" ")[0]}</span>
                    </span>
                  </span>
                  <span className="truncate text-[11px] font-semibold text-[var(--muted)]">{t(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {part === "frames" ? (
      <div>
          <p className="mb-2 mt-0 text-[0.8rem] font-bold text-[var(--muted)]">{t("Avatar ring")}</p>
          <div className="grid grid-cols-4 gap-2" role="radiogroup">
            {AVATAR_RINGS.map((option) => {
              const selected = value.ring === option.slug;
              return (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={locked(option.slug, "none", value.ring) && !passStyles.includes(`avatar_ring:${option.slug}`)}
                  onClick={() => onChange("avatar_ring", option.slug)}
                  className="grid min-h-[84px] place-items-center gap-1 rounded-[16px] border-0 px-1 pb-1.5 pt-2.5 transition-[box-shadow,transform] duration-200 active:scale-95 disabled:opacity-40"
                  style={tile(selected)}
                >
                  <span
                    className="avatar-halo relative rounded-full p-[3px]"
                    data-ring={option.slug}
                    style={{ "--halo": "linear-gradient(160deg, #3a3a44, #141419)", "--halo-glow": "rgba(0,0,0,0)" } as React.CSSProperties}
                  >
                    <UserAvatar src={avatarUrl} name={name} size={40} ringColor="var(--canvas)" />
                  </span>
                  <span className="max-w-full truncate text-[10.5px] font-semibold text-[var(--muted)]">{t(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}

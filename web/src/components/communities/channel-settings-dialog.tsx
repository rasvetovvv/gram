"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { AtSign, Camera, ImagePlus, Plus, ShieldCheck, Star, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { socialApi } from "@/lib/social-api";
import type { Community } from "@/lib/social-types";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";

function cleanUrl(value: string | null | undefined) {
  return value ? value.replace(/["\\\n\r]/g, "") : "";
}

/**
 * «Настройки канала», as the reference lays it out: Cancel / title / Done on top, the cover and
 * picture, the fields, the channel's extra addresses, and its administrators.
 *
 * Pictures are saved the moment they are picked; the text fields wait for «Готово».
 * Administrators and addresses are the owner's alone — an administrator sees the rest.
 */
export function ChannelSettingsDialog({
  community,
  open,
  onOpenChange
}: {
  community: Community;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="nc-overlay" />
        <Dialog.Content className="nc-panel cs-panel" aria-describedby={undefined}>
          <ChannelSettingsForm community={community} onClose={() => onOpenChange(false)} />
          <Dialog.Title className="sr-only">{t("Channel settings")}</Dialog.Title>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ChannelSettingsForm({ community, onClose }: { community: Community; onClose: () => void }) {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const coverInput = useRef<HTMLInputElement>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    title: community.title ?? community.name,
    description: community.description ?? "",
    category: community.category ?? "",
    location: community.location ?? "",
    website_url: community.website_url ?? ""
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["community", community.slug] }),
      queryClient.invalidateQueries({ queryKey: ["community-members", community.slug] }),
      queryClient.invalidateQueries({ queryKey: ["communities"] }),
      queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
      queryClient.invalidateQueries({ queryKey: ["usernames"] })
    ]);

  const save = useMutation({
    mutationFn: () => socialApi.updateCommunity(community.slug, { ...form, title: form.title.trim() }),
    onSuccess: async () => {
      await refresh();
      notify(t("Channel updated"), { variant: "success" });
      onClose();
    },
    onError: (error: Error) => notify(t("Couldn't save"), { variant: "error", detail: error.message })
  });

  const upload = useMutation({
    mutationFn: ({ kind, file }: { kind: "avatar" | "cover"; file: File }) =>
      kind === "avatar"
        ? api.uploadCommunityAvatar(community.slug, file)
        : api.uploadCommunityCover(community.slug, file),
    onSuccess: refresh,
    onError: (error: Error) => notify(t("Couldn't upload"), { variant: "error", detail: error.message })
  });
  const pending = upload.isPending ? upload.variables?.kind : null;
  const cover = cleanUrl(community.cover_url);
  const avatar = cleanUrl(community.avatar_url);
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }))
  });

  return (
    <>
      <div className="cs-head">
        <button type="button" className="cs-cancel" onClick={onClose}>
          {t("Cancel")}
        </button>
        <span className="cs-title" aria-hidden>
          {t("Channel settings")}
        </span>
        <button
          type="button"
          className="cs-done"
          disabled={save.isPending || !form.title.trim()}
          onClick={() => save.mutate()}
        >
          {save.isPending ? t("Saving…") : t("Done")}
        </button>
      </div>

      <div className="cs-body">
        <div className="cs-cover" data-seed={community.slug.length % 4}>
          {cover ? (
            /\.(mp4|webm)$/i.test(cover) ? (
              <video src={cover} autoPlay muted loop playsInline />
            ) : (
              <span className="cs-cover-image" style={{ backgroundImage: `url("${cover}")` }} />
            )
          ) : null}
          <button
            type="button"
            className="cs-cover-pick"
            aria-label={t("Change cover")}
            disabled={pending === "cover"}
            onClick={() => coverInput.current?.click()}
          >
            <ImagePlus size={22} />
          </button>
          <button
            type="button"
            className="cs-avatar"
            aria-label={t("Change channel picture")}
            disabled={pending === "avatar"}
            onClick={() => avatarInput.current?.click()}
          >
            {avatar ? (
              /\.(mp4|webm)$/i.test(avatar) ? (
                <video src={avatar} autoPlay muted loop playsInline />
              ) : (
                <span className="cs-avatar-image" style={{ backgroundImage: `url("${avatar}")` }} />
              )
            ) : null}
            <span className="cs-avatar-icon">
              <Camera size={20} />
            </span>
          </button>
          {(["cover", "avatar"] as const).map((kind) => (
            <input
              key={kind}
              ref={kind === "cover" ? coverInput : avatarInput}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) upload.mutate({ kind, file });
              }}
            />
          ))}
        </div>

        <label className="cs-field">
          <span className="cs-label">{t("Channel title")}</span>
          <input className="cs-input" maxLength={100} {...field("title")} />
        </label>
        <div className="cs-field">
          <span className="cs-label">{t("Public link")}</span>
          <span className="cs-input cs-input--locked">
            <span className="truncate">@{community.slug}</span>
            <span className="cs-locked">{t("can't be changed")}</span>
          </span>
        </div>
        <label className="cs-field">
          <span className="cs-label">{t("Description")}</span>
          <textarea className="cs-input cs-textarea" rows={4} maxLength={500} {...field("description")} />
          <span className="cs-count">{form.description.length}/500</span>
        </label>
        <label className="cs-field">
          <span className="cs-label">{t("Category")}</span>
          <input className="cs-input" maxLength={60} placeholder={t("For example: News")} {...field("category")} />
        </label>
        <label className="cs-field">
          <span className="cs-label">{t("Location")}</span>
          <input className="cs-input" maxLength={80} placeholder={t("Moscow, Russia")} {...field("location")} />
        </label>
        <label className="cs-field">
          <span className="cs-label">{t("Website")}</span>
          <input
            className="cs-input"
            maxLength={500}
            inputMode="url"
            placeholder="example.com"
            {...field("website_url")}
          />
        </label>

        {community.is_owner ? (
          <>
            <ChannelAddresses community={community} refresh={refresh} />
            <ChannelAdmins community={community} />
          </>
        ) : null}
      </div>
    </>
  );
}

/**
 * «Псевдонимы». In GRAM every handle is one namespace shared with people and the market, so an
 * extra address is a username the owner holds and links here — not a free word.
 */
function ChannelAddresses({ community, refresh }: { community: Community; refresh: () => Promise<unknown> }) {
  const { t } = useLocale();
  const { notify } = useToast();
  const handles = useQuery({ queryKey: ["usernames"], queryFn: api.usernames });
  const attachable = (handles.data ?? []).filter(
    (item) => item.is_owned_by_me && !item.community_slug && !item.is_primary_handle
  );
  const attached = (handles.data ?? []).filter((item) => item.community_slug === community.slug);
  const addresses = community.usernames ?? [community.slug];
  const fail = (error: Error) => notify(t("Couldn't change the address"), { variant: "error", detail: error.message });
  const attach = useMutation({
    mutationFn: (username: string) => api.attachCommunityUsername(community.slug, username),
    onSuccess: refresh,
    onError: fail
  });
  const detach = useMutation({
    mutationFn: (assetId: string) => api.detachCommunityUsername(community.slug, assetId),
    onSuccess: refresh,
    onError: fail
  });
  const makePrimary = useMutation({
    mutationFn: (assetId: string) => api.setCommunityPrimaryUsername(community.slug, assetId),
    onSuccess: refresh,
    onError: fail
  });

  return (
    <div className="cs-field">
      <span className="cs-label">{t("Aliases")}</span>
      <div className="cs-list">
        {addresses.map((handle, index) => {
          const asset = attached.find((item) => item.username === handle);
          return (
            <div key={handle} className="cs-list-row">
              <AtSign size={15} className="flex-none text-[var(--muted)]" />
              <span className="min-w-0 flex-1 truncate font-semibold">{handle}</span>
              {index === 0 ? (
                <span className="cs-badge cs-badge--primary">{t("main")}</span>
              ) : asset ? (
                <>
                  <button
                    type="button"
                    className="cs-link-button"
                    disabled={makePrimary.isPending}
                    onClick={() => makePrimary.mutate(asset.id)}
                  >
                    {t("make main")}
                  </button>
                  <button
                    type="button"
                    className="cs-remove"
                    aria-label={`${t("Unlink")} @${handle}`}
                    disabled={detach.isPending}
                    onClick={() => detach.mutate(asset.id)}
                  >
                    <X size={14} />
                  </button>
                </>
              ) : null}
            </div>
          );
        })}
        {attachable.map((item) => (
          <button
            key={item.id}
            type="button"
            className="cs-list-row cs-list-row--add"
            disabled={attach.isPending || item.status === "listed"}
            onClick={() => attach.mutate(item.username)}
          >
            <Plus size={15} className="flex-none" />
            <span className="min-w-0 flex-1 truncate text-left">@{item.username}</span>
            {item.status === "listed" ? (
              <span className="cs-hint-inline">
                <Star size={11} fill="currentColor" /> {t("on sale")}
              </span>
            ) : (
              <span className="cs-hint-inline">{t("attach")}</span>
            )}
          </button>
        ))}
      </div>
      <p className="cs-note">
        {attachable.length
          ? t("Your free usernames can open this channel too: /c/alias.")
          : t("Extra addresses are usernames you own. Claim or buy one on the market, and it can open this channel as /c/alias.")}
      </p>
    </div>
  );
}

/** «Администраторы»: a subscriber's @username in, a role badge out. */
function ChannelAdmins({ community }: { community: Community }) {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const members = useQuery({
    queryKey: ["community-members", community.slug],
    queryFn: () => socialApi.communityMembers(community.slug)
  });
  const staff = (members.data ?? []).filter((item) => item.role !== "member");
  const store = (list: Awaited<ReturnType<typeof socialApi.communityMembers>>) =>
    queryClient.setQueryData(["community-members", community.slug], list);
  const add = useMutation({
    mutationFn: () => socialApi.addCommunityAdmin(community.slug, username.trim().replace(/^@/, "")),
    onSuccess: (list) => {
      store(list);
      setUsername("");
    },
  });
  const remove = useMutation({
    mutationFn: (handle: string) => socialApi.removeCommunityAdmin(community.slug, handle),
    onSuccess: store,
    onError: (error: Error) => notify(t("Couldn't remove"), { variant: "error", detail: error.message })
  });

  return (
    <div className="cs-field">
      <span className="cs-label cs-label--icon">
        <ShieldCheck size={13} />
        {t("Administrators")}
      </span>
      <form
        className="cs-admin-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (username.trim()) add.mutate();
        }}
      >
        <span className="cs-input cs-input--prefix">
          <span aria-hidden>@</span>
          <input
            value={username}
            maxLength={64}
            placeholder="username"
            autoCapitalize="off"
            spellCheck={false}
            aria-label={t("Administrator's username")}
            onChange={(event) => setUsername(event.target.value.replace(/\s/g, ""))}
          />
        </span>
        <button type="submit" className="cs-add" disabled={!username.trim() || add.isPending}>
          <Plus size={16} />
          {t("Add")}
        </button>
      </form>
      {add.isError ? (
        <p className="cs-note cs-note--error" role="alert">
          {add.error instanceof Error ? add.error.message : t("Couldn't add an administrator")}
        </p>
      ) : null}
      <div className="cs-staff">
        {members.isLoading ? (
          <span className="block h-12 animate-pulse rounded-[12px] bg-white/[0.05]" />
        ) : (
          staff.map((item) => (
            <div key={item.user.id} className="cs-staff-row">
              <UserAvatar src={item.user.avatar_url} name={item.user.display_name} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{item.user.display_name}</span>
                <span className="block truncate text-[12.5px] text-[var(--muted)]">
                  @{item.user.username} · {item.role === "owner" ? t("Owner") : t("Admin")}
                </span>
              </span>
              <span className={`cs-badge ${item.role === "owner" ? "cs-badge--owner" : ""}`}>
                {item.role === "owner" ? t("Owner") : t("Admin")}
              </span>
              {item.role === "admin" ? (
                <button
                  type="button"
                  className="cs-remove"
                  aria-label={`${t("Remove administrator")} @${item.user.username}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(item.user.username)}
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
          ))
        )}
      </div>
      <p className="cs-note">{t("An administrator posts, adds stories and edits these settings. They must be subscribed first.")}</p>
    </div>
  );
}

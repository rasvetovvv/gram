"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef, useState, type ComponentType } from "react";
import { ArrowLeft, Bell, BellOff, Camera, Heart, Link2, LockKeyhole, LogOut, MessageSquare, Pencil, ShieldCheck, Trash2, UserPlus, Users, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Chat } from "@/lib/types";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";
import { channelHandlePattern } from "./new-chat-channel-dialog";
import { PeoplePicker } from "./people-picker";

type Page = "home" | "edit" | "access" | "subscribers" | "admins" | "discussion";
const titles: Record<Page, string> = {
  home: "Channel", edit: "Edit channel", access: "Channel type", subscribers: "Subscribers",
  admins: "Administrators", discussion: "Discussion"
};

export function ChatChannelInfo({ chat, username, onClose }: { chat: Chat; username?: string; onClose: () => void }) {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState<Page>("home");
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<"delete" | "rotate" | "leave" | null>(null);
  const [title, setTitle] = useState(chat.title ?? "");
  const [description, setDescription] = useState(chat.channel_description ?? "");
  const [isPublic, setIsPublic] = useState(Boolean(chat.is_public));
  const [handle, setHandle] = useState(chat.channel_handle ?? "");
  const canManage = Boolean(chat.can_publish);

  const roster = useQuery({
    queryKey: ["chat-members", chat.id], queryFn: () => api.chatMembers(chat.id), enabled: canManage
  });
  const members = roster.data?.members ?? [];

  function refresh(next?: Chat) {
    if (next) {
      queryClient.setQueryData<Chat[]>(["chats"], (current) => current?.map((row) => row.id === next.id ? next : row));
    }
    void queryClient.invalidateQueries({ queryKey: ["chats"] });
    void queryClient.invalidateQueries({ queryKey: ["chat-info", chat.id] });
    void queryClient.invalidateQueries({ queryKey: ["chat-members", chat.id] });
  }

  function returnToChats() {
    queryClient.setQueryData<Chat[]>(["chats"], (current) => current?.filter((row) => row.id !== chat.id));
    refresh();
    onClose();
    router.replace("/chats", { scroll: false });
  }

  const update = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateChatChannel>[1]) => api.updateChatChannel(chat.id, patch),
    onSuccess: (next) => { refresh(next); setPage("home"); }
  });
  const photo = useMutation({
    mutationFn: (file: File) => api.uploadChatChannelAvatar(chat.id, file), onSuccess: refresh
  });
  const mute = useMutation({ mutationFn: () => api.updateChatState(chat.id, { muted: !chat.muted }), onSuccess: refresh });
  const add = useMutation({
    mutationFn: (values: string[]) => api.addGroupMembers(chat.id, values),
    onSuccess: (next) => { refresh(next); setAdding(false); }
  });
  const role = useMutation({
    mutationFn: ({ user, admin }: { user: string; admin: boolean }) => api.setChatChannelAdmin(chat.id, user, admin),
    onSuccess: () => refresh()
  });
  const remove = useMutation({ mutationFn: (user: string) => api.removeGroupMember(chat.id, user), onSuccess: () => refresh() });
  const discussion = useMutation({
    mutationFn: () => api.openChatChannelDiscussion(chat.id),
    onSuccess: (group) => { refresh(); onClose(); router.push(`/chats?chat=${group.id}`, { scroll: false }); }
  });
  const confirmed = useMutation({
    mutationFn: async (action: NonNullable<typeof confirm>) => {
      if (action === "rotate") return api.rotateChatChannelInvite(chat.id);
      if (action === "delete") await api.deleteChatChannel(chat.id);
      if (action === "leave" && username) await api.removeGroupMember(chat.id, username);
    },
    onSuccess: (next) => {
      setConfirm(null);
      if (next) refresh(next);
      else returnToChats();
    }
  });

  const path = chat.is_public && chat.channel_handle ? `/ch/${chat.channel_handle}`
    : chat.invite_code ? `/join/${chat.invite_code}` : null;
  const admins = members.filter((member) => member.is_owner || member.is_channel_admin);
  const channelCount = `${chat.members_count ?? 0} ${t("subscribers")}`;

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(new URL(link, window.location.origin).href);
      notify(t("Link copied"), { variant: "success" });
    } catch {
      notify(t("Couldn't copy the link"), { variant: "error" });
    }
  }

  function go(next: Page) {
    update.reset();
    setPage(next);
  }

  const error = update.error ?? photo.error ?? mute.error ?? role.error ?? remove.error ?? discussion.error;

  return (
    <aside aria-label={t("Channel")} className="chat-info-sheet fixed inset-0 z-[70] flex flex-col bg-[var(--sheet)] text-[var(--ink)]">
      <header className="flex shrink-0 items-center gap-2 border-b border-[var(--sheet-line)] px-2 py-3">
        <button type="button" className="icon-button" aria-label={t(page === "home" ? "Close" : "Back")}
          onClick={() => page === "home" ? onClose() : go("home")}>
          {page === "home" ? <X size={21} /> : <ArrowLeft size={21} />}
        </button>
        <h2 className="m-0 min-w-0 flex-1 text-[18px] font-semibold">{t(titles[page])}</h2>
        {page === "subscribers" && chat.is_owner ? (
          <button type="button" className="icon-button" aria-label={t("Add subscribers")} onClick={() => { add.reset(); setAdding(true); }}>
            <UserPlus size={19} />
          </button>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6">
        {page === "home" ? (
          <>
            <div className="grid justify-items-center gap-2 px-4 py-6 text-center">
              <UserAvatar src={chat.avatar_url} name={chat.title ?? t("Channel")} size={84} />
              <strong className="mt-1 break-all text-xl">{chat.title}</strong>
              <span className="text-sm text-[var(--muted)]">{channelCount}</span>
              {chat.channel_description ? <p className="m-0 max-w-full whitespace-pre-wrap break-words text-sm">{chat.channel_description}</p> : null}
            </div>
            <div className="border-t border-[var(--sheet-line)] px-2 py-1">
              {path ? <ChannelRow icon={Link2} label={t(chat.is_public ? "Public link" : "Invitation link")} value={path} onClick={() => void copyLink(path)} /> : null}
              <ChannelRow icon={chat.muted ? BellOff : Bell} label={t("Notifications")} value={t(chat.muted ? "Off" : "On")}
                disabled={mute.isPending} onClick={() => mute.mutate()} />
            </div>
            {canManage ? (
              <div className="grid border-t border-[var(--sheet-line)] px-2 py-1">
                <ChannelRow icon={Pencil} label={t("Edit channel")} onClick={() => {
                  setTitle(chat.title ?? ""); setDescription(chat.channel_description ?? ""); go("edit");
                }} />
                {chat.is_owner ? (
                  <>
                    <ChannelRow icon={LockKeyhole} label={t("Channel type")} value={t(chat.is_public ? "Public channel" : "Private channel")}
                      onClick={() => { setIsPublic(Boolean(chat.is_public)); setHandle(chat.channel_handle ?? ""); go("access"); }} />
                    {!chat.is_public ? <ChannelRow icon={Link2} label={t("Reset invitation link")} onClick={() => { confirmed.reset(); setConfirm("rotate"); }} /> : null}
                  </>
                ) : null}
                <ChannelRow icon={Heart} label={t("Reactions")} value={t(chat.channel_reactions === false ? "Off" : "On")}
                  disabled={update.isPending} onClick={() => update.mutate({ reactions: chat.channel_reactions === false })} />
                <ChannelRow icon={Users} label={t("Subscribers")} value={String(chat.members_count ?? 0)} onClick={() => go("subscribers")} />
                <ChannelRow icon={ShieldCheck} label={t("Administrators")} value={roster.isSuccess ? String(admins.length) : undefined} onClick={() => go("admins")} />
              </div>
            ) : null}
            <div className="grid border-t border-[var(--sheet-line)] px-2 py-1">
              {chat.is_owner || chat.has_discussion ? <ChannelRow icon={MessageSquare} label={t("Discussion")}
                value={t(chat.has_discussion ? "On" : "Off")} onClick={() => go("discussion")} /> : null}
              {chat.is_owner ? <ChannelRow icon={Trash2} label={t("Delete channel")} danger onClick={() => { confirmed.reset(); setConfirm("delete"); }} /> : null}
              {!chat.is_owner && username ? <ChannelRow icon={LogOut} label={t("Unsubscribe")} danger onClick={() => { confirmed.reset(); setConfirm("leave"); }} /> : null}
            </div>
          </>
        ) : null}

        {page === "edit" || page === "access" ? (
          <form className="grid gap-4 p-4" onSubmit={(event) => {
            event.preventDefault();
            if (update.isPending) return;
            if (page === "edit" && title.trim()) update.mutate({ title: title.trim(), description });
            if (page === "access" && (!isPublic || channelHandlePattern.test(handle))) {
              update.mutate({ is_public: isPublic, ...(isPublic ? { handle } : {}) });
            }
          }}>
            {page === "edit" ? (
              <>
                <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) photo.mutate(file);
                }} />
                <button type="button" className="quiet-button justify-self-start" disabled={photo.isPending} onClick={() => fileInput.current?.click()}>
                  <Camera size={17} /> {t("Change channel picture")}
                </button>
                <label className="grid gap-1 text-sm">{t("Channel title")}
                  <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} className="field min-w-0" />
                </label>
                <label className="grid gap-1 text-sm">{t("Description")}
                  <textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} className="field" />
                </label>
              </>
            ) : (
              <>
                <label className="grid gap-1 text-sm">{t("Channel type")}
                  <select value={isPublic ? "public" : "private"} onChange={(event) => setIsPublic(event.target.value === "public")} className="field">
                    <option value="private">{t("Private channel")}</option>
                    <option value="public">{t("Public channel")}</option>
                  </select>
                </label>
                {isPublic ? <label className="grid gap-1 text-sm">{t("Public link")}
                  <input value={handle} placeholder="gram_news" spellCheck={false} autoCapitalize="off" onChange={(event) => setHandle(event.target.value.toLowerCase())} maxLength={32} className="field" />
                  <small className="text-[var(--muted)]">{t("5–32 characters, starting with a Latin letter. Use letters, digits or underscores.")}</small>
                </label> : null}
              </>
            )}
            <button type="submit" className="signal-button" disabled={update.isPending || (page === "edit" ? !title.trim() : isPublic && !channelHandlePattern.test(handle))}>
              {t(update.isPending ? "Saving…" : "Save")}
            </button>
          </form>
        ) : null}

        {page === "subscribers" || page === "admins" ? (
          <ul className="m-0 grid list-none gap-1 p-2">
            {roster.isPending ? <li className="px-2 py-3 text-sm text-[var(--muted)]">{t("Loading…")}</li> : null}
            {roster.isError ? <li role="alert" className="px-2 py-3 text-sm text-[var(--danger)]">{roster.error.message}</li> : null}
            {(page === "admins" ? admins : members).map((member) => (
              <li key={member.user.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-raised)] px-2 py-2">
                <UserAvatar src={member.user.avatar_url} name={member.user.display_name} size={36} />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {member.user.display_name}<span className="block truncate text-xs text-[var(--muted)]">@{member.user.username}</span>
                </span>
                {member.is_owner ? <span className="text-xs text-[var(--muted)]">{t("Owner")}</span> : null}
                {chat.is_owner && !member.is_owner ? (
                  <button type="button" className="quiet-button !min-h-8 !px-2 text-xs" disabled={role.isPending}
                    onClick={() => role.mutate({ user: member.user.username, admin: !member.is_channel_admin })}>
                    {t(member.is_channel_admin ? "Remove admin" : "Make admin")}
                  </button>
                ) : null}
                {chat.is_owner && !member.is_owner && page === "subscribers" ? (
                  <button type="button" className="icon-button !size-8 text-[var(--danger)]" disabled={remove.isPending}
                    aria-label={`${t("Remove subscriber")} @${member.user.username}`} onClick={() => remove.mutate(member.user.username)}>
                    <X size={16} />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {page === "discussion" ? (
          <div className="px-2 py-1">
            <p className="my-2 px-2 text-sm leading-relaxed text-[var(--muted)]">{t("Subscribers can talk in a group linked to the channel.")}</p>
            <ChannelRow icon={MessageSquare} label={t(chat.has_discussion ? "Open discussion group" : "Create discussion group")}
              disabled={discussion.isPending} onClick={() => discussion.mutate()} />
          </div>
        ) : null}
        {error ? <p role="alert" className="px-4 text-sm text-[var(--danger)]">{error.message}</p> : null}
      </div>

      <PeoplePicker open={adding} onClose={() => { if (!add.isPending) setAdding(false); }} title={t("Add subscribers")}
        mode="multi" placeholder={t("Who to add")} actionLabel={t("Add")} excludeIds={members.map((member) => member.user.id)}
        pending={add.isPending} error={add.error?.message} onSubmit={(selected) => add.mutate(selected.map((user) => user.username))} />
      <ConfirmDialog open={confirm !== null} onOpenChange={(open) => { if (!open && !confirmed.isPending) setConfirm(null); }}
        title={t(confirm === "delete" ? "Delete channel" : confirm === "leave" ? "Unsubscribe" : "Reset invitation link")}
        description={t(confirm === "delete" ? "This deletes the channel and its posts for everyone."
          : confirm === "leave" ? "You will lose access to the channel and its discussion." : "The previous link will stop working.")}
        confirmLabel={t(confirm === "delete" ? "Delete" : confirm === "leave" ? "Unsubscribe" : "Reset")}
        cancelLabel={t("Cancel")} tone={confirm === "rotate" ? "primary" : "danger"}
        pending={confirmed.isPending} error={confirmed.error?.message}
        onConfirm={() => { if (confirm) confirmed.mutate(confirm); }} />
    </aside>
  );
}

function ChannelRow({ icon: Icon, label, value, disabled, danger, onClick }: {
  icon: ComponentType<{ size?: number; className?: string }>;
  label: string;
  value?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-white/[0.06] disabled:opacity-50 ${danger ? "text-[var(--danger)]" : ""}`}
      onClick={onClick} disabled={disabled}>
      <Icon size={18} className={danger ? "shrink-0" : "shrink-0 text-[var(--muted)]"} />
      <span className="min-w-0 flex-1">{label}</span>
      {value ? <span className="max-w-[48%] truncate text-xs text-[var(--muted)]" title={value}>{value}</span> : null}
    </button>
  );
}

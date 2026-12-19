"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Link2, Lock, Users } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_URL, api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { relativeTime } from "@/lib/utils";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";
import { MessageFile, MessageMedia } from "./message-attachments";
import { MessageText } from "./message-text";

/**
 * A group's invite link, opened.
 *
 * The link is the whole credential, so the page shows what is behind it before anybody walks in:
 * the group's name, how many people are already there and who owns it. A link that has been
 * rotated or a group that has since been closed says so plainly instead of failing blank.
 */
export function GroupInviteView({ code, byPublicHandle = false }: { code: string; byPublicHandle?: boolean }) {
  const router = useRouter();
  const { t } = useLocale();
  const { notify } = useToast();
  const preview = useQuery({
    queryKey: [byPublicHandle ? "chat-channel-preview" : "group-invite", code],
    queryFn: () => byPublicHandle ? api.chatChannelPreview(code) : api.groupInvite(code),
    retry: false
  });
  const posts = useQuery({
    queryKey: ["chat-channel-posts", code],
    queryFn: () => api.publicChatChannelPosts(code),
    enabled: byPublicHandle && Boolean(preview.data),
    retry: false
  });

  const join = useMutation({
    mutationFn: () => byPublicHandle ? api.subscribeToChatChannel(code) : api.joinGroupByInvite(code),
    onSuccess: (chat) => {
      notify(chat.kind === "channel" ? t("Subscribed") : `You're in the group “${chat.title ?? ""}”`, { variant: "success" });
      router.replace(`/chats?chat=${chat.id}`);
    },
    onError: (error: Error) =>
      notify("Couldn't join", { variant: "error", detail: error.message })
  });

  return (
    <>
      <div className="mobile-topbar">
        <Link href="/chats" className="icon-button" aria-label="To chats">
          <ArrowLeft size={21} />
        </Link>
        <span className="wordmark">{t(byPublicHandle ? "Channel" : "Invitation")}</span>
        <span className="size-11" />
      </div>

      <section className="grid place-items-center px-4 py-10">
        {preview.isLoading ? (
          <div className="skeleton h-40 w-full max-w-[26rem] rounded-[24px]" />
        ) : preview.isError ? (
          <div className="surface w-full max-w-[26rem] p-6 text-center">
            <Lock size={30} className="mx-auto text-[var(--muted)]" />
            <h1 className="mt-4 text-xl font-extrabold">This link doesn&apos;t work</h1>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              {preview.error.message}
            </p>
            <Link href="/chats" className="quiet-button mt-4">
              Back to chats
            </Link>
          </div>
        ) : preview.data ? (
          <div className="surface w-full max-w-[26rem] p-6 text-center">
            <span className="mx-auto block w-fit">
              <UserAvatar
                src={preview.data.avatar_url}
                name={preview.data.title}
                size={84}
                radius="26px"
              />
            </span>
            <h1 className="mt-4 text-2xl font-extrabold leading-tight">{preview.data.title}</h1>
            <p className="mt-1.5 flex items-center justify-center gap-1.5 text-sm text-[var(--muted)]">
              <Users size={15} />
              {preview.data.members_count} {preview.data.is_channel ? t("subscribers") : "members"}
            </p>
            {preview.data.description ? <p className="mt-3 whitespace-pre-wrap break-words text-sm">{preview.data.description}</p> : null}
            {preview.data.owner ? (
              <p className="mt-1 text-[13px] text-[var(--dim)]">
                Owner @{preview.data.owner.username}
              </p>
            ) : null}
            <p className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-[var(--dim)]">
              <Link2 size={13} />
              {preview.data.is_channel ? t(byPublicHandle ? "Public channel" : "Channel invitation") : "Join via link — public group"}
            </p>
            {preview.data.is_member ? (
              <Link
                href={`/chats?chat=${preview.data.chat_id}`}
                className="signal-button mt-5 w-full"
              >
                {preview.data.is_channel ? t("Open channel") : "Open group"}
              </Link>
            ) : (
              <button
                type="button"
                className="signal-button mt-5 w-full"
                disabled={join.isPending}
                onClick={() => join.mutate()}
              >
                {join.isPending ? t("Joining…") : preview.data.is_channel ? t("Subscribe") : "Join"}
              </button>
            )}
          </div>
        ) : null}
      </section>
      {byPublicHandle && preview.data ? (
        <section className="mx-auto grid w-full max-w-[32rem] gap-3 px-4 pb-10">
          <h2 className="m-0 text-lg font-semibold">{t("Latest posts")}</h2>
          {posts.isPending ? <p role="status" className="text-sm text-[var(--muted)]">{t("Loading…")}</p> : null}
          {posts.isError ? <p role="alert" className="text-sm text-[var(--danger)]">{posts.error.message}</p> : null}
          {posts.data?.length === 0 ? <p className="text-sm text-[var(--muted)]">{t("No posts yet")}</p> : null}
          {posts.data?.map((post) => (
            <article key={post.id} className="surface min-w-0 px-4 py-3">
              {post.sender ? (
                <div className="mb-1 truncate text-sm font-semibold text-[var(--primary)]">
                  {post.sender.display_name}
                </div>
              ) : null}
              {post.media_url && (post.media_kind === "image" || post.media_kind === "video" || post.media_kind === "round") ? (
                <MessageMedia url={post.media_url} kind={post.media_kind === "image" ? "image" : "video"} caption={post.content} />
              ) : null}
              {post.media_url && post.media_kind === "voice" ? (
                <audio controls preload="none" className="max-w-full" src={post.media_url.startsWith("http") ? post.media_url : `${API_URL}${post.media_url}`} />
              ) : null}
              {post.file_url ? <MessageFile url={post.file_url} name={post.file_name ?? "File"} size={post.file_size} mine={false} /> : null}
              {post.content ? <div className="break-words"><MessageText text={post.content} mine={false} /></div> : null}
              <time className="mt-2 block text-xs text-[var(--muted)]" dateTime={post.created_at}>{relativeTime(post.created_at)}</time>
            </article>
          ))}
        </section>
      ) : null}
    </>
  );
}

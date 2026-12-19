"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check, X } from "@/components/icons";
import { request } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { BottomSheet } from "../ui/bottom-sheet";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";

type Target = {
  id: string;
  kind: "conversation" | "user" | "channel" | "broadcast";
  title: string;
  username?: string | null;
  avatar_url?: string | null;
  is_self?: boolean;
};
type Targets = { conversations: Target[]; people: Target[]; channels: Target[]; broadcasts?: Target[] };
const keyOf = (target: Target) => `${target.kind}/${target.id}`;

export function PostShare({
  postId,
  onOpenChange
}: {
  postId: string;
  onOpenChange: (open: boolean) => void;
}) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Target[]>([]);
  const [comment, setComment] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const targets = useQuery({
    queryKey: ["post-share-targets", query],
    queryFn: ({ signal }) =>
      request<Targets>(`/api/feed/share-targets?q=${encodeURIComponent(query)}`, { signal }),
    gcTime: 0,
    retry: false
  });
  const share = useMutation({
    mutationFn: () => request<{ sent: number; replayed: boolean }>(`/api/feed/${postId}/share`, {
      method: "POST",
      body: JSON.stringify({
        targets: selected.map(({ kind, id }) => ({ kind, id })),
        comment: comment.trim()
      })
    }),
    onSuccess: (result) => {
      for (const key of ["chats", "messages", "community"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      notify(result.replayed
        ? (ru ? "Ссылка уже отправлена" : "Link already sent")
        : (ru ? "Ссылка отправлена" : "Link sent"), { variant: "success" });
      onOpenChange(false);
    }
  });
  function toggle(target: Target) {
    const id = keyOf(target);
    setSelected((current) => current.some((row) => keyOf(row) === id)
      ? current.filter((row) => keyOf(row) !== id)
      : [...current, target]);
    share.reset();
  }
  const destinations = selected.filter((item) => item.kind === "broadcast" || item.kind === "channel");
  const title = ru ? "Отправить в чат" : "Send to chat";
  const sections = [
    ["conversations", ru ? "Чаты" : "Chats"],
    ["people", ru ? "Люди" : "People"],
    ["broadcasts", ru ? "Каналы" : "Channels"],
    ["channels", ru ? "Сообщества" : "Communities"]
  ] as const;
  const label = (row: Target) =>
    row.is_self ? (ru ? "Избранное" : "Saved messages") : row.title || row.username || "";
  return (
    <BottomSheet
      open
      title={title}
      onOpenChange={(open) => { if (!share.isPending) onOpenChange(open); }}
      footer={
        <div className="grid w-full gap-2">
          <input
            className="field min-h-11 w-full px-3"
            maxLength={1000}
            value={comment}
            disabled={share.isPending}
            onChange={(e) => { setComment(e.target.value); share.reset(); }}
            aria-label={ru ? "Комментарий" : "Comment"}
            placeholder={ru ? "Добавить комментарий" : "Add a comment"}
          />
          {share.isError && (
            <p role="alert" className="text-sm text-[var(--danger)]">{share.error.message}</p>
          )}
          <button
            type="button"
            className="profile-primary-action w-full"
            disabled={!selected.length || share.isPending}
            onClick={() => {
              if (destinations.length) {
                const names = destinations.map((item) =>
                  (item.kind === "broadcast" ? (ru ? "Канал" : "Channel") : (ru ? "Сообщество" : "Community")) +
                  " · " + item.title
                );
                if (!window.confirm([ru ? "Опубликовать ссылку?" : "Publish this link?", ...names].join("\n"))) return;
              }
              share.mutate();
            }}
          >
            {share.isPending ? (ru ? "Отправляем…" : "Sending…") : (ru ? "Отправить" : "Send")}
            {selected.length > 0 ? ` (${selected.length})` : ""}
          </button>
        </div>
      }
    >
      <h2 className="text-[19px] font-bold">{title}</h2>
      <p className="mb-3 mt-1 text-sm text-[var(--muted)]">
        {ru ? "Ссылку смогут открыть только те, кому доступен пост." : "Only people with access to the post can open the link."}
      </p>
      <input
        type="search"
        maxLength={100}
        className="field mb-2 min-h-11 w-full px-3"
        aria-label={ru ? "Поиск получателей" : "Search recipients"}
        placeholder={ru ? "Чаты, люди, каналы, сообщества" : "Chats, people, channels, communities"}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {selected.length > 0 && (
        <div className="mb-2 flex gap-2 overflow-x-auto py-1">
          {selected.map((row) => (
            <button
              key={keyOf(row)}
              type="button"
              className="quiet-button shrink-0 gap-1 px-3"
              aria-label={`${ru ? "Убрать" : "Remove"} ${label(row)}`}
              onClick={() => toggle(row)}
              disabled={share.isPending}
            >
              <span className="max-w-36 truncate">{label(row)}</span><X size={14} />
            </button>
          ))}
        </div>
      )}
      {targets.isPending || query !== search.trim() ? (
        <p role="status">{ru ? "Поиск…" : "Searching…"}</p>
      ) : targets.isError ? (
        <button type="button" className="quiet-button" onClick={() => void targets.refetch()}>
          {ru ? "Не удалось загрузить. Повторить" : "Couldn’t load recipients. Try again"}
        </button>
      ) : sections.every(([group]) => !targets.data[group]?.length) ? (
        <p>{ru ? "Никого не нашли. Попробуйте другой запрос." : "No results. Try a different search."}</p>
      ) : sections.map(([group, heading]) => Boolean(targets.data[group]?.length) && (
        <section key={group}>
          <h3 className="mb-1 mt-4 text-sm font-semibold text-[var(--muted)]">{heading}</h3>
          {targets.data[group]?.map((row) => {
            const checked = selected.some((item) => keyOf(item) === keyOf(row));
            return (
              <button
                type="button"
                key={keyOf(row)}
                aria-pressed={checked}
                onClick={() => toggle(row)}
                disabled={share.isPending || (!checked && selected.length >= 30)}
                className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-[var(--surface-raised)] disabled:opacity-50"
              >
                <UserAvatar src={row.avatar_url ?? null} name={label(row)} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{label(row)}</span>
                  {row.username && <span className="block truncate text-sm text-[var(--muted)]">@{row.username}</span>}
                </span>
                {checked && <Check size={20} className="text-[var(--link)]" />}
              </button>
            );
          })}
        </section>
      ))}
    </BottomSheet>
  );
}

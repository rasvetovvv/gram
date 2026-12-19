"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { relativeTime } from "@/lib/utils";
import { BottomSheet } from "../ui/bottom-sheet";
import { UserAvatar } from "../user-avatar";

export function PostViewers({
  postId,
  title,
  onOpenChange
}: {
  postId: string;
  title: string;
  onOpenChange: (open: boolean) => void;
}) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const viewers = useQuery({
    queryKey: ["post-viewers", postId],
    queryFn: () => api.postViewers(postId),
    gcTime: 0,
    retry: false
  });
  return (
    <BottomSheet open onOpenChange={onOpenChange} title={title}>
      <h2 className="text-[19px] font-bold">{title}</h2>
      <p className="mb-3 mt-1 text-sm text-[var(--muted)]">
        {ru
          ? "До 100 читателей по времени первого просмотра. Ваши и повторные просмотры учитываются только в счётчике."
          : "Up to 100 readers by first view. Your own views and repeat views only appear in the counter."}
      </p>
      {viewers.isPending ? (
        <p role="status">{ru ? "Загрузка…" : "Loading…"}</p>
      ) : viewers.isError ? (
        <div role="alert">
          <p>{ru ? "Не удалось загрузить список читателей." : "Couldn’t load readers."}</p>
          <button type="button" className="quiet-button mt-3" onClick={() => void viewers.refetch()}>
            {ru ? "Повторить" : "Try again"}
          </button>
        </div>
      ) : viewers.data.length === 0 ? (
        <p>{ru ? "Пока нет читателей для показа." : "No readers to show yet."}</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {viewers.data.map((user) => (
            <li key={user.id}>
              <Link
                className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-[var(--surface-raised)]"
                href={`/u/${user.username}`}
                onClick={() => onOpenChange(false)}
              >
                <UserAvatar src={user.avatar_url} name={user.display_name} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{user.display_name}</span>
                  <span className="block truncate text-sm text-[var(--muted)]">@{user.username}</span>
                </span>
                <time className="text-sm text-[var(--muted)]" dateTime={user.viewed_at}>
                  {relativeTime(user.viewed_at)}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}

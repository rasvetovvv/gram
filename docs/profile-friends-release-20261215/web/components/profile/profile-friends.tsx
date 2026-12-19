"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Star, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";

/**
 * «Друзья», as the reference shows it under a profile: people who follow each other with this
 * account, six faces and «Все ›», then «Онлайн N» with the first few who are here now.
 */
export function ProfileFriends({ username, isOwner = false }: { username: string; isOwner?: boolean }) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const friends = useQuery({ queryKey: ["friends", username], queryFn: () => api.userFriends(username) });
  const data = friends.data;
  if (!data || data.total === 0) return null;
  const fmt = (value: number) => value.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");
  return (
    <section className="profile-friends mx-4 mb-3">
      <div className="profile-friends-head">
        <span className="profile-section-label !mb-0">
          {t("Friends")} <b>{fmt(data.total)}</b>
        </span>
        <button type="button" className="profile-friends-all" onClick={() => setOpen(true)}>
          {t("All")} <ChevronRight size={15} />
        </button>
      </div>
      <div className="profile-friends-row">
        {data.items.slice(0, 6).map((friend) => (
          <Link key={friend.id} href={`/u/${friend.username}`} className="profile-friend">
            <UserAvatar src={friend.avatar_url} name={friend.display_name} size={64} ringColor="transparent" />
            <span>{friend.display_name}</span>
          </Link>
        ))}
      </div>
      {data.online ? (
        <div className="profile-friends-online">
          <span className="profile-friends-stack" aria-hidden>
            {data.online_preview.map((friend) => (
              <UserAvatar key={friend.id} src={friend.avatar_url} name={friend.display_name} size={28} ringColor="var(--canvas)" />
            ))}
          </span>
          {t("Online")} <b>{fmt(data.online)}</b>
        </div>
      ) : null}
      <FriendsSheet username={username} isOwner={isOwner} open={open} onOpenChange={setOpen} />
    </section>
  );
}

function FriendsSheet({
  username,
  isOwner,
  open,
  onOpenChange
}: {
  username: string;
  isOwner: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale } = useLocale();
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);
  const queryClient = useQueryClient();
  const { notify } = useToast();
  // «Лучшие друзья» are private: only the owner of the list sees and edits the stars.
  const best = useQuery({ queryKey: ["best-friends", username], queryFn: api.bestFriends, enabled: open && isOwner });
  const chosen = new Set(best.data?.usernames ?? []);
  const toggleBest = useMutation({
    mutationFn: ({ name, on }: { name: string; on: boolean }) => api.setBestFriend(name, on),
    onSuccess: (result) => queryClient.setQueryData(["best-friends", username], result),
    onError: (error: Error) => notify(t("Something went wrong"), { variant: "error", detail: error.message })
  });
  const all = useInfiniteQuery({
    queryKey: ["friends", username, "pages", term],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.userFriends(username, 40, pageParam, term),
    enabled: open,
    getNextPageParam: (last, _pages, offset) => {
      const next = offset + last.items.length;
      return last.items.length && next < last.total ? next : undefined;
    }
  });
  const rows = all.data?.pages.flatMap((page) => page.items) ?? [];
  const visible = [...new Map(rows.map((item) => [item.id, item])).values()];
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="nc-overlay" />
        <Dialog.Content className="cm-sheet" aria-describedby={undefined}>
          <span className="cm-grip" aria-hidden />
          <div className="cm-head">
            <Dialog.Title className="cm-title">{t("Friends")}</Dialog.Title>
            <Dialog.Close className="nc-close cm-close" aria-label={t("Close")}>
              <X size={18} />
            </Dialog.Close>
          </div>
          <div className="flex items-center gap-3 px-4 pb-3">
            <input
              type="search"
              placeholder={locale === "ru" ? "Имя или @ник" : "Name or @username"}
              aria-label={t("Search")}
              value={input}
              maxLength={100}
              autoComplete="off"
              onChange={(event) => setInput(event.target.value)}
              className="min-w-0 flex-1 rounded-xl bg-[var(--surface)] px-3 py-2.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            />
            {isOwner && best.data ? (
              <span className="flex items-center gap-1 text-sm font-semibold" aria-label={t("Best friends")}>
                <Star size={16} weight="fill" style={{ color: "var(--stars)" }} />
                {chosen.size}/{best.data.max}
              </span>
            ) : null}
          </div>
          <div className="cm-list" key={term} aria-busy={all.isFetching}>
            {all.isLoading
              ? [0, 1, 2].map((index) => <span key={index} className="cm-skeleton" />)
              : visible.map((friend) => {
                  const isBest = chosen.has(friend.username);
                  return (
                    <div key={friend.id} className="cm-row">
                      <Link href={`/u/${friend.username}`} className="flex min-w-0 flex-1 items-center gap-[14px]" onClick={() => onOpenChange(false)}>
                        <UserAvatar src={friend.avatar_url} name={friend.display_name} size={54} online={friend.is_online} />
                        <span className="min-w-0 flex-1">
                          <span className="cm-name">{friend.display_name}</span>
                          <span className="cm-handle">
                            @{friend.username}
                            {isOwner && isBest ? ` · ${t("Best friend")}` : ""}
                          </span>
                        </span>
                      </Link>
                      {isOwner ? (
                        <button
                          type="button"
                          aria-pressed={isBest}
                          aria-label={`${isBest ? t("Remove from best friends") : t("Add to best friends")}: ${friend.display_name}`}
                          title={isBest ? t("Remove from best friends") : t("Add to best friends")}
                          disabled={!best.data || toggleBest.isPending || (!isBest && chosen.size >= best.data.max)}
                          onClick={() => toggleBest.mutate({ name: friend.username, on: !isBest })}
                          className="grid size-11 flex-none place-items-center rounded-full text-[#8a8a8a] transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)] disabled:opacity-50"
                          style={isBest ? { color: "var(--stars)" } : undefined}
                        >
                          <Star size={20} weight={isBest ? "fill" : "regular"} aria-hidden />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
            {!all.isLoading && !all.isError && !visible.length ? (
              <p className="p-5 text-center text-sm text-[var(--muted)]">{t("Nothing found")}</p>
            ) : null}
            {all.isError || (isOwner && best.isError) ? (
              <button
                type="button"
                className="w-full p-3 font-semibold text-[var(--primary)]"
                onClick={() => {
                  if (all.isFetchNextPageError) void all.fetchNextPage();
                  else if (all.isError) void all.refetch();
                  if (isOwner && best.isError) void best.refetch();
                }}
              >
                {t("Try again")}
              </button>
            ) : all.hasNextPage ? (
              <button
                type="button"
                className="w-full p-3 font-semibold text-[var(--primary)] disabled:opacity-50"
                onClick={() => void all.fetchNextPage()}
                disabled={all.isFetching}
              >
                {t("Show more")}
              </button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

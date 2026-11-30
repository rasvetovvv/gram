"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { UserAvatar } from "../user-avatar";

/**
 * «Друзья», as the reference shows it under a profile: people who follow each other with this
 * account, six faces and «Все ›», then «Онлайн N» with the first few who are here now.
 */
export function ProfileFriends({ username }: { username: string }) {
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
      <FriendsSheet username={username} open={open} onOpenChange={setOpen} />
    </section>
  );
}

function FriendsSheet({
  username,
  open,
  onOpenChange
}: {
  username: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const all = useQuery({
    queryKey: ["friends", username, "all"],
    queryFn: () => api.userFriends(username, 200),
    enabled: open
  });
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
          <div className="cm-list">
            {all.isLoading
              ? [0, 1, 2].map((index) => <span key={index} className="cm-skeleton" />)
              : (all.data?.items ?? []).map((friend) => (
                  <Link key={friend.id} href={`/u/${friend.username}`} className="cm-row" onClick={() => onOpenChange(false)}>
                    <UserAvatar src={friend.avatar_url} name={friend.display_name} size={54} online={friend.is_online} />
                    <span className="min-w-0 flex-1">
                      <span className="cm-name">{friend.display_name}</span>
                      <span className="cm-handle">@{friend.username}</span>
                    </span>
                  </Link>
                ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

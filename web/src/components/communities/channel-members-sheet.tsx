"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Users, X } from "@/components/icons";
import { useLocale } from "@/lib/i18n";
import { socialApi } from "@/lib/social-api";
import { UserAvatar } from "../user-avatar";

/** «Подписчики»: everyone in the channel, the owner and administrators first, with their badge. */
export function ChannelMembersSheet({
  slug,
  open,
  onOpenChange
}: {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const members = useQuery({
    queryKey: ["community-members", slug],
    queryFn: () => socialApi.communityMembers(slug),
    enabled: open
  });
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="nc-overlay" />
        <Dialog.Content className="cm-sheet" aria-describedby={undefined}>
          <span className="cm-grip" aria-hidden />
          <div className="cm-head">
            <Dialog.Title className="cm-title">{t("Subscribers")}</Dialog.Title>
            <Dialog.Close className="nc-close cm-close" aria-label={t("Close")}>
              <X size={18} />
            </Dialog.Close>
          </div>
          <div className="cm-list">
            {members.isLoading ? (
              [0, 1, 2].map((index) => <span key={index} className="cm-skeleton" />)
            ) : members.isError ? (
              <p className="cm-empty">{members.error instanceof Error ? members.error.message : t("Couldn't load the list.")}</p>
            ) : members.data?.length ? (
              members.data.map((item) => (
                <Link
                  key={item.user.id}
                  href={`/u/${item.user.username}`}
                  className="cm-row"
                  onClick={() => onOpenChange(false)}
                >
                  <UserAvatar src={item.user.avatar_url} name={item.user.display_name} size={54} />
                  <span className="min-w-0 flex-1">
                    <span className="cm-name">{item.user.display_name}</span>
                    <span className="cm-handle">@{item.user.username}</span>
                  </span>
                  {item.role === "member" ? null : (
                    <span className={`cs-badge ${item.role === "owner" ? "cs-badge--owner" : ""}`}>
                      {item.role === "owner" ? t("Owner") : t("Admin")}
                    </span>
                  )}
                </Link>
              ))
            ) : (
              <p className="cm-empty">
                <Users size={22} />
                {t("No subscribers yet.")}
              </p>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

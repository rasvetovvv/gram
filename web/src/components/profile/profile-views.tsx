"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { nickStyle } from "@/lib/profile-color";
import { BottomSheet } from "../ui/bottom-sheet";
import { UserAvatar } from "../user-avatar";

function ago(iso: string, locale: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  const format = new Intl.RelativeTimeFormat(locale === "ru" ? "ru" : "en", { numeric: "auto" });
  if (minutes < 60) return format.format(-Math.max(1, minutes), "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return format.format(-hours, "hour");
  return format.format(-Math.round(hours / 24), "day");
}

/**
 * The owner's "who viewed my profile": an eye and a number on their own page, opening the list
 * of the last 30 days. Visitors who hide their presence are counted but not named.
 */
export function ProfileViewsButton({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const { t, locale } = useLocale();
  const viewers = useQuery({ queryKey: ["profile-views"], queryFn: api.profileViews, enabled: open });
  return (
    <>
      <button type="button" className="views-pill" onClick={() => setOpen(true)} aria-label={t("Who viewed my profile")} title={t("Who viewed my profile")}>
        <Eye size={16} />
        <span className="tabular">{count.toLocaleString()}</span>
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title={t("Who viewed my profile")}>
        <p className="m-0 mb-3 text-[13.5px] text-[var(--muted)]">{t("People who opened your profile in the last 30 days.")}</p>
        {viewers.isLoading ? (
          <p className="py-8 text-center text-[var(--muted)]">{t("Loading…")}</p>
        ) : !viewers.data?.length ? (
          <p className="py-8 text-center text-[var(--muted)]">{t("Nobody yet — share your profile.")}</p>
        ) : (
          <ul className="m-0 grid list-none gap-1 p-0">
            {viewers.data.map((row, index) =>
              row.user ? (
                <li key={row.user.id}>
                  <Link href={`/u/${row.user.username}`} onClick={() => setOpen(false)} className="views-row">
                    <UserAvatar src={row.user.avatar_url} name={row.user.display_name} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold" style={nickStyle(row.user)}>{row.user.display_name}</span>
                      <span className="block truncate text-[13px] text-[var(--muted)]">@{row.user.username}</span>
                    </span>
                    <span className="flex-none text-right text-[12.5px] text-[var(--muted)]">
                      {ago(row.viewed_at, locale)}
                      {row.visits > 1 ? <span className="block text-[11.5px] text-[var(--faint)]">×{row.visits}</span> : null}
                    </span>
                  </Link>
                </li>
              ) : (
                <li key={`hidden-${index}`} className="views-row">
                  <span className="grid size-11 flex-none place-items-center rounded-full bg-[var(--surface-raised)] text-[var(--muted)]">
                    <EyeOff size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold text-[var(--muted)]">{t("Hidden visitor")}</span>
                    <span className="block text-[13px] text-[var(--faint)]">{t("Keeps their presence private")}</span>
                  </span>
                  <span className="flex-none text-[12.5px] text-[var(--muted)]">{ago(row.viewed_at, locale)}</span>
                </li>
              )
            )}
          </ul>
        )}
      </BottomSheet>
    </>
  );
}

"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { UserPlus, X } from "@/components/icons";
import { useLocale } from "@/lib/i18n";

const KEY = "gram.invite-banner-hidden";
const listeners = new Set<() => void>();

function hidden() {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The reference's banner over the feed: «Позови друга — вам обоим по 3 дня Premium», closable. */
export function InviteBanner() {
  const { t } = useLocale();
  const isHidden = useSyncExternalStore(subscribe, hidden, () => true);
  if (isHidden) return null;
  return (
    <div className="invite-banner">
      <span className="invite-banner-icon" aria-hidden>
        <UserPlus size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <b>{t("Invite a friend")}</b>
        <span>{t("you both get 3 days of Premium")}</span>
      </span>
      <Link href="/invite" className="invite-banner-go">{t("Invite")}</Link>
      <button
        type="button"
        className="invite-banner-close"
        aria-label={t("Close")}
        onClick={() => {
          try {
            window.localStorage.setItem(KEY, "1");
          } catch {
            // Without storage it simply comes back next time.
          }
          listeners.forEach((listener) => listener());
        }}
      >
        <X size={16} />
      </button>
    </div>
  );
}

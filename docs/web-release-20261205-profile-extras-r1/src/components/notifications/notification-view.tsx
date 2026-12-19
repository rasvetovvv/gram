"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AtSign,
  Bell,
  BellDot,
  BrushCleaning,
  CheckCheck,
  Gift,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Settings,
  Star,
  Trash2,
  UserPlus,
  WalletCards,
  X
} from "@/components/icons";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { Chat, Notification } from "@/lib/types";
import { nickStyle } from "@/lib/profile-color";
import { translate, useLocale } from "@/lib/i18n";
import { isRussianUi } from "@/lib/utils";
import { NotificationSettings } from "../profile/settings-switches";
import { FollowRequests } from "./follow-requests";
import { BottomSheet } from "../ui/bottom-sheet";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";

/**
 * The badge that sits on the actor's avatar, following the reference: a 20px circle in the
 * event's own colour, ringed to lift it off the photo.
 */
const KIND: Record<
  string,
  { icon: typeof Bell; background: string; verb: string }
> = {
  message: { icon: MessageCircle, background: "var(--primary)", verb: "messaged you" },
  follow: { icon: UserPlus, background: "var(--link)", verb: "followed you" },
  follow_request: {
    icon: UserPlus,
    background: "var(--link)",
    verb: "wants to follow you"
  },
  like: { icon: Heart, background: "#ec4899", verb: "liked your post" },
  comment: {
    icon: MessageCircle,
    background: "var(--primary)",
    verb: "commented on your post"
  },
  gift: { icon: Gift, background: "#f59e0b", verb: "sent a gift" },
  stars: { icon: Star, background: "var(--stars)", verb: "sent stars" },
  subscription: { icon: WalletCards, background: "#10b981", verb: "subscribed" },
  username: { icon: AtSign, background: "var(--identity)", verb: "username" },
  community: { icon: Bell, background: "var(--primary)", verb: "community activity" },
  system: { icon: Bell, background: "var(--primary)", verb: "" }
};

/** One row shape for the list's own menu; 44px tall so a thumb can hit it. */
const MENU_ITEM =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] px-3 text-[15px] outline-none transition-colors focus:bg-[#27272a] data-[disabled]:pointer-events-none data-[disabled]:opacity-40";

/** The reference writes «1д», «3ч», «5м» — the column is narrow. */
function compactTime(iso: string) {
  const ru = isRussianUi();
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(1, Math.floor(diff / 60_000));
  if (minutes < 60) return `${minutes}${ru ? "м" : "m"}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}${ru ? "ч" : "h"}`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}${ru ? "д" : "d"}`;
  return new Intl.DateTimeFormat(ru ? "ru-RU" : "en-US", { day: "numeric", month: "short" }).format(new Date(iso));
}

function dayLabel(iso: string) {
  const ru = isRussianUi();
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return ru ? "Сегодня" : "Today";
  if (date.toDateString() === yesterday.toDateString()) return ru ? "Вчера" : "Yesterday";
  return new Intl.DateTimeFormat(ru ? "ru-RU" : "en-US", {
    day: "numeric",
    month: "long",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" })
  }).format(date);
}

/**
 * What happened, split into a sentence and a quote.
 *
 * The server stores a message notice as "Name: text". Printing that whole string next to the
 * author's avatar said the name twice and buried the message; the name is the row's subject,
 * so the text becomes a quote beneath it.
 */
function describe(item: Notification, chats: Chat[]) {
  if (item.kind === "message") {
    const chat = chats.find((entry) => entry.id === item.entity_id);
    // "Name: text" is how the notice is stored, so the name can be recovered even when the
    // account behind it is gone — reporting a deleted author as "GRAM" would be a lie.
    const split = item.text.indexOf(": ");
    const named = split > 0 && split < 60;
    return {
      name: item.actor?.display_name ?? (named ? item.text.slice(0, split) : isRussianUi() ? "Кто-то" : "Someone"),
      action: chat?.is_group
        ? isRussianUi()
          ? `написал(а) в «${chat.title ?? "группе"}»`
          : `wrote in "${chat.title ?? "the group"}"`
        : translate(isRussianUi() ? "ru" : "en", "messaged you"),
      quote: named ? item.text.slice(split + 2) : item.text
    };
  }
  const name = item.actor?.display_name ?? "GRAM";
  const known = KIND[item.kind];
  if (known?.verb) return { name, action: translate(isRussianUi() ? "ru" : "en", known.verb), quote: undefined };
  const trimmed =
    item.actor && item.text.startsWith(item.actor.display_name)
      ? item.text.slice(item.actor.display_name.length).replace(/^[\s,–—-]+/, "")
      : item.text;
  return { name, action: trimmed, quote: undefined };
}

export function NotificationView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const { notify } = useToast();
  const { t } = useLocale();
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Which clear-the-list confirmation is open, if any. */
  const [confirmClear, setConfirmClear] = useState<"all" | "read" | null>(null);
  const { data: firstPage = [], isLoading, refetch } = useQuery({
    queryKey: ["notifications"],
    queryFn: api.notifications
  });
  const { data: unreadData } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: api.unreadNotifications
  });
  /**
   * Older notices beyond the first page. The first page stays the live, polled query; pages
   * fetched with «Show earlier» are appended after it. Reading or deleting updates them in
   * place, and «Read all» / clearing drops them, so no stale copy lingers.
   */
  const [older, setOlder] = useState<{ items: Notification[]; cursor: string | null; done: boolean }>({
    items: [],
    cursor: null,
    done: false
  });
  const loadOlder = useMutation({
    mutationFn: (cursor: string) => api.notificationsPage(cursor),
    onSuccess: (page) =>
      setOlder((current) => ({
        items: [...current.items, ...page.items.filter((item) => !current.items.some((known) => known.id === item.id))],
        cursor: page.next_cursor,
        done: !page.next_cursor
      })),
    onError: (error: Error) => notify("Could not load earlier notifications", { variant: "error", detail: error.message })
  });
  const items = useMemo(
    () => [...firstPage, ...older.items.filter((item) => !firstPage.some((known) => known.id === item.id))],
    [firstPage, older.items]
  );
  const lastLoaded = items[items.length - 1];
  // The first page holds 50; fewer means there is nothing older to fetch.
  const canLoadOlder = !older.done && firstPage.length >= 50 && Boolean(lastLoaded);
  const { data: chats = [] } = useQuery({ queryKey: ["chats"], queryFn: api.chats });

  const markOne = useMutation({
    mutationFn: (id: string) => api.readNotification(id),
    onSuccess: (_result, id) => {
      setOlder((current) => ({
        ...current,
        items: current.items.map((item) => (item.id === id ? { ...item, read: true, is_read: true } : item))
      }));
      return queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });
  const markAll = useMutation({
    mutationFn: api.readAllNotifications,
    onSuccess: () => {
      setOlder({ items: [], cursor: null, done: false });
      return queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  /**
   * Removing a notice, which the list could not do at all before.
   *
   * Optimistic, because a row you asked to delete must not sit there while a request travels —
   * that is what makes people press it again. `onError` puts the list back and says so.
   */
  const removeOne = useMutation({
    mutationFn: (id: string) => api.deleteNotification(id),
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: ["notifications"] });
      const previous = queryClient.getQueryData<Notification[]>(["notifications"]);
      queryClient.setQueryData<Notification[]>(["notifications"], (current) =>
        current?.filter((item) => item.id !== id)
      );
      setOlder((current) => ({ ...current, items: current.items.filter((item) => item.id !== id) }));
      return { previous };
    },
    onError: (error: Error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(["notifications"], context.previous);
      notify("Could not delete", { variant: "error", detail: error.message });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["notifications"] })
  });

  /** Empty the list: everything, or only what has already been read. */
  const clear = useMutation({
    mutationFn: (scope: "all" | "read") => api.clearNotifications(scope),
    onSuccess: async (_result, scope) => {
      setConfirmClear(null);
      setOlder({ items: [], cursor: null, done: false });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      notify(scope === "all" ? "Notifications deleted" : "Read notifications deleted", {
        variant: "success"
      });
    },
    onError: (error: Error) =>
      notify("Could not clear", { variant: "error", detail: error.message })
  });

  const unread = unreadData?.unread_count ?? items.filter((item) => !item.read).length;
  // Grouped by day, in the order the API already returns (newest first).
  const days = useMemo(() => {
    const buckets = new Map<string, Notification[]>();
    for (const item of items) {
      const key = dayLabel(item.created_at);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(item);
      else buckets.set(key, [item]);
    }
    return [...buckets.entries()];
  }, [items]);

  function open(item: Notification) {
    if (!item.read) markOne.mutate(item.id);
    // A notice is a pointer to something: a message leads to its chat, a like or a comment to
    // the post it happened on, a person to their page.
    if (item.kind === "follow_request") return;
    if (item.kind === "message" && item.entity_id) router.push(`/chats?chat=${item.entity_id}`);
    else if ((item.kind === "like" || item.kind === "comment") && item.entity_id)
      router.push(`/post/${item.entity_id}`);
    else if (item.actor) router.push(`/u/${item.actor.username}`);
  }

  return (
    <>
      {/* The reference's head: «Уведомления» at 28px with the settings gear, then a chip that
          counts what is unread and an outlined «Прочитать всё». Deleting and clearing — which
          the reference has no answer to — stay in the ⋯ menu beside the gear. */}
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
        <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.01em] text-[#f7f7f7]">{t("Notifications")}</h1>
        <span className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label={t("Notification settings")}
            title={t("Notification settings")}
            onClick={() => setSettingsOpen(true)}
            className="notif-icon-button"
          >
            <Settings size={20} />
          </button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button type="button" aria-label={t("List actions")} className="notif-icon-button">
                <MoreHorizontal size={20} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-[110] min-w-[232px] rounded-[16px] bg-[#17171d] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,.55)]"
              >
                <DropdownMenu.Item disabled={!unread} onSelect={() => markAll.mutate()} className={MENU_ITEM}>
                  <CheckCheck size={17} />
                  {t("Read all")}
                </DropdownMenu.Item>
                <DropdownMenu.Item disabled={!items.length} onSelect={() => setConfirmClear("read")} className={MENU_ITEM}>
                  <BrushCleaning size={17} />
                  {t("Delete read")}
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  disabled={!items.length}
                  onSelect={() => setConfirmClear("all")}
                  className={`${MENU_ITEM} text-[var(--danger)]`}
                >
                  <Trash2 size={17} />
                  {t("Clear all")}
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="my-1 h-px bg-[var(--line)]" />
                <DropdownMenu.Item onSelect={() => setSettingsOpen(true)} className={MENU_ITEM}>
                  <BellDot size={17} />
                  {t("Notification settings")}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </span>
      </div>
      <BottomSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title={t("Notifications")}
        description={t("What to show in the list and in pop-up hints")}
      >
        <h2 className="m-0 text-[19px] font-bold">{t("Notifications")}</h2>
        <NotificationSettings />
      </BottomSheet>

      <div className="flex items-center justify-between gap-3 px-4 pb-3">
        <span className="notif-unread-chip">
          {t("Unread")}
          <strong>{unread}</strong>
        </span>
        <button
          type="button"
          onClick={() => markAll.mutate()}
          disabled={!unread || markAll.isPending}
          className="notif-read-all"
        >
          {t("Read all")}
        </button>
      </div>

      <FollowRequests />

      <div className="pb-6">
        {isLoading
          ? [0, 1, 2, 3].map((index) => (
              <div key={index} className="notif-row">
                <div className="skeleton size-11 rounded-full" />
                <div className="min-w-0 flex-1">
                  <div className="skeleton h-4 w-2/3 rounded" />
                  <div className="skeleton mt-2 h-3 w-16 rounded" />
                </div>
              </div>
            ))
          : null}

        {days.map(([label, group]) => (
          <section key={label}>
            <div className="notif-day">{label}</div>
            <AnimatePresence initial={false} mode="popLayout">
              {group.map((item) => {
                const kind = KIND[item.kind] ?? KIND.system;
                const BadgeIcon = kind.icon;
                const { name, action, quote } = describe(item, chats);
                return (
                  /* A row is a container, not a button: a delete control cannot be nested inside
                     one, which is why removing a notice had nowhere to live before. */
                  <motion.div
                    key={item.id}
                    layout={reduceMotion ? false : "position"}
                    initial={reduceMotion ? undefined : { opacity: 0, y: 6 }}
                    animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, x: -12, transition: { duration: 0.16 } }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="notif-row group"
                    data-unread={item.read ? "false" : "true"}
                  >
                    {/* Unread: a faint blue wash and a 6px dot at the left edge, as the reference. */}
                    {!item.read ? <span className="notif-dot" aria-label={t("New")} /> : null}
                    <button type="button" onClick={() => open(item)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="relative shrink-0">
                        {item.actor ? (
                          <UserAvatar src={item.actor.avatar_url} name={item.actor.display_name} size={44} ringColor="transparent" />
                        ) : (
                          <span className="grid size-11 place-items-center rounded-full bg-[#1c1c1f] text-[#949494]">
                            <BadgeIcon size={20} />
                          </span>
                        )}
                        <span
                          aria-hidden
                          className="absolute -bottom-0.5 -right-0.5 grid size-[19px] place-items-center rounded-full border-2 border-[var(--canvas)] text-white"
                          style={{ background: kind.background }}
                        >
                          <BadgeIcon size={10} />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold leading-5 text-[#f7f7f7]">
                          {item.actor || item.kind === "message" ? (
                            <>
                              <span style={nickStyle(item.actor)}>{name}</span> {action}
                            </>
                          ) : (
                            action || name
                          )}
                        </span>
                        {quote ? <span className="mt-0.5 block truncate text-[14px] leading-[18px] text-[#949494]">{quote}</span> : null}
                        <span className="mt-0.5 block text-[12.5px] text-[#6d6d6d]">{compactTime(item.created_at)}</span>
                      </span>
                    </button>
                    {/* Always present on touch, revealed on hover with a pointer. */}
                    <button
                      type="button"
                      onClick={() => removeOne.mutate(item.id)}
                      aria-label={t("Delete notification")}
                      title={t("Delete notification")}
                      className="grid size-9 flex-none place-items-center rounded-full text-[#6d6d6d] transition hover:bg-white/10 hover:text-[var(--danger)] focus-visible:opacity-100 active:scale-90 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                    >
                      <X size={16} />
                    </button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </section>
        ))}

        {canLoadOlder ? (
          <div className="flex justify-center px-4 pt-3" aria-live="polite">
            <button
              type="button"
              className="quiet-button"
              disabled={loadOlder.isPending}
              aria-busy={loadOlder.isPending}
              onClick={() => lastLoaded && loadOlder.mutate(older.cursor ?? `${lastLoaded.created_at}|${lastLoaded.id}`)}
            >
              {loadOlder.isPending ? t("Loading…") : t("Show earlier")}
            </button>
          </div>
        ) : null}

        {!isLoading && !items.length ? (
          <div className="empty-state">
            <Bell className="mx-auto mb-3" />
            <p>{t("No new notifications")}</p>
            <button className="quiet-button mt-3" onClick={() => refetch()}>
              {t("Refresh")}
            </button>
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmClear !== null}
        onOpenChange={(next) => (next ? undefined : setConfirmClear(null))}
        title={confirmClear === "all" ? t("Clear all notifications?") : t("Delete read notifications?")}
        description={
          confirmClear === "all"
            ? t("The list will empty completely, including unread ones. Deleted notifications cannot be recovered.")
            : t("Unread ones stay in place — only the notifications you have already opened will be deleted.")
        }
        confirmLabel={clear.isPending ? t("Deleting…") : confirmClear === "all" ? t("Clear") : t("Delete")}
        tone="danger"
        error={clear.error?.message}
        pending={clear.isPending}
        onConfirm={() => {
          if (confirmClear) clear.mutate(confirmClear);
        }}
      />
    </>
  );
}

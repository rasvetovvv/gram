"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  Bell,
  Bookmark,
  ChevronRight,
  CircleHelp,
  Compass,
  Crown,
  Gavel,
  Gift,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Palette,
  Plus,
  Settings,
  Sparkles,
  Star,
  Store,
  UsersRound,
  WandSparkles,
  X
} from "@/components/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { nickStyle } from "@/lib/profile-color";
import { useUiStore } from "@/store/ui";
import { AccountSwitcher } from "./auth/account-switcher";
import { useLogout } from "./auth/use-logout";
import { UserAvatar } from "./user-avatar";

/**
 * Navigation, on the reference's frame.
 *
 * Wide screens get a 72px rail pinned to the left edge: the logo, the everyday destinations as
 * bare icons — grey at rest, white and filled when current — Premium in gold, the reader's own
 * avatar, and a menu button at the bottom. Everything visited less often (the market, gifts, the
 * studio, Forbes, settings, help, signing out, other accounts) lives in the drawer that button
 * opens, so the rail stays short enough to read at a glance.
 *
 * Phones get a floating glass dock with a white disc that springs to whichever tab is current,
 * and Premium as a gold button in the middle.
 */

const RAIL = [
  { href: "/", label: "Feed", icon: Home },
  { href: "/discover", label: "Search", icon: Compass },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/chats", label: "Messages", icon: MessageCircle },
  { href: "/communities", label: "Communities", icon: UsersRound },
  { href: "/stars", label: "Stars", icon: Star }
] as const;

function active(pathname: string, href: string) {
  if (href === "/profile") return pathname.startsWith("/profile/") || pathname.startsWith("/u/");
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function useNavigationData() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  // Badges track unread the way the reference does: a poll rather than a page reload. The
  // interval matches LiveNotifications; TanStack shares the single cached query.
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: api.notifications,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false
  });
  const chats = useQuery({
    queryKey: ["chats"],
    queryFn: api.chats,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false
  });
  return {
    me: me.data,
    unread: (notifications.data ?? []).filter((item) => !item.read).length,
    unreadChats: (chats.data ?? []).reduce((total, chat) => total + (chat.unread_count ?? 0), 0)
  };
}

function Badge({ count, className }: { count: number; className: string }) {
  if (!count) return null;
  return (
    <span className={className}>
      {count > 99 ? "99+" : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

export function DesktopNavigation() {
  const pathname = usePathname() ?? "";
  const { me, unread, unreadChats } = useNavigationData();
  const { t } = useLocale();
  const openPremium = useUiStore((state) => state.openPremium);
  const openMenu = useUiStore((state) => state.openMenu);
  const badges: Record<string, number> = { "/notifications": unread, "/chats": unreadChats };
  const profileHref = me ? `/u/${me.username}` : "/login";
  const onProfile = active(pathname, "/profile");
  return (
    <div className="rail">
      <Link href="/" className="rail-logo" aria-label="GRAM — home">
        G
      </Link>
      <nav className="rail-nav" aria-label="Main navigation">
        {RAIL.map(({ href, label, icon: Icon }) => {
          const selected = active(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              className="rail-link"
              data-active={selected}
              aria-label={t(label)}
              title={t(label)}
              aria-current={selected ? "page" : undefined}
            >
              <Icon size={26} weight={selected ? "fill" : "regular"} className="nav-icon" />
              <Badge count={badges[href] ?? 0} className="rail-badge" />
            </Link>
          );
        })}
        <button type="button" className="rail-link rail-premium" onClick={openPremium} aria-label="GRAM Premium" title="GRAM Premium">
          <Crown size={26} weight="fill" />
          {me?.is_premium ? null : <span className="rail-dot" aria-hidden />}
        </button>
        <Link
          href={profileHref}
          className="rail-link rail-avatar"
          data-active={onProfile}
          aria-label={t("Profile")}
          title={t("Profile")}
          aria-current={onProfile ? "page" : undefined}
        >
          <UserAvatar src={me?.avatar_url} name={me?.display_name ?? "GRAM"} size={30} ringColor="transparent" />
        </Link>
      </nav>
      <button type="button" className="rail-link rail-menu" onClick={openMenu} aria-label={t("Menu")} title={t("Menu")}>
        <Menu size={24} />
      </button>
    </div>
  );
}

/** One row of the drawer: a coloured tile, a label and, where it leads somewhere, a chevron. */
function DrawerRow({
  icon: Icon,
  tone,
  label,
  href,
  onSelect,
  danger
}: {
  icon: typeof Home;
  tone: string;
  label: string;
  href?: string;
  onSelect?: () => void;
  danger?: boolean;
}) {
  const close = useUiStore((state) => state.closeMenu);
  const body = (
    <>
      <span className="drawer-icon" style={{ background: tone }}>
        <Icon size={18} weight="fill" />
      </span>
      <span className={`min-w-0 flex-1 truncate ${danger ? "text-[var(--danger)]" : ""}`}>{label}</span>
      {href ? <ChevronRight size={16} className="text-[var(--faint)]" /> : null}
    </>
  );
  return href ? (
    <Link href={href} className="drawer-row" onClick={close}>
      {body}
    </Link>
  ) : (
    <button
      type="button"
      className="drawer-row"
      onClick={() => {
        close();
        onSelect?.();
      }}
    >
      {body}
    </button>
  );
}

/**
 * The menu behind the rail's last button (and the phone header's): who is signed in, the other
 * accounts on this device, and every destination the rail leaves out.
 */
export function NavDrawer() {
  const open = useUiStore((state) => state.menuOpen);
  const close = useUiStore((state) => state.closeMenu);
  const openPremium = useUiStore((state) => state.openPremium);
  const openGifts = useUiStore((state) => state.openGifts);
  const { me } = useNavigationData();
  const logout = useLogout();
  const { t } = useLocale();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : close())}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay" />
        <Dialog.Content className="nav-drawer" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">{t("Menu")}</Dialog.Title>
          <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
            {me ? (
              <Link href={`/u/${me.username}`} onClick={close} className="flex min-w-0 items-center gap-3">
                <UserAvatar src={me.avatar_url} name={me.display_name} size={48} ringColor="transparent" />
                <span className="min-w-0">
                  <span className="block truncate text-[17px] font-bold" style={nickStyle(me)}>{me.display_name}</span>
                  <span className="block truncate text-[14px] text-[var(--muted)]">@{me.username}</span>
                </span>
              </Link>
            ) : (
              <span />
            )}
            <Dialog.Close className="icon-button !size-10 flex-none" aria-label={t("Close")}>
              <X size={18} />
            </Dialog.Close>
          </div>

          <div className="drawer-scroll">
            <section className="drawer-group">
              <AccountSwitcher variant="app" />
            </section>
            <section className="drawer-group">
              <DrawerRow icon={Crown} tone="linear-gradient(160deg, #ffd86b, #f2a20d)" label="GRAM Premium" onSelect={openPremium} />
              <DrawerRow icon={Crown} tone="linear-gradient(160deg, #ffe89c, #c98a12)" label={t("Forbes")} href="/forbes" />
              <DrawerRow icon={Store} tone="linear-gradient(160deg, #5ee08c, #22b35e)" label={t("Market")} href="/market" />
              <DrawerRow icon={Gift} tone="linear-gradient(160deg, #ff7aa2, #e6386a)" label={t("Gifts")} onSelect={() => openGifts()} />
              <DrawerRow icon={WandSparkles} tone="linear-gradient(160deg, #b9a8ff, #6d5fc4)" label={t("Studio")} href="/studio" />
              <DrawerRow icon={Star} tone="linear-gradient(160deg, #ffc35a, #ff8a1f)" label={t("Stars")} href="/stars" />
            </section>
            <section className="drawer-group">
              <DrawerRow icon={Bookmark} tone="linear-gradient(160deg, #ff9f5a, #f2621a)" label={t("Saved")} href="/saved" />
              <DrawerRow icon={Archive} tone="linear-gradient(160deg, #8a8f9c, #4a4e59)" label={t("Archive")} href="/chats?filter=archived" />
              <DrawerRow
                icon={Sparkles}
                tone="linear-gradient(160deg, #6fe3d7, #1fa99a)"
                label={t("My stories")}
                href={me ? `/u/${me.username}?tab=stories` : "/"}
              />
              <DrawerRow icon={UsersRound} tone="linear-gradient(160deg, #6fb6ff, #2468e8)" label={t("Contacts")} href="/contacts" />
              <DrawerRow icon={Palette} tone="linear-gradient(160deg, #ff8ac4, #e2367f)" label={t("Site settings")} href="/settings/site" />
            </section>
            <section className="drawer-group">
              {me?.is_admin ? (
                <DrawerRow icon={Gavel} tone="linear-gradient(160deg, #8fa2ff, #4a63ff)" label={t("Administration")} href="/admin" />
              ) : null}
              <DrawerRow icon={Settings} tone="linear-gradient(160deg, #8a8f9c, #4a4e59)" label={t("Settings")} href="/settings" />
              <DrawerRow icon={CircleHelp} tone="linear-gradient(160deg, #5ab8ff, #1f7cf0)" label={t("Help and rules")} href="/help" />
              {me ? (
                <DrawerRow icon={LogOut} tone="linear-gradient(160deg, #ff7a7a, #d6334a)" label={t("Log out")} danger onSelect={() => logout.mutate()} />
              ) : null}
            </section>
            <p className="m-0 px-5 pb-6 pt-2 text-[12px] text-[var(--faint)]">GRAM Web · 2026.11</p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const DOCK = [
  { href: "/", label: "Home", icon: Home },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/notifications", label: "Events", icon: Bell },
  { href: "#premium", label: "GRAM Premium", icon: Crown },
  { href: "/chats", label: "Chats", icon: MessageCircle },
  { href: "/stars", label: "Stars", icon: Star },
  { href: "/profile", label: "Profile", icon: null }
] as const;

export function MobileDock() {
  const pathname = usePathname() ?? "";
  const { me, unread, unreadChats } = useNavigationData();
  const { t } = useLocale();
  const openPremium = useUiStore((state) => state.openPremium);
  const badges: Record<string, number> = { "/notifications": unread, "/chats": unreadChats };
  const current = DOCK.findIndex((item) => item.href !== "#premium" && active(pathname, item.href));
  return (
    <nav className="dock" aria-label="Mobile navigation">
      <div className="dock-bar">
        <div className="dock-row" style={{ gridTemplateColumns: `repeat(${DOCK.length}, minmax(0, 1fr))` }}>
          {/* The disc behind the current tab; it springs from tab to tab instead of blinking. */}
          <span
            className="dock-pill"
            aria-hidden
            style={{
              opacity: current < 0 ? 0 : 1,
              left: `calc(${Math.max(current, 0)} * (100% / ${DOCK.length}) + (100% / ${DOCK.length} - 48px) / 2)`
            }}
          />
          {DOCK.map(({ href, label, icon: Icon }, index) => {
            if (href === "#premium") {
              return (
                <span key={href} className="dock-cell">
                  <button type="button" className="dock-pass" onClick={openPremium} aria-label={label}>
                    <Crown size={26} weight="fill" />
                  </button>
                </span>
              );
            }
            const selected = index === current;
            const destination = href === "/profile" ? (me ? `/u/${me.username}` : "/login") : href;
            return (
              <span key={href} className="dock-cell">
                <Link
                  href={destination}
                  className="dock-item"
                  data-active={selected}
                  aria-label={t(label)}
                  aria-current={selected ? "page" : undefined}
                >
                  <span className="dock-glyph">
                    {Icon ? (
                      <Icon size={27} weight={selected ? "fill" : "regular"} />
                    ) : (
                      <UserAvatar src={me?.avatar_url} name={me?.display_name ?? "GRAM"} size={28} ringColor="transparent" />
                    )}
                    <Badge count={badges[href] ?? 0} className="dock-badge" />
                  </span>
                </Link>
              </span>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

/** The phone header's way into the drawer, beside the balance. */
export function MobileMenuButton() {
  const openMenu = useUiStore((state) => state.openMenu);
  const { t } = useLocale();
  return (
    <button type="button" className="icon-button" onClick={openMenu} aria-label={t("Menu")}>
      <Menu size={22} />
    </button>
  );
}

export function MobileComposeButton() {
  const pathname = usePathname();
  const openComposer = useUiStore((state) => state.openComposer);
  // The reference keeps the compose button on the feed only; profiles stay uncovered.
  const supportsPosts = pathname === "/" || pathname.startsWith("/post/");
  if (!supportsPosts) return null;
  return (
    <button className="mobile-compose-fab" onClick={openComposer} aria-label="Create post">
      <Plus size={25} />
    </button>
  );
}

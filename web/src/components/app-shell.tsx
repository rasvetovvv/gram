"use client";

import { ComposeDialog } from "./compose-dialog";
import { GiftsDeepLink } from "./gifts/gifts-deep-link";
import { GiftsSheet } from "./gifts/gifts-sheet";
import { LiveNotifications } from "./live-notifications";
import { SiteAppearance } from "./site-appearance";
import { PremiumSheetHost } from "./premium/premium-sheet-host";
import { TopUpSheetHost } from "./stars/top-up-sheet-host";
import { DesktopNavigation, MobileComposeButton, MobileDock, NavDrawer } from "./navigation";
import { useRouteFade } from "./page-transition";

export function AppShell({ children }: { children: React.ReactNode }) {
  /* The fade is a class on the frame itself. Wrapping `children` in another element would put a box
     of auto height between `.channel-frame` and a screen that sizes itself with `height: 100%` —
     which is exactly how the desktop conversation lost its composer and its scroll. */
  const fading = useRouteFade();
  return (
    <div className="app-grid" data-rail="false">
      <aside className="desktop-sidebar"><DesktopNavigation /></aside>
      <main className="main-channel">
        <div className={`channel-frame${fading ? " page-enter" : ""}`}>{children}</div>
      </main>
      <MobileComposeButton />
      <MobileDock />
      <NavDrawer />
      <ComposeDialog />
      <PremiumSheetHost />
      <TopUpSheetHost />
      <GiftsSheet />
      <GiftsDeepLink />
      <SiteAppearance />
      <LiveNotifications />
    </div>
  );
}

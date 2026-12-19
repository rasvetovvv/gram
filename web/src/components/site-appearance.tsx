"use client";

import { useEffect, useSyncExternalStore } from "react";
import { readSiteAsset, serverAssetRevision, siteAssetRevision, subscribeSiteAssets } from "@/lib/site-assets";
import {
  applyPrefs,
  getPrefsSnapshot,
  getServerPrefsSnapshot,
  subscribePrefs
} from "@/lib/site-prefs";

/**
 * Applies the stored appearance and keeps every open tab in step.
 *
 * The attributes go on `<html>`, so the choice survives navigation without each screen having
 * to know about it.
 */
export function SiteAppearance() {
  const prefs = useSyncExternalStore(subscribePrefs, getPrefsSnapshot, getServerPrefsSnapshot);
  const assets = useSyncExternalStore(subscribeSiteAssets, siteAssetRevision, serverAssetRevision);
  const { localFont, localWallpaper } = prefs;

  useEffect(() => {
    applyPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    let active = true;
    let imageUrl: string | undefined;
    let customFont: FontFace | undefined;
    const root = document.documentElement;
    if (localWallpaper) {
      void readSiteAsset("wallpaper").then((image) => {
        if (!active || !image) return;
        imageUrl = URL.createObjectURL(image);
        root.style.setProperty("--chat-wallpaper-image", `url("${imageUrl}") center / cover`);
        root.dataset.chatImage = "on";
      }).catch(() => undefined);
    }
    if (localFont) {
      void readSiteAsset("font").then(async (file) => {
        if (!file) return;
        const font = await new FontFace("GRAM local font", await file.arrayBuffer()).load();
        if (!active) return;
        customFont = font;
        document.fonts.add(font);
        root.style.setProperty("--site-local-font", "'GRAM local font', var(--site-font)");
      }).catch(() => undefined);
    }
    return () => {
      active = false;
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      if (customFont) document.fonts.delete(customFont);
      root.style.removeProperty("--chat-wallpaper-image");
      delete root.dataset.chatImage;
      root.style.removeProperty("--site-local-font");
    };
  }, [assets, localFont, localWallpaper]);

  return null;
}

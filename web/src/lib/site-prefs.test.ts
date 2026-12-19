import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, exportTheme, importTheme, sanitizePrefs } from "./site-prefs";

describe("Appearance settings", () => {
  it("preserves an older valid wallpaper and fills the new settings", () => {
    expect(sanitizePrefs({ chatWallpaper: "dusk", chatAccent: "teal", chatPattern: false })).toMatchObject({
      chatWallpaper: "dusk", chatAccent: "teal", chatPattern: false, radius: 18, pattern: "doodles"
    });
  });

  it("round-trips appearance settings without sharing local files", () => {
    expect(importTheme(exportTheme({
      ...DEFAULT_PREFS, theme: "midnight", pattern: "waves", wallpaperColors: ["#eeeaaa", "#200130"],
      wallpaperAngle: 45, animateWallpaper: true, localWallpaper: true, localFont: true
    }))).toMatchObject({
      theme: "midnight", pattern: "waves", wallpaperColors: ["#eeeaaa", "#200130"],
      wallpaperAngle: 45, animateWallpaper: true, localWallpaper: false, localFont: false
    });
  });

  it("rejects arbitrary CSS and bounds imported controls", () => {
    expect(sanitizePrefs({
      outgoing: "url(https://example.net)", radius: 220, desktopScale: 10, font: "other", wallpaperAngle: 800,
    })).toMatchObject({
      outgoing: "", radius: 28, desktopScale: 85, font: "Rubik", wallpaperAngle: 360,
    });
  });
});

"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, Check, CheckCheck, Send } from "@/components/icons";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { saveSiteAsset } from "@/lib/site-assets";
import {
  CHAT_ACCENTS, CHAT_PATTERNS, CHAT_WALLPAPERS, DEFAULT_PREFS, SITE_FONTS, exportTheme, getPrefsSnapshot,
  getServerPrefsSnapshot, importTheme, subscribePrefs, writePrefs, type SitePrefs, type SiteTheme
} from "@/lib/site-prefs";
import { useUiStore } from "@/store/ui";
import styles from "./settings.module.css";

const THEMES: [SiteTheme, string, string, string][] = [
  ["dark", "Ночь", "Night", "#151519"],
  ["midnight", "Полночь", "Midnight", "#141d30"],
  ["oled", "Чёрная", "Black", "#030303"],
];
const WALL_COLORS: [string, string] = ["#222049", "#192e3d"];
const COLOR_SETS: [string, string][] = [
  ["#564195", "#22274e"], ["#245b75", "#16343b"], ["#704357", "#271538"],
  ["#47683c", "#183243"], ["#965137", "#3d293c"], ["#3057a1", "#431e5c"],
];
const THEME_KEY = "gram.savedThemes";
type SavedTheme = { name: string; code: string };
const QUICK_THEMES: { ru: string; en: string; settings: Partial<SitePrefs> }[] = [
  { ru: "Ледяной берег", en: "Glacier coast", settings: { theme: "midnight", chatAccent: "teal", chatWallpaper: "glacier", pattern: "waves" } },
  { ru: "Вечерняя медь", en: "Copper dusk", settings: { chatAccent: "orange", chatWallpaper: "copper", pattern: "doodles", patternOpacity: 48 } },
  { ru: "Тихий космос", en: "Quiet orbit", settings: { theme: "oled", chatAccent: "violet", chatWallpaper: "indigo", pattern: "stars" } },
];

function subscribeThemeLink(change: () => void) {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
}
const themeLink = () => new URLSearchParams(window.location.hash.slice(1)).get("theme") ?? "";
const noThemeLink = () => "";

function readSavedThemes(): SavedTheme[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(THEME_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((item): item is SavedTheme => Boolean(item && typeof item.name === "string" && typeof item.code === "string")).slice(0, 20);
  } catch {
    return [];
  }
}

export function SiteSettingsView() {
  const prefs = useSyncExternalStore(subscribePrefs, getPrefsSnapshot, getServerPrefsSnapshot);
  const { locale, t } = useLocale();
  const ru = locale === "ru";
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const openPremium = useUiStore((state) => state.openPremium);
  const [reset, setReset] = useState(false);
  const [assetError, setAssetError] = useState("");
  const [assetLoading, setAssetLoading] = useState(false);
  const update = (patch: Partial<SitePrefs>) => writePrefs({ ...getPrefsSnapshot(), ...patch });
  const accent = prefs.accentOverride || CHAT_ACCENTS.find((item) => item.value === prefs.chatAccent)?.color || "#6d5fc4";

  async function pickAsset(key: "font" | "wallpaper", file?: File) {
    if (!file) return;
    setAssetError("");
    setAssetLoading(true);
    try {
      await saveSiteAsset(key, file);
      update(key === "font" ? { localFont: true } : { localWallpaper: true, wallpaperColors: null });
    } catch {
      setAssetError(key === "font"
        ? (ru ? "Выберите читаемый TTF, OTF или WOFF2 до 3 МБ." : "Choose a valid TTF, OTF or WOFF2 up to 3 MB.")
        : (ru ? "Выберите изображение JPG, PNG или WebP до 5 МБ." : "Choose a JPG, PNG or WebP image up to 5 MB."));
    } finally { setAssetLoading(false); }
  }

  return <div className={`${styles.page} ${styles.appearancePage}`} data-page-width="full">
    <header className={styles.heading}>
      <Link href="/settings" className={styles.back}><ArrowLeft size={17} />{ru ? "Настройки" : "Settings"}</Link>
      <div className={styles.sectionTitle}>
        <h1>{ru ? "Оформление" : "Appearance"}</h1>
        <button className="quiet-button" type="button" onClick={() => setReset(!reset)}>{ru ? "Сбросить" : "Reset"}</button>
      </div>
      <p>{ru ? "Цвета, фон и шрифт меняются сразу на этом устройстве." : "Colors, wallpaper and font change immediately on this device."}</p>
      {reset && <div className={styles.controls}>
        <button type="button" className="signal-button" onClick={() => { writePrefs(DEFAULT_PREFS); setReset(false); }}>{ru ? "Вернуть оформление GRAM" : "Restore GRAM defaults"}</button>
        <button type="button" className="quiet-button" onClick={() => setReset(false)}>{ru ? "Отмена" : "Cancel"}</button>
      </div>}
    </header>
    <div className={styles.appearanceGrid}>
      <ChatPreview ru={ru} />
      <div className={styles.sections}>
        <AppearanceSection title={ru ? "Тема" : "Theme"}>
          <div className={styles.themeOptions}>
            {THEMES.map(([id, russian, english, color]) => <button key={id} type="button" aria-pressed={prefs.theme === id} onClick={() => update({ theme: id })}>
              <span className={styles.themeSample} style={{ background: color }} aria-hidden><i /><i /><i /></span>
              <strong>{ru ? russian : english}</strong>
            </button>)}
          </div>
        </AppearanceSection>
        <AppearanceSection title={ru ? "Акцентный цвет" : "Accent color"}>
          <div className={styles.swatches}>
            {CHAT_ACCENTS.map((item) => <button type="button" key={item.value} title={t(item.label)} aria-label={t(item.label)}
              aria-pressed={!prefs.accentOverride && prefs.chatAccent === item.value} style={{ background: item.color }} onClick={() => update({ chatAccent: item.value, accentOverride: "" })}>
              {!prefs.accentOverride && prefs.chatAccent === item.value && <Check size={18} />}
            </button>)}
            <Color label={ru ? "Свой акцент" : "Custom accent"} value={accent} onChange={(value) => update({ accentOverride: value })} />
          </div>
        </AppearanceSection>

        <AppearanceSection title={ru ? "Пузыри сообщений" : "Message bubbles"}>
          <div className={styles.options}>
            <Color label={ru ? "Мои" : "Mine"} value={prefs.outgoing || accent} onChange={(value) => update({ outgoing: value })} />
            <Color label={ru ? "Собеседника" : "Incoming"} value={prefs.incoming || "#1c1c1f"} onChange={(value) => update({ incoming: value })} />
            <Color label={ru ? "Градиент" : "Gradient"} value={prefs.gradient || "#954f9b"} onChange={(value) => update({ gradient: value })} />
            {prefs.gradient || prefs.incoming || prefs.outgoing ? <button type="button" onClick={() => update({ gradient: "", incoming: "", outgoing: "" })}>
              {ru ? "Цвета темы" : "Theme colors"}
            </button> : null}
          </div>
          <Range label={ru ? "Скругление" : "Bubble corners"} min={4} max={28} value={prefs.radius} onChange={(radius) => update({ radius })} />
        </AppearanceSection>
        <AppearanceSection title={ru ? "Размер текста" : "Message size"}>
          <Range label={ru ? "Текст в чате" : "Chat text"} min={13} max={24} value={prefs.textSize} onChange={(textSize) => update({ textSize })} />
        </AppearanceSection>

        <AppearanceSection title={ru ? "Шрифт интерфейса" : "Interface font"}>
          <div className={styles.fontOptions}>
            {SITE_FONTS.map(([id, family]) => <button type="button" aria-pressed={!prefs.localFont && prefs.font === id} key={id} onClick={() => update({ font: id, localFont: false })}>
              <span style={{ fontFamily: `"${family}", sans-serif` }}>{ru ? "Привет" : "Hello"}</span><small>{id}</small>
            </button>)}
          </div>
          <label className={styles.file}>
            {ru ? "Свой шрифт (до 3 МБ)" : "Custom font (up to 3 MB)"}
            <input type="file" accept=".ttf,.otf,.woff2" disabled={assetLoading} onChange={(event) => {
              const file = event.target.files?.[0]; event.target.value = ""; void pickAsset("font", file);
            }} />
          </label>
        </AppearanceSection>

        <AppearanceSection title={ru ? "Фон чата" : "Chat wallpaper"}>
          <div className={styles.wallpapers}>
            {CHAT_WALLPAPERS.map((item) => <button type="button" key={item.value}
              aria-pressed={!prefs.localWallpaper && !prefs.wallpaperColors && prefs.chatWallpaper === item.value}
              onClick={() => {
                if (item.premium && !me?.is_premium) { openPremium(); return; }
                update({ chatWallpaper: item.value, localWallpaper: false, wallpaperColors: null });
              }}>
              <span data-pattern-sample={item.value === "plain" ? "none" : item.value === "winter" ? "snow" : item.value === "constellation" ? "stars" : "doodles"} style={{ background: item.preview }} />
              {ru && item.ru ? item.ru : t(item.label)}{item.premium && <small>Premium</small>}
            </button>)}
          </div>
          <h3 className={styles.subheading}>{ru ? "Свой фон" : "Custom wallpaper"}</h3>
          <div className={styles.options}>
            {WALL_COLORS.map((value, index) => <Color key={index} label={ru ? `Цвет ${index + 1}` : `Color ${index + 1}`}
              value={prefs.wallpaperColors?.[index] ?? value}
              onChange={(color) => {
                const next: [string, string] = [...(prefs.wallpaperColors ?? WALL_COLORS)];
                next[index] = color; update({ wallpaperColors: next, localWallpaper: false });
              }} />)}
          </div>
          <div className={styles.swatches}>
            {COLOR_SETS.map((colors, index) => <button key={index} type="button"
              aria-label={ru ? `Градиент ${index + 1}` : `Gradient ${index + 1}`}
              style={{ background: `linear-gradient(140deg, ${colors.join(", ")})` }}
              aria-pressed={prefs.wallpaperColors?.join() === colors.join() && !prefs.localWallpaper}
              onClick={() => update({ wallpaperColors: colors, localWallpaper: false })} />)}
          </div>
          {prefs.wallpaperColors && <Range label={ru ? "Направление градиента" : "Gradient angle"} min={0} max={360} value={prefs.wallpaperAngle} suffix="°"
            onChange={(wallpaperAngle) => update({ wallpaperAngle })} />}
          <label className={styles.file}>
            {ru ? "Своё изображение (до 5 МБ)" : "Custom image (up to 5 MB)"}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={assetLoading} onChange={(event) => {
              const file = event.target.files?.[0]; event.target.value = ""; void pickAsset("wallpaper", file);
            }} />
          </label>
        </AppearanceSection>
        <AppearanceSection title={ru ? "Узор чата" : "Chat pattern"}>
          <div className={styles.wallpapers}>
            <button type="button" aria-pressed={!prefs.chatPattern} onClick={() => update({ chatPattern: false })}>
              <span data-pattern-sample="none" />{ru ? "Без узора" : "No pattern"}
            </button>
            {CHAT_PATTERNS.map(([id, russian, english]) => <button type="button" key={id}
              aria-pressed={prefs.chatPattern && prefs.pattern === id} onClick={() => update({ pattern: id, chatPattern: true })}>
              <span data-pattern-sample={id} />{ru ? russian : english}
            </button>)}
          </div>
          {prefs.chatPattern && <>
            <div className={styles.controls}><Color label={ru ? "Цвет узора" : "Pattern color"} value={prefs.patternColor || "#8c78db"} onChange={(patternColor) => update({ patternColor })} />
              {prefs.patternColor && <button className="quiet-button" type="button" onClick={() => update({ patternColor: "" })}>{ru ? "Цвет темы" : "Theme color"}</button>}
            </div>
            <Range label={ru ? "Яркость узора" : "Pattern visibility"} min={0} max={100} value={prefs.patternOpacity} suffix="%" onChange={(patternOpacity) => update({ patternOpacity })} />
          </>}
          <label className={styles.toggle}><span>{ru ? "Плавное движение фона" : "Animate wallpaper"}</span>
            <input type="checkbox" checked={prefs.animateWallpaper} onChange={(event) => update({ animateWallpaper: event.target.checked })} />
          </label>
        </AppearanceSection>
        {assetError && <p role="alert" className={styles.muted}>{assetError}</p>}
        <AppearanceSection title={ru ? "Масштаб на компьютере" : "Desktop scale"}>
          <Range label={ru ? "Размер интерфейса" : "Interface size"} min={85} max={125} value={prefs.desktopScale} suffix="%"
            onChange={(desktopScale) => update({ desktopScale })} />
        </AppearanceSection>
        <AppearanceSection title={ru ? "Анимации" : "Motion"}>
          <label className={styles.toggle}><span>{ru ? "Сократить анимации" : "Reduce animations"}</span>
            <input type="checkbox" checked={prefs.reduceMotion} onChange={(event) => update({ reduceMotion: event.target.checked })} />
          </label>
        </AppearanceSection>
        <ThemeLibrary prefs={prefs} ru={ru} />
      </div>
    </div>
  </div>;
}

function AppearanceSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className={styles.panel}><h2>{title}</h2>{children}</section>;
}

function Color({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className={styles.color}><input type="color" value={value} onChange={(event) => onChange(event.target.value)} /><span>{label}</span></label>;
}

function Range({ label, min, max, value, suffix = " px", onChange }: { label: string; min: number; max: number; value: number; suffix?: string; onChange: (value: number) => void }) {
  return <label className={styles.range}>
    <span>{label}<output>{value}{suffix}</output></span>
    <input type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
  </label>;
}

function ChatPreview({ ru }: { ru: boolean }) {
  return <aside className={styles.preview} aria-label={ru ? "Предпросмотр чата" : "Chat preview"}>
    <h2>{ru ? "Предпросмотр" : "Preview"}</h2>
    <div className={styles.previewFrame}>
      <div className="chat-wallpaper" aria-hidden />
      <div className={styles.previewTop}>
        <span className={styles.previewAvatar} aria-hidden>{ru ? "А" : "A"}</span>
        <span><b>{ru ? "Аня" : "Anya"}</b><small>{ru ? "в сети" : "online"}</small></span>
      </div>
      <div className={styles.previewMessages}>
        <span>{ru ? "Сегодня" : "Today"}</span>
        <p data-preview-mine="false">{ru ? "Привет! Уже выбрал новую тему?" : "Hey! Did you pick a new theme?"}<small>18:32</small></p>
        <p data-preview-mine="true">{ru ? "Да, осталось подобрать фон." : "Yes, I’m choosing the wallpaper now."}<small>18:34 <CheckCheck size={12} /></small></p>
        <p data-preview-mine="false">{ru ? "Покажешь, как получилось?" : "Send me a preview?"}<small>18:35</small></p>
      </div>
      <div className={styles.previewComposer} aria-hidden>{ru ? "Сообщение" : "Message"}<Send size={18} /></div>
    </div>
  </aside>;
}

function ThemeLibrary({ prefs, ru }: { prefs: SitePrefs; ru: boolean }) {
  const [saved, setSaved] = useState(readSavedThemes);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [feedback, setFeedback] = useState("");
  const shared = useSyncExternalStore(subscribeThemeLink, themeLink, noThemeLink);
  const [handled, setHandled] = useState("");
  function apply(value: string) {
    try {
      writePrefs(importTheme(value));
      setFeedback(ru ? "Тема применена" : "Theme applied");
    } catch { setFeedback(ru ? "Этот код темы не удалось прочитать." : "This theme code could not be read."); }
  }
  function writeSaved(themes: SavedTheme[]) {
    try {
      localStorage.setItem(THEME_KEY, JSON.stringify(themes));
      setSaved(themes);
    } catch { setFeedback(ru ? "Браузер не смог сохранить тему." : "The browser could not save the theme."); }
  }
  return <AppearanceSection title={ru ? "Мои темы" : "My themes"}>
    {shared && shared !== handled && <div className={styles.inset}>
      <strong>{ru ? "Тема по ссылке" : "Shared theme"}</strong>
      <div className={styles.controls}>
        <button type="button" className="signal-button" onClick={() => { apply(shared); setHandled(shared); }}>{ru ? "Применить тему" : "Apply shared theme"}</button>
        <button type="button" className="quiet-button" onClick={() => setHandled(shared)}>{ru ? "Пропустить" : "Dismiss"}</button>
      </div>
    </div>}
    <details className={styles.themeCatalog}>
      <summary>{ru ? "Подборка тем GRAM" : "GRAM theme collection"}</summary>
      <div className={styles.options}>
        {QUICK_THEMES.map((theme) => <button type="button" key={theme.en} onClick={() => writePrefs({ ...DEFAULT_PREFS, ...theme.settings })}>
          {ru ? theme.ru : theme.en}
        </button>)}
      </div>
    </details>
    <div className={styles.controls}>
      <input className="field px-3" value={name} onChange={(event) => setName(event.target.value)} maxLength={40}
        aria-label={ru ? "Название темы" : "Theme name"} placeholder={ru ? "Название темы" : "Theme name"} />
      <button className="quiet-button" type="button" disabled={!name.trim() || saved.length >= 20} onClick={() => {
        writeSaved([...saved, { name: name.trim(), code: exportTheme(prefs) }]); setName("");
      }}>{ru ? "Сохранить" : "Save"}</button>
    </div>
    {saved.map((item, index) => <div className={styles.device} key={`${item.name}-${index}`}>
      <span>{item.name}</span>
      <button className="quiet-button" type="button" onClick={() => apply(item.code)}>{ru ? "Применить" : "Apply"}</button>
      <button className="quiet-button" type="button" onClick={() => writeSaved(saved.filter((_, i) => i !== index))}
        aria-label={`${ru ? "Удалить" : "Remove"} ${item.name}`}>×</button>
    </div>)}
    <label className={styles.range}>{ru ? "Код темы" : "Theme code"}
      <textarea className="field p-3" value={code} rows={2} maxLength={4096} placeholder="gram-theme:…" onChange={(event) => setCode(event.target.value)} />
    </label>
    <div className={styles.controls}>
      <button className="quiet-button" type="button" disabled={!code.trim()} onClick={() => apply(code)}>{ru ? "Применить код" : "Apply code"}</button>
      <button className="quiet-button" type="button" onClick={async () => {
        const theme = exportTheme(prefs);
        setCode(theme);
        try {
          await navigator.clipboard.writeText(theme);
          setFeedback(ru ? "Код скопирован" : "Code copied");
        } catch { setFeedback(ru ? "Код готов, скопируйте его из поля." : "Copy the code from the field."); }
      }}>{ru ? "Скопировать свою тему" : "Copy current theme"}<ArrowUpRight size={16} /></button>
      <button className="quiet-button" type="button" onClick={async () => {
        const url = new URL("/appearance", window.location.origin);
        url.hash = new URLSearchParams({ theme: exportTheme(prefs) }).toString();
        try {
          await navigator.clipboard.writeText(url.href);
          setFeedback(ru ? "Ссылка скопирована" : "Link copied");
        } catch {
          setCode(exportTheme(prefs));
          setFeedback(ru ? "Скопируйте код из поля." : "Copy the code from the field.");
        }
      }}>{ru ? "Поделиться ссылкой" : "Copy share link"}</button>
    </div>
    <p>{ru ? "Код переносит настройки темы. Загруженные фон и шрифт остаются на устройстве." : "The code shares theme settings. Uploaded wallpaper and fonts stay on this device."}</p>
    {feedback && <p role="status">{feedback}</p>}
  </AppearanceSection>;
}

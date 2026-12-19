"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Buildings, Bell, ChevronRight, Globe, LogOut, Palette, Shield, User as UserIcon } from "@/components/icons";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { LOCALES, useLocale } from "@/lib/i18n";
import { useLogout } from "../auth/use-logout";
import { ProfileEditSheet } from "../profile/profile-edit-sheet";
import { UserAvatar } from "../user-avatar";
import { SecurityControls } from "./security-controls";
import styles from "./settings.module.css";

function deviceName(value: string | null | undefined, unknown: string) {
  const browser = value?.match(/(Edg|Firefox|Chrome|Safari)\//)?.[1];
  const os = value?.match(/Android|iPhone|iPad|Windows|Macintosh|Linux/)?.[0];
  return [browser === "Edg" ? "Edge" : browser, os === "Macintosh" ? "macOS" : os].filter(Boolean).join(" · ") || unknown;
}

export function AccountSettingsView() {
  const { locale, setLocale } = useLocale();
  const ru = locale === "ru";
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const sessions = useQuery({ queryKey: ["auth-sessions"], queryFn: api.authSessions });
  const [profileOpen, setProfileOpen] = useState(false);
  const [sessionAction, setSessionAction] = useState<string | null>(null);
  const logout = useLogout();
  const revoke = useMutation({
    mutationFn: (id: string) => id === "others" ? api.revokeOtherSessions() : api.revokeSession(id),
    onSuccess: async () => {
      setSessionAction(null);
      await qc.invalidateQueries({ queryKey: ["auth-sessions"] });
    }
  });
  const formatDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  function choose(id: string) { revoke.reset(); setSessionAction(id); }

  return (
    <div className={`${styles.page} ${styles.accountPage}`}>
      <header className={styles.heading}>
        <h1>{ru ? "Настройки" : "Settings"}</h1>
        <p>{ru ? "Аккаунт, вход и активные устройства." : "Account, sign-in and active devices."}</p>
        {me.data && <Link href={`/u/${me.data.username}`} className={styles.profileShortcut}>
          <UserAvatar src={me.data.avatar_url} name={me.data.display_name} size={40} />
          <span><strong>{me.data.display_name}</strong><small>@{me.data.username}</small></span>
          <ChevronRight size={15} />
        </Link>}
      </header>
      <div className={styles.sections}>
          <section className={styles.panel} id="account">
            <h2>{ru ? "Настройки аккаунта" : "Account settings"}</h2>
            <nav className={styles.shortcuts} aria-label={ru ? "Разделы настроек" : "Settings sections"}>
              <button type="button" onClick={() => setProfileOpen(true)}>
                <UserIcon size={20} /><span><strong>{ru ? "Профиль" : "Profile"}</strong><small>{ru ? "Имя, аватар и приватность" : "Name, avatar and privacy"}</small></span><ChevronRight size={16} />
              </button>
              <Link href="/organizations">
                <Buildings size={20} /><span><strong>{ru ? "Организации" : "Organizations"}</strong><small>{ru ? "Значок команды, участники и совладельцы" : "Team badge, members and co-owners"}</small></span><ChevronRight size={16} />
              </Link>
              <Link href="/notifications">
                <Bell size={20} /><span><strong>{ru ? "Уведомления" : "Notifications"}</strong><small>{ru ? "Новые события аккаунта" : "Recent activity on your account"}</small></span><ChevronRight size={16} />
              </Link>
              <a href="#devices">
                <Globe size={20} /><span><strong>{ru ? "Устройства" : "Devices"}</strong><small>{ru ? "Где выполнен вход" : "Where you’re signed in"}</small></span><ChevronRight size={16} />
              </a>
              <a href="#security">
                <Shield size={20} /><span><strong>{ru ? "Двухфакторная защита" : "Two-factor protection"}</strong><small>{ru ? "Код из приложения при входе" : "Authenticator codes at sign-in"}</small></span><ChevronRight size={16} />
              </a>
            </nav>
          </section>
          <section className={`${styles.panel} ${styles.accountOptions}`} aria-label={ru ? "Интерфейс" : "Interface"}>
            <label className={`${styles.actionRow} ${styles.languageRow}`}>
              <span>{ru ? "Язык интерфейса" : "Interface language"}</span>
              <select className="field px-3" value={locale} onChange={(event) => {
                const next = LOCALES.find((item) => item.value === event.target.value);
                if (next) {
                  setLocale(next.value);
                  // Shared with the GRAM app; the switch itself works even if this request fails.
                  void api.updateAccountPreferences({ language: next.value }).catch(() => undefined);
                }
              }}>
                {LOCALES.map((item) => <option value={item.value} key={item.value}>{item.native}</option>)}
              </select>
            </label>
            <Link className={styles.actionRow} href="/appearance">
              <Palette size={19} /><span>{ru ? "Оформление" : "Appearance"}</span><ChevronRight size={17} />
            </Link>
          </section>
          <section className={styles.panel} id="security">
            <SecurityControls />
          </section>
          <section className={styles.panel} id="devices">
            <div className={styles.sectionTitle}>
              <h2>{ru ? "Активные сеансы" : "Active sessions"} {sessions.data ? <span className={styles.sessionCount}>{sessions.data.length}</span> : null}</h2>
              {sessions.data?.some((item) => !item.current) &&
                <button type="button" className="quiet-button" onClick={() => choose("others")}>{ru ? "Завершить остальные" : "End other sessions"}</button>}
            </div>
            {sessions.isPending && <p role="status">{ru ? "Загружаем устройства…" : "Loading devices…"}</p>}
            {sessions.isError && <p role="alert">{sessions.error.message} <button type="button" onClick={() => void sessions.refetch()}>{ru ? "Повторить" : "Retry"}</button></p>}
            {sessions.data?.length === 0 && <p>{ru ? "Активных сеансов нет." : "No active sessions."}</p>}
            {sessions.data?.map((item) => (
              <div className={styles.device} key={item.id}>
                <Globe size={22} />
                <span>
                  <strong>{deviceName(item.user_agent, ru ? "Неизвестное устройство" : "Unknown device")}</strong>
                  <small>{[item.ip_address, formatDate.format(new Date(item.created_at))].filter(Boolean).join(" · ")}</small>
                </span>
                {item.current ? <span className={styles.current}>{ru ? "Это устройство" : "This device"}</span>
                  : <button type="button" className="quiet-button" onClick={() => choose(item.id)}>{ru ? "Завершить" : "End session"}</button>}
              </div>
            ))}
            {sessionAction && <div className={styles.inset}>
              <strong>{sessionAction === "others"
                ? (ru ? "Завершить все другие сеансы?" : "End all other sessions?")
                : (ru ? "Завершить выбранный сеанс?" : "End the selected session?")}</strong>
              <div className={styles.controls}>
                <button type="button" className="quiet-button" disabled={revoke.isPending} onClick={() => setSessionAction(null)}>{ru ? "Отмена" : "Cancel"}</button>
                <button type="button" className="signal-button" disabled={revoke.isPending} onClick={() => revoke.mutate(sessionAction)}>{ru ? "Завершить" : "End session"}</button>
              </div>
              {revoke.error && <p role="alert">{revoke.error.message}</p>}
            </div>}
          </section>
          <button type="button" className={styles.logout} disabled={logout.isPending} onClick={() => logout.mutate()}>
            <LogOut size={18} />{ru ? "Выйти из аккаунта" : "Sign out"}
          </button>
          {logout.error && <p role="alert">{logout.error.message}</p>}
      </div>
      <ProfileEditSheet open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
}

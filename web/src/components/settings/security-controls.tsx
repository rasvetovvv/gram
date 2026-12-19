"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, KeyRound } from "@/components/icons";
import { QRCodeCanvas } from "qrcode.react";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import styles from "./settings.module.css";

export function SecurityControls() {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const [passwordOpen, setPasswordOpen] = useState(false);
  const status = useQuery({ queryKey: ["two-factor"], queryFn: api.twoFactorStatus });
  return <>
    {status.isPending && <p role="status">{ru ? "Проверяем защиту…" : "Checking protection…"}</p>}
    {status.isError && <p role="alert">{status.error.message} <button type="button" onClick={() => void status.refetch()}>{ru ? "Повторить" : "Retry"}</button></p>}
    {status.data && <TwoFactorSettings enabled={status.data.enabled} />}
    <button className={styles.actionRow} type="button" aria-expanded={passwordOpen} onClick={() => setPasswordOpen(!passwordOpen)}>
      <KeyRound size={19} /><span>{ru ? "Изменить пароль" : "Change password"}</span><ChevronRight size={17} />
    </button>
    {passwordOpen && <PasswordForm secondFactor={status.data?.enabled} />}
  </>;
}

function PasswordForm({ secondFactor }: { secondFactor?: boolean }) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const qc = useQueryClient();
  const change = useMutation({
    mutationFn: (data: FormData) => api.changePassword(String(data.get("current")), String(data.get("next")), String(data.get("code") ?? "")),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["auth-sessions"] })
  });
  return <form className={styles.inset} onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    change.mutate(new FormData(form), { onSuccess: () => form.reset() });
  }}>
    <label>{ru ? "Текущий пароль" : "Current password"}<input name="current" required autoComplete="current-password" type="password" className="field px-3" /></label>
    <label>{ru ? "Новый пароль" : "New password"}<input name="next" required minLength={10} maxLength={128} autoComplete="new-password" type="password" className="field px-3" /></label>
    {secondFactor && <label>{ru ? "Код подтверждения" : "Verification code"}<input name="code" required autoComplete="one-time-code" className="field px-3" /></label>}
    <button className="signal-button" disabled={change.isPending}>{ru ? "Сохранить пароль" : "Save password"}</button>
    {change.error && <p role="alert">{change.error.message}</p>}
    {change.isSuccess && <p role="status">{ru ? "Пароль изменён. Другие сеансы завершены." : "Password changed. Other sessions ended."}</p>}
  </form>;
}

function TwoFactorSettings({ enabled }: { enabled: boolean }) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["two-factor"] }),
    qc.invalidateQueries({ queryKey: ["auth-sessions"] })
  ]);
  const start = useMutation({ mutationFn: api.startTwoFactor, gcTime: 0 });
  const confirm = useMutation({
    gcTime: 0,
    mutationFn: ({ token, code }: { token: string; code: string }) => api.confirmTwoFactor(token, code),
    onSuccess: async (result) => {
      setCodes(result.codes);
      start.reset();
      setOpen(false);
      await refresh();
    }
  });
  const disable = useMutation({
    mutationFn: (data: FormData) => api.disableTwoFactor(String(data.get("password")), String(data.get("code"))),
    onSuccess: async () => {
      setOpen(false);
      setCodes([]);
      await refresh();
    }
  });
  const error = start.error ?? confirm.error ?? disable.error;
  const pending = start.isPending || confirm.isPending || disable.isPending;
  return <div className={styles.factor}>
    <h2>{ru ? "Двухфакторная аутентификация" : "Two-factor authentication"}</h2>
    <p>{ru ? "Подтверждайте вход кодом из приложения-аутентификатора." : "Confirm sign-ins with a code from an authenticator app."}</p>
    <div className={styles.factorStatus}>
      <span><strong>{ru ? "Приложение-аутентификатор" : "Authenticator app"}</strong><small>{ru ? "Коды на устройстве" : "Codes generated on your device"}</small></span>
      <span className={enabled ? styles.current : styles.muted}>{enabled ? (ru ? "Включена" : "On") : (ru ? "Выключена" : "Off")}</span>
    </div>
    {codes.length > 0 && <div className={styles.inset} aria-live="polite">
      <strong>{ru ? "Сохраните резервные коды" : "Save your recovery codes"}</strong>
      <p>{ru ? "Каждый код работает один раз. После закрытия списка коды больше не показываются." : "Each code works once. They are only shown here."}</p>
      <ul className={styles.codes}>{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      <button className="signal-button" type="button" onClick={() => { confirm.reset(); setCodes([]); }}>{ru ? "Готово" : "Done"}</button>
    </div>}
    {!open && codes.length === 0 && <button className="quiet-button" type="button" onClick={() => setOpen(true)}>
      {enabled ? (ru ? "Отключить" : "Turn off") : (ru ? "Подключить приложение" : "Set up authenticator")}
    </button>}
    {open && <form className={styles.inset} onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      if (enabled) disable.mutate(data);
      else if (start.data) confirm.mutate({ token: start.data.enrollment, code: String(data.get("code")) });
      else start.mutate(String(data.get("password")));
    }}>
      {start.data ? <>
        <p>{ru ? "Отсканируйте QR-код в приложении или введите ключ вручную." : "Scan the QR code in your app or enter the key manually."}</p>
        <div className={styles.qr}><QRCodeCanvas value={start.data.uri} size={158} marginSize={2} /><code>{start.data.secret}</code></div>
      </> : <label>{ru ? "Текущий пароль" : "Current password"}<input name="password" required type="password" autoComplete="current-password" className="field px-3" /></label>}
      {(enabled || start.data) && <label>{ru ? "Код подтверждения" : "Verification code"}
        <input name="code" className="field px-3" autoComplete="one-time-code" inputMode={enabled ? "text" : "numeric"} required maxLength={enabled ? 32 : 6} pattern={enabled ? undefined : "[0-9]{6}"} />
      </label>}
      <div className={styles.controls}>
        <button className="quiet-button" type="button" disabled={pending} onClick={() => { start.reset(); confirm.reset(); disable.reset(); setOpen(false); }}>{ru ? "Отмена" : "Cancel"}</button>
        <button className="signal-button" disabled={pending}>{enabled ? (ru ? "Отключить 2FA" : "Disable 2FA") : (ru ? "Продолжить" : "Continue")}</button>
      </div>
      {error && <p role="alert">{error.message}</p>}
    </form>}
  </div>;
}

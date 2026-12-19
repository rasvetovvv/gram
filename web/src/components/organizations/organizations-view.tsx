"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Buildings, Star } from "@/components/icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { UserAvatar } from "@/components/user-avatar";
import { useLocale } from "@/lib/i18n";
import { organizationsApi, type OrganizationDraft, type OrganizationMember } from "@/lib/organizations";
import { OrganizationGlyph } from "./organization-badge";
import styles from "./organizations.module.css";

type Confirmation = { title: string; description: string; label: string; paid?: boolean; run: () => Promise<unknown>; redirect?: boolean };
const emptyDraft: OrganizationDraft = { name: "", glyph_type: "LETTER", glyph: "G", glyph_svg: null, glyph_color: "AUTO", color_from: "#6c5ce7", color_to: "#a29bfe" };

export function OrganizationsView({ organizationId }: { organizationId?: string }) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const text = (a: string, b: string) => ru ? a : b;
  const qc = useQueryClient();
  const router = useRouter();
  const overview = useQuery({ queryKey: ["organizations"], queryFn: organizationsApi.overview });
  const id = organizationId ?? overview.data?.membership?.id;
  const card = useQuery({ queryKey: ["organization-card", id], queryFn: () => organizationsApi.card(id!), enabled: Boolean(id) });
  const members = useQuery({ queryKey: ["organization-members", id], queryFn: () => organizationsApi.members(id!), enabled: Boolean(id) });
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [memberName, setMemberName] = useState("");
  const [notice, setNotice] = useState(false);
  const action = useMutation({
    mutationFn: async (run: () => Promise<unknown>) => { setNotice(false); return run(); },
    onSuccess: async () => {
      setConfirmation(null);
      setNotice(true);
      await Promise.all(["organizations", "organization-card", "organization-members", "profile-organization", "me", "profile", "stars", "stars-wallet", "star-transactions"].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    }
  });
  const mine = members.data?.find((m) => m.is_viewer);
  const creator = Boolean(mine?.is_creator);
  const canEdit = Boolean(mine?.is_owner);
  const ownersCount = members.data?.filter((m) => m.is_owner).length ?? 0;
  const org = card.data?.organization;
  const count = card.data?.members_count ?? 0;
  const memberLabel = ru ? ({ one: "участник", few: "участника", many: "участников", other: "участника", zero: "участников", two: "участника" }[new Intl.PluralRules("ru").select(count)]) : count === 1 ? "member" : "members";
  function ask(value: Confirmation) { action.reset(); setConfirmation(value); }
  async function submit(draft: OrganizationDraft) {
    if (org) { action.mutate(() => organizationsApi.update(org.id, draft)); return; }
    if (!overview.data) return;
    ask({ title: text("Создать организацию?", "Create organization?"),
      description: text(`С вашего баланса спишется ${overview.data.price_stars} Stars. Значок «${draft.name}» появится в вашем профиле.`, `${overview.data.price_stars} Stars will be charged to your balance. The “${draft.name}” badge will appear on your profile.`),
      label: text(`Создать за ${overview.data.price_stars} Stars`, `Create for ${overview.data.price_stars} Stars`), paid: true,
      run: () => organizationsApi.create(draft) });
  }
  function memberAction(m: OrganizationMember, kind: "promote" | "demote" | "remove") {
    const price = overview.data?.owner_price_stars;
    if (kind === "promote" && price === undefined) return;
    const title = kind === "promote" ? text("Назначить совладельцем?", "Make co-owner?") : kind === "demote" ? text("Снять права совладельца?", "Remove co-owner rights?") : text("Исключить участника?", "Remove member?");
    const description = kind === "promote" ? text(`@${m.username} сможет менять оформление и управлять участниками. С вашего баланса спишется ${price} Stars.`, `@${m.username} will be able to edit the badge and manage members. ${price} Stars will be charged to your balance.`)
      : kind === "demote" ? text(`@${m.username} останется участником организации без прав владельца.`, `@${m.username} will remain a member without owner rights.`)
      : text(`Значок организации исчезнет из профиля @${m.username}.`, `The organization badge will be removed from @${m.username}’s profile.`);
    ask({ title, description, label: kind === "promote" ? text(`Назначить за ${price} Stars`, `Assign for ${price} Stars`) : kind === "demote" ? text("Снять права", "Remove rights") : text("Исключить", "Remove"), paid: kind === "promote",
      run: () => kind === "promote" ? organizationsApi.addOwner(id!, m.id) : kind === "demote" ? organizationsApi.removeOwner(id!, m.id) : organizationsApi.removeMember(id!, m.id) });
  }
  const initialLoading = overview.isPending || (Boolean(id) && card.isPending);
  const loadError = overview.error ?? card.error;
  return <div className={styles.page}>
    <header className={styles.header}>
      <Link href="/settings" className="icon-button" aria-label={text("К настройкам", "Back to settings")}><ArrowLeft size={22} /></Link>
      <div><h1>{text("Организации", "Organizations")}</h1><p>{text("Общий значок для вашей команды", "A shared badge for your team")}</p></div>
    </header>
    {initialLoading ? <p role="status">{text("Загружаем организацию…", "Loading organization…")}</p> : loadError ? <div role="alert" className={styles.error}><p>{loadError.message}</p><button className="quiet-button" onClick={() => { void overview.refetch(); if (id) void card.refetch(); }}>{text("Повторить", "Retry")}</button></div> : <>
      {org ? <>
        <section className={styles.identity} aria-label={text("Карточка организации", "Organization card")}>
          <OrganizationGlyph badge={org} size={64} /><div><h2>{org.name}</h2><p>{count} {memberLabel}{mine ? ` · ${creator ? text("Вы создатель", "You are the creator") : canEdit ? text("Вы совладелец", "You are a co-owner") : text("Вы участник", "You are a member")}` : ""}</p>
          {card.data?.owner && <Link href={`/u/${card.data.owner.username}`}>{text("Создатель", "Creator")}: @{card.data.owner.username}</Link>}</div>
        </section>
        {canEdit && <OrganizationEditor key={org.id} initial={org} pending={action.isPending} onSubmit={submit} ru={ru} />}
        <section className={styles.section} aria-labelledby="organization-members-heading">
          <h2 id="organization-members-heading">{text("Участники", "Members")}</h2>
          {canEdit && <form className={styles.addMember} onSubmit={(e) => { e.preventDefault(); const username = memberName.trim(); if (username) action.mutate(async () => { const result = await organizationsApi.addMember(id!, username); setMemberName(""); return result; }); }}>
            <label htmlFor="organization-member">{text("Добавить по нику", "Add by username")}</label>
            <div><input id="organization-member" className="field" value={memberName} onChange={(e) => setMemberName(e.target.value)} maxLength={64} placeholder="@username" required disabled={action.isPending} autoCapitalize="none" autoCorrect="off" />
            <button type="submit" className="signal-button" disabled={action.isPending || !memberName.trim() || !members.data || members.data.length >= (overview.data?.member_limit ?? 0)}>{text("Добавить", "Add")}</button></div>
            <small>{text("Один аккаунт может состоять только в одной организации.", "An account can belong to one organization at a time.")} {overview.data?.member_limit ? text(`До ${overview.data.member_limit} участников.`, `Up to ${overview.data.member_limit} members.`) : ""}</small>
          </form>}
          {members.isPending && <p role="status">{text("Загружаем участников…", "Loading members…")}</p>}
          {members.isError && <p role="alert">{members.error.message} <button type="button" className="quiet-button" onClick={() => void members.refetch()}>{text("Повторить", "Retry")}</button></p>}
          <ul className={styles.members}>{members.data?.map((m) => <li key={m.id}>
            <Link href={`/u/${m.username}`} className={styles.person}><UserAvatar name={m.display_name} src={m.avatar_url} size={42} /><span><strong>{m.display_name}</strong><small>@{m.username} · {m.is_creator ? text("Создатель", "Creator") : m.is_owner ? text("Совладелец", "Co-owner") : text("Участник", "Member")}</small></span></Link>
            <div className={styles.memberActions}>
              {creator && !m.is_owner && <button className="quiet-button" disabled={action.isPending || ownersCount >= (overview.data?.owner_limit ?? 0)} onClick={() => memberAction(m, "promote")}>{text("Назначить совладельцем", "Make co-owner")}</button>}
              {m.is_owner && !m.is_creator && (creator || m.is_viewer) && <button className="quiet-button" disabled={action.isPending} onClick={() => memberAction(m, "demote")}>{text("Снять права", "Remove rights")}</button>}
              {canEdit && !m.is_creator && !m.is_viewer && (!m.is_owner || creator) && <button className={styles.dangerButton} disabled={action.isPending} onClick={() => memberAction(m, "remove")}>{text("Исключить", "Remove")}</button>}
            </div>
          </li>)}</ul>
          {canEdit && overview.data && <p className={styles.hint}>{text(`До ${overview.data.owner_limit} владельцев, включая создателя. Назначение совладельца — ${overview.data.owner_price_stars} Stars.`, `Up to ${overview.data.owner_limit} owners, including the creator. Assigning a co-owner costs ${overview.data.owner_price_stars} Stars.`)}</p>}
        </section>
        {mine && <section className={styles.footer}>
          <button type="button" className={styles.dangerButton} disabled={action.isPending} onClick={() => ask({
            title: creator ? text("Удалить организацию?", "Delete organization?") : text("Выйти из организации?", "Leave organization?"),
            description: creator ? text("Организация и её значки в профилях всех участников будут удалены. Вернуть их нельзя.", "The organization and its badges will be removed from every member’s profile. This cannot be undone.") : text("Значок исчезнет из вашего профиля. Добавить вас обратно сможет владелец.", "The badge will disappear from your profile. An owner can add you back."),
            label: creator ? text("Удалить организацию", "Delete organization") : text("Выйти", "Leave"),
            run: () => creator ? organizationsApi.remove(id!) : organizationsApi.leave(), redirect: true
          })}>{creator ? text("Удалить организацию", "Delete organization") : text("Выйти из организации", "Leave organization")}</button>
        </section>}
        {!mine && overview.data?.membership && <Link href="/organizations" className="quiet-button">{text("Моя организация", "My organization")}</Link>}
      </> : !organizationId && overview.data && <>
        <div className={styles.intro}><Buildings size={28} /><p>{text("Создайте организацию, добавьте команду и выберите значок, который появится в профиле каждого участника.", "Create an organization, add your team and choose a badge to display on each member’s profile.")}</p></div>
        <OrganizationEditor initial={emptyDraft} creating price={overview.data.price_stars} pending={action.isPending} onSubmit={submit} ru={ru} />
      </>}
    </>}
    {action.isPending && <p role="status">{text("Сохраняем изменения…", "Saving changes…")}</p>}
    {notice && <p role="status" className={styles.notice}>{text("Изменения сохранены", "Changes saved")}</p>}
    {action.error && !confirmation && <p role="alert" className={styles.error}>{action.error.message}</p>}
    <ConfirmDialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open && !action.isPending) { setConfirmation(null); action.reset(); } }} title={confirmation?.title ?? ""} description={confirmation?.description ?? ""} confirmLabel={confirmation?.label ?? ""} cancelLabel={text("Отмена", "Cancel")} tone={confirmation?.paid ? "primary" : "danger"} pending={action.isPending} error={action.error?.message} onConfirm={() => {
      if (!confirmation || action.isPending) return;
      const current = confirmation;
      action.mutate(current.run, { onSuccess: () => { if (current.redirect) router.replace("/organizations"); } });
    }} />
  </div>;
}

function OrganizationEditor({ initial, creating, price, pending, onSubmit, ru }: { initial: OrganizationDraft; creating?: boolean; price?: number; pending: boolean; onSubmit: (draft: OrganizationDraft) => void; ru: boolean }) {
  const [draft, setDraft] = useState<OrganizationDraft>({ ...initial });
  const [fileError, setFileError] = useState("");
  const text = (a: string, b: string) => ru ? a : b;
  function field<K extends keyof OrganizationDraft>(key: K, value: OrganizationDraft[K]) { setDraft((d) => ({ ...d, [key]: value })); }
  function save(e: FormEvent) { e.preventDefault(); onSubmit({ ...draft, name: draft.name.trim(), glyph: draft.glyph_type === "SVG" ? null : draft.glyph?.trim() ?? "", glyph_svg: draft.glyph_type === "SVG" ? draft.glyph_svg : null }); }
  return <section className={styles.section} aria-labelledby="organization-editor-heading">
    <h2 id="organization-editor-heading">{creating ? text("Новая организация", "New organization") : text("Оформление значка", "Badge appearance")}</h2>
    <form onSubmit={save} className={styles.editor}>
      <fieldset disabled={pending}>
        <div className={styles.preview}><OrganizationGlyph badge={draft} size={52} /><strong>{draft.name.trim() || text("Название организации", "Organization name")}</strong><small>{text("Так значок выглядит в профиле", "Badge preview on a profile")}</small></div>
        <label>{text("Название", "Name")}<input className="field" value={draft.name} onChange={(e) => field("name", e.target.value)} minLength={2} maxLength={40} required /></label>
        <label>{text("Тип значка", "Badge type")}<select className="field" value={draft.glyph_type} onChange={(e) => { field("glyph_type", e.target.value as OrganizationDraft["glyph_type"]); setFileError(""); }}>
          <option value="LETTER">{text("Буквы", "Letters")}</option><option value="EMOJI">{text("Эмодзи", "Emoji")}</option><option value="SVG">SVG</option>
        </select></label>
        {draft.glyph_type === "SVG" ? <label>{text("SVG-файл до 4 КБ", "SVG file, up to 4 KB")}<input type="file" accept=".svg,image/svg+xml" onChange={async (e) => {
          const file = e.target.files?.[0]; if (!file) return;
          setFileError("");
          if (file.size > 4096) { setFileError(text("Выберите SVG до 4 КБ.", "Choose an SVG up to 4 KB.")); return; }
          try { const svg = await file.text(); if (!svg.trim().toLowerCase().startsWith("<svg")) throw new Error(); field("glyph_svg", svg.trim()); }
          catch { setFileError(text("Не удалось прочитать SVG. Выберите другой файл.", "Could not read the SVG. Choose another file.")); }
        }} /><small>{text("Простой рисунок без скриптов и внешних ссылок.", "A simple drawing without scripts or external links.")}</small></label>
        : <label>{draft.glyph_type === "LETTER" ? text("Одна или две буквы", "One or two letters") : text("Эмодзи", "Emoji")}<input className="field" value={draft.glyph ?? ""} onChange={(e) => field("glyph", e.target.value)} maxLength={draft.glyph_type === "LETTER" ? 2 : 16} required /></label>}
        <div className={styles.colors}><label>{text("Первый цвет", "First color")}<input type="color" value={draft.color_from} onChange={(e) => field("color_from", e.target.value)} /></label><label>{text("Второй цвет", "Second color")}<input type="color" value={draft.color_to} onChange={(e) => field("color_to", e.target.value)} /></label></div>
        <label>{text("Цвет символа", "Glyph color")}<select className="field" value={draft.glyph_color} onChange={(e) => field("glyph_color", e.target.value as OrganizationDraft["glyph_color"])}><option value="AUTO">{text("Автоматически", "Automatic")}</option><option value="WHITE">{text("Белый", "White")}</option><option value="BLACK">{text("Чёрный", "Black")}</option></select></label>
      </fieldset>
      {fileError && <p className={styles.error} role="alert">{fileError}</p>}
      <button type="submit" className="signal-button" disabled={pending || Boolean(fileError) || (draft.glyph_type === "SVG" && !draft.glyph_svg)}>{creating ? <><Star size={17} />{text(`Создать за ${price} Stars`, `Create for ${price} Stars`)}</> : text("Сохранить оформление", "Save appearance")}</button>
    </form>
  </section>;
}

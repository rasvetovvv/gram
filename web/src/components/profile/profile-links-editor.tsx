"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, X } from "@/components/icons";
import { useLocale } from "@/lib/i18n";
import { linkService } from "@/lib/profile-links";

export const FREE_PROFILE_LINKS = 6;
export const PREMIUM_PROFILE_LINKS = 12;
export const MAX_EXTRA_TAGS = 10;

type ProfileLink = { url: string; title: string };

/**
 * «Ссылки»: a list of address + caption rows. The icon is picked from the address as the owner
 * types, so there is nothing to choose. Six for everyone, twelve with Premium.
 */
export function LinksEditor({
  value,
  onChange,
  premium,
}: {
  value: ProfileLink[];
  onChange: (next: ProfileLink[]) => void;
  premium: boolean;
}) {
  const { t } = useLocale();
  const limit = premium ? PREMIUM_PROFILE_LINKS : FREE_PROFILE_LINKS;
  const set = (index: number, patch: Partial<ProfileLink>) =>
    onChange(value.map((link, at) => (at === index ? { ...link, ...patch } : link)));

  return (
    <div className="grid gap-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[0.98rem] font-extrabold">{t("Links")}</span>
        <span className="text-[0.8rem] text-[var(--muted)]">
          {value.length} {t("of")} {limit}
        </span>
      </span>
      <span className="text-[0.82rem] leading-5 text-[var(--muted)]">
        {t("The icon is picked from the address — Telegram, GitHub, YouTube and others.")}
      </span>
      {value.map((link, index) => {
        const service = linkService(link.url.includes("://") ? link.url : `https://${link.url}`);
        const Icon = service.icon;
        return (
          <div key={index} className="profile-link-row">
            <span className="profile-link-row__icon" style={{ color: service.color }} aria-hidden>
              <Icon size={18} weight="fill" />
            </span>
            <input
              className="field min-w-0 px-3"
              placeholder="https://"
              value={link.url}
              maxLength={500}
              aria-label={t("Address")}
              onChange={(event) => set(index, { url: event.target.value })}
            />
            <input
              className="field min-w-0 px-3"
              placeholder={t("Caption")}
              value={link.title}
              maxLength={40}
              aria-label={t("Caption")}
              onChange={(event) => set(index, { title: event.target.value })}
            />
            <button
              type="button"
              className="profile-link-row__remove"
              aria-label={t("Remove link")}
              onClick={() => onChange(value.filter((_, at) => at !== index))}
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
      {value.length < limit ? (
        <button
          type="button"
          className="profile-link-add"
          onClick={() => onChange([...value, { url: "", title: "" }])}
        >
          <Plus size={16} />
          {t("Add link")}
        </button>
      ) : premium ? null : (
        <span className="text-[0.8rem] text-[var(--muted)]">
          {t("Up to 12 links with")}{" "}
          <Link href="/premium" className="font-semibold text-[var(--link)]">
            GRAM Premium
          </Link>
        </span>
      )}
    </div>
  );
}

/** Lower-case, without the # or @ people type out of habit — what the server stores too. */
function cleanTag(raw: string) {
  return raw.trim().replace(/^[#@]+/, "").toLowerCase().replace(/[^a-zа-яё0-9_]/g, "").slice(0, 24);
}

/** «Доп. теги»: words to be found by, typed and confirmed with Enter or a comma. */
export function TagsEditor({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState("");
  const commit = () => {
    const tag = cleanTag(draft);
    setDraft("");
    if (!tag || value.includes(tag) || value.length >= MAX_EXTRA_TAGS) return;
    onChange([...value, tag]);
  };

  return (
    <div className="grid gap-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[0.98rem] font-extrabold">{t("Extra tags")}</span>
        <span className="text-[0.8rem] text-[var(--muted)]">
          {value.length} {t("of")} {MAX_EXTRA_TAGS}
        </span>
      </span>
      <span className="text-[0.82rem] leading-5 text-[var(--muted)]">
        {t("Words people can find you by. Shown on your profile as #tags.")}
      </span>
      <div className="profile-tags-field">
        {value.map((tag) => (
          <span key={tag} className="profile-tag-chip">
            #{tag}
            <button
              type="button"
              aria-label={`${t("Remove")} #${tag}`}
              onClick={() => onChange(value.filter((item) => item !== tag))}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        {value.length < MAX_EXTRA_TAGS ? (
          <input
            className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-[0.92rem] outline-none"
            placeholder={value.length ? "" : t("anime, code, music")}
            value={draft}
            maxLength={30}
            aria-label={t("Extra tags")}
            onChange={(event) => {
              // A space or comma ends a tag — also when a whole list is pasted at once.
              const parts = event.target.value.split(/[\s,]+/);
              const rest = parts.pop() ?? "";
              const added = parts.map(cleanTag).filter(Boolean);
              if (added.length) {
                const merged = [...new Set([...value, ...added])].slice(0, MAX_EXTRA_TAGS);
                onChange(merged);
              }
              setDraft(rest);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              } else if (event.key === "Backspace" && !draft && value.length) {
                onChange(value.slice(0, -1));
              }
            }}
            onBlur={commit}
          />
        ) : null}
      </div>
    </div>
  );
}

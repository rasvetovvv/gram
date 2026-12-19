"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useLocale } from "@/lib/i18n";
import { organizationsApi, type OrganizationDraft } from "@/lib/organizations";
import styles from "./organizations.module.css";

function color(value: string) { return /^#[a-f\d]{6}$/i.test(value) ? value : "#6c5ce7"; }
function luminance(value: string) {
  const c = color(value).slice(1).match(/../g)!.map((v) => parseInt(v, 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
export function OrganizationGlyph({ badge, size = 40 }: { badge: OrganizationDraft; size?: number }) {
  const light = [luminance(badge.color_from), luminance(badge.color_to)];
  const auto = Math.min(...light.map((v) => 1.05 / (v + .05))) >= Math.min(...light.map((v) => (v + .05) / .05)) ? "#fff" : "#000";
  return <span className={styles.glyph} aria-hidden="true" style={{ width: size, height: size, fontSize: size * .45,
    background: `linear-gradient(135deg, ${color(badge.color_from)}, ${color(badge.color_to)})`,
    color: badge.glyph_color === "WHITE" ? "#fff" : badge.glyph_color === "BLACK" ? "#000" : auto }}>
    {badge.glyph_type === "SVG" && badge.glyph_svg
      // An image document cannot execute the uploaded SVG as page markup.
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(badge.glyph_svg)}`} alt="" width={size * .65} height={size * .65} />
      : badge.glyph}
  </span>;
}

export function ProfileOrganization({ username }: { username: string }) {
  const { locale } = useLocale();
  const query = useQuery({ queryKey: ["profile-organization", username], queryFn: () => organizationsApi.profile(username) });
  if (query.isPending) return <p className={styles.profileStatus} role="status">{locale === "ru" ? "Загружаем организацию…" : "Loading organization…"}</p>;
  if (query.isError) return <div className={styles.profileStatus} role="alert">{locale === "ru" ? "Не удалось загрузить организацию." : "Could not load organization."} <button type="button" className="quiet-button" onClick={() => void query.refetch()}>{locale === "ru" ? "Повторить" : "Retry"}</button></div>;
  if (!query.data) return null;
  return <Link className={styles.profileBadge} href={`/organizations/${query.data.id}`}>
    <OrganizationGlyph badge={query.data} size={28} /><strong>{query.data.name}</strong>
    <span>{locale === "ru" ? "Организация" : "Organization"}</span>
  </Link>;
}

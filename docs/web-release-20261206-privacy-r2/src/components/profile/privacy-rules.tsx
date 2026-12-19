"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { PrivacyAudience, PrivacyRule, PrivacyRuleKey, User } from "@/lib/types";
import { UserAvatar } from "../user-avatar";
import { useToast } from "../ui/toast";

/**
 * «Who sees what»: the privacy rules the GRAM app has, on the website too. Photo, bio and the
 * gift showcase get an audience of their own; every rule gets people who always or never may,
 * on top of its audience. Online status, birthday and messages keep their audience in the
 * switches above (they also govern lists and chats), so here they only carry the exceptions.
 */
const RULES: { rule: PrivacyRuleKey; label: string; audience: boolean }[] = [
  { rule: "PROFILE_PHOTO", label: "Profile photo", audience: true },
  { rule: "BIO", label: "About me", audience: true },
  { rule: "GIFTS", label: "Gift showcase", audience: true },
  { rule: "LAST_SEEN", label: "Online status", audience: false },
  { rule: "BIRTHDAY", label: "Birthday", audience: false },
  { rule: "MESSAGES", label: "Messages", audience: false }
];

const AUDIENCES: { value: PrivacyAudience; title: string }[] = [
  { value: "everyone", title: "Everyone" },
  { value: "following", title: "People I follow" },
  { value: "nobody", title: "Nobody" }
];

type Change = { rule: PrivacyRuleKey; audience: PrivacyAudience; allow: User[]; deny: User[] };

export function PrivacyRules() {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["my-privacy"], queryFn: api.myPrivacy });
  const [open, setOpen] = useState<PrivacyRuleKey | null>(null);
  const save = useMutation({
    mutationFn: ({ rule, audience, allow, deny }: Change) =>
      api.updatePrivacyRule(rule, {
        audience,
        allow_ids: allow.map((person) => person.id),
        deny_ids: deny.map((person) => person.id)
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-privacy"] }),
        queryClient.invalidateQueries({ queryKey: ["my-settings"] }),
        queryClient.invalidateQueries({ queryKey: ["profile"] })
      ]),
    onError: (error: Error) =>
      notify("Setting didn't save", { variant: "error", detail: error.message })
  });
  const rules = new Map<PrivacyRuleKey, PrivacyRule>((query.data?.rules ?? []).map((rule) => [rule.rule, rule]));

  return (
    <div className="grid gap-1.5 rounded-[16px] bg-[var(--surface-raised)] p-3">
      <span className="text-[0.95rem] font-bold">{t("Who sees what")}</span>
      <span className="text-[0.8rem] leading-5 text-[var(--muted)]">
        {t("Choose who sees each part of your profile, and add people who always or never may — whatever the choice says.")}
      </span>
      {query.isLoading ? (
        <span className="block h-24 animate-pulse rounded-[12px] bg-white/[0.05]" />
      ) : query.isError ? (
        <span className="text-[0.8rem] text-[var(--danger)]">{t("Couldn't load the list.")}</span>
      ) : (
        <ul className="m-0 grid list-none gap-1 p-0">
          {RULES.map(({ rule, label, audience }) => {
            const current = rules.get(rule) ?? { rule, audience: "everyone", allow: [], deny: [] };
            const expanded = open === rule;
            const change = (patch: Partial<Change>) =>
              save.mutate({ rule, audience: current.audience, allow: current.allow, deny: current.deny, ...patch });
            const exceptions = current.allow.length + current.deny.length;
            return (
              <li key={rule} className="rounded-[13px] bg-white/[0.03] px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9rem] font-semibold">{t(label)}</span>
                    <span className="block text-[0.78rem] text-[var(--muted)]">
                      {t(AUDIENCES.find((option) => option.value === current.audience)?.title ?? "Everyone")}
                      {exceptions ? ` · ${t("exceptions")}: ${exceptions}` : ""}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    className="flex-none rounded-full bg-white/[0.07] px-3 py-1.5 text-[0.8rem] font-semibold hover:bg-white/[0.12]"
                    onClick={() => setOpen(expanded ? null : rule)}
                  >
                    {expanded ? t("Done") : t("Change")}
                  </button>
                </div>
                {expanded ? (
                  <div className="mt-2 grid gap-2">
                    {audience ? (
                      <div role="radiogroup" aria-label={t(label)} className="grid grid-cols-3 gap-1">
                        {AUDIENCES.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={current.audience === option.value}
                            disabled={save.isPending}
                            onClick={() => change({ audience: option.value })}
                            className={`rounded-[11px] px-2 py-1.5 text-[0.8rem] font-semibold transition-colors disabled:opacity-50 ${
                              current.audience === option.value
                                ? "bg-[var(--primary)] text-white"
                                : "bg-white/[0.05] hover:bg-white/[0.09]"
                            }`}
                          >
                            {t(option.title)}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <PeopleList
                      label={rule === "MESSAGES" ? "Always allow" : "Always show"}
                      people={current.allow}
                      disabled={save.isPending}
                      onChange={(allow) => change({ allow, deny: current.deny.filter((p) => !allow.some((a) => a.id === p.id)) })}
                    />
                    <PeopleList
                      label={rule === "MESSAGES" ? "Never allow" : "Never show"}
                      people={current.deny}
                      disabled={save.isPending}
                      onChange={(deny) => change({ deny, allow: current.allow.filter((p) => !deny.some((d) => d.id === p.id)) })}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** People on one exception list: added by @username, each with a way off the list. */
function PeopleList({
  label,
  people,
  disabled,
  onChange
}: {
  label: string;
  people: User[];
  disabled?: boolean;
  onChange: (next: User[]) => void;
}) {
  const { t } = useLocale();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const add = async () => {
    const username = name.trim().replace(/^@/, "");
    if (!username) return;
    setLooking(true);
    setProblem(null);
    try {
      const person = await api.profile(username);
      if (!people.some((existing) => existing.id === person.id)) onChange([...people, person]);
      setName("");
    } catch {
      setProblem(t("No one with that username."));
    } finally {
      setLooking(false);
    }
  };
  return (
    <div className="grid gap-1">
      <span className="text-[0.8rem] font-semibold text-[var(--muted)]">{t(label)}</span>
      {people.length ? (
        <ul className="m-0 grid list-none gap-1 p-0">
          {people.map((person) => (
            <li key={person.id} className="flex items-center gap-2.5">
              <UserAvatar src={person.avatar_url} name={person.display_name} size={28} />
              <span className="min-w-0 flex-1 truncate text-[0.85rem]">@{person.username}</span>
              <button
                type="button"
                disabled={disabled}
                className="flex-none rounded-full px-2 py-1 text-[0.75rem] text-[var(--muted)] hover:bg-white/[0.08] disabled:opacity-50"
                onClick={() => onChange(people.filter((existing) => existing.id !== person.id))}
                aria-label={`${t("Remove")} @${person.username}`}
              >
                {t("Remove")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="@username"
          aria-label={`${t(label)}: ${t("add by username")}`}
          className="min-w-0 flex-1 rounded-[10px] bg-white/[0.05] px-2.5 py-1.5 text-[0.85rem] outline-none focus:bg-white/[0.08]"
        />
        <button
          type="submit"
          disabled={disabled || looking || !name.trim()}
          className="flex-none rounded-[10px] bg-white/[0.08] px-3 text-[0.8rem] font-semibold hover:bg-white/[0.12] disabled:opacity-50"
        >
          {t("Add")}
        </button>
      </form>
      {problem ? <span className="text-[0.75rem] text-[var(--danger)]">{problem}</span> : null}
    </div>
  );
}

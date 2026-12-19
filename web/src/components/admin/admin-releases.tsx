"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import type { GiftReleaseCreateInput } from "@/lib/types";

const STATUS: Record<string, string> = {
  scheduled: "Scheduled",
  active: "Running",
  finished: "Finished",
  cancelled: "Cancelled"
};

/** A local `datetime-local` value an hour from now, rounded to the minute. */
function inAnHour() {
  const date = new Date(Date.now() + 3_600_000);
  date.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Round releases: staff open one for a catalogue design and can stop it, which returns every
 * bid still in play. Everything else — rounds, winners, refunds — runs on its own.
 */
export function AdminReleasesPanel() {
  const queryClient = useQueryClient();
  const releases = useQuery({ queryKey: ["admin-gift-releases"], queryFn: api.adminGiftReleases });
  const designs = useQuery({ queryKey: ["gift-catalog", "all", null, "", "position"], queryFn: () => api.giftCatalog({ scope: "all" }) });
  const [form, setForm] = useState({
    model_slug: "",
    title: "",
    description: "",
    total_gifts: "1",
    rounds: "1",
    round_minutes: "1440",
    extension_seconds: "300",
    min_bid: "1000",
    starts_at: inAnHour()
  });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }))
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-gift-releases"] }),
      queryClient.invalidateQueries({ queryKey: ["gift-releases"] })
    ]);
  const create = useMutation({
    mutationFn: () => {
      const input: GiftReleaseCreateInput = {
        model_slug: form.model_slug,
        title: form.title.trim() || undefined,
        description: form.description.trim(),
        total_gifts: Number(form.total_gifts),
        rounds: Number(form.rounds),
        round_minutes: Number(form.round_minutes),
        extension_seconds: Number(form.extension_seconds),
        min_bid: Number(form.min_bid),
        starts_at: new Date(form.starts_at).toISOString()
      };
      return api.adminCreateGiftRelease(input);
    },
    onSuccess: refresh
  });
  const cancel = useMutation({ mutationFn: (id: string) => api.adminCancelGiftRelease(id), onSuccess: refresh });
  const input = "field px-3";

  return (
    <div className="grid gap-4 p-4">
      <section className="grid gap-3 rounded-[18px] bg-[var(--surface-raised)] p-4">
        <h2 className="m-0 text-[17px] font-extrabold">New round release</h2>
        <p className="m-0 text-[13px] text-[var(--muted)]">
          New gifts of one design, sold over rounds to the best bids. Bids carry over between rounds; whoever never wins is refunded in full.
        </p>
        <label className="grid gap-1 text-[13px] font-bold">
          Design
          <select className={input} {...field("model_slug")}>
            <option value="">Choose a design…</option>
            {(designs.data ?? []).map((design) => (
              <option key={design.slug} value={design.slug}>
                {design.name} · {design.remaining ?? "?"} left of {design.edition_size}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-[13px] font-bold">Title (optional)<input className={input} maxLength={100} {...field("title")} /></label>
          <label className="grid gap-1 text-[13px] font-bold">Starts<input className={input} type="datetime-local" {...field("starts_at")} /></label>
          <label className="grid gap-1 text-[13px] font-bold">Gifts in total<input className={input} type="number" min={1} {...field("total_gifts")} /></label>
          <label className="grid gap-1 text-[13px] font-bold">Rounds<input className={input} type="number" min={1} {...field("rounds")} /></label>
          <label className="grid gap-1 text-[13px] font-bold">Round length, minutes<input className={input} type="number" min={1} {...field("round_minutes")} /></label>
          <label className="grid gap-1 text-[13px] font-bold">Late-bid extension, seconds<input className={input} type="number" min={0} {...field("extension_seconds")} /></label>
          <label className="grid gap-1 text-[13px] font-bold">Minimum bid, ★<input className={input} type="number" min={1} {...field("min_bid")} /></label>
        </div>
        <label className="grid gap-1 text-[13px] font-bold">
          Description
          <textarea className={`${input} min-h-[64px] py-2`} maxLength={300} placeholder="One for all of GRAM. We will never mint it again." {...field("description")} />
        </label>
        <button type="button" className="signal-button" disabled={!form.model_slug || create.isPending} onClick={() => create.mutate()}>
          {create.isPending ? "Opening…" : "Open the release"}
        </button>
        {create.error ? <p className="m-0 text-[13px] text-[var(--danger)]">{create.error.message}</p> : null}
      </section>

      <section className="grid gap-2">
        <h2 className="m-0 text-[15px] font-extrabold">Releases</h2>
        {(releases.data ?? []).map((release) => (
          <div key={release.id} className="flex items-center gap-3 rounded-[14px] bg-[var(--surface-raised)] p-3">
            <span className="min-w-0 flex-1">
              <Link href={`/gift/release/${release.id}`} className="block truncate font-bold text-[var(--link)]">{release.title}</Link>
              <span className="block text-[12.5px] text-[var(--muted)]">
                {STATUS[release.status]} · round {Math.max(release.current_round, 1)}/{release.rounds} · {release.gifts_left}/{release.total_gifts} left · {release.bids_count} bids
              </span>
            </span>
            {release.status === "scheduled" || release.status === "active" ? (
              <button
                type="button"
                className="quiet-button"
                disabled={cancel.isPending}
                onClick={() => {
                  if (window.confirm(`Stop «${release.title}»? Every bid still in play is refunded.`)) cancel.mutate(release.id);
                }}
              >
                Stop
              </button>
            ) : null}
          </div>
        ))}
        {releases.data?.length === 0 ? <p className="m-0 text-[13px] text-[var(--muted)]">No releases yet.</p> : null}
        {cancel.error ? <p className="m-0 text-[13px] text-[var(--danger)]">{cancel.error.message}</p> : null}
      </section>
    </div>
  );
}

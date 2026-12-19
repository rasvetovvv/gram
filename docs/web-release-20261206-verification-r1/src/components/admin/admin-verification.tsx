"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { API_URL, api } from "@/lib/api";
import type { VerificationReviewItem, VerificationTier } from "@/lib/types";
import { relativeTime } from "@/lib/utils";
import { UserAvatar } from "../user-avatar";
import { useToast } from "../ui/toast";

const TIERS: { value: VerificationTier | ""; label: string }[] = [
  { value: "", label: "Verified (no tier)" },
  { value: "official", label: "Official" },
  { value: "creator", label: "Creator" },
  { value: "signal", label: "Signal" },
  { value: "founder", label: "Founder" }
];

/** Verification requests from the website and the GRAM app: watch the video, then decide. */
export function AdminVerificationPanel() {
  const requests = useQuery({
    queryKey: ["admin-verification"],
    queryFn: () => api.adminVerificationRequests("pending")
  });
  const items = requests.data ?? [];
  return (
    <div className="grid gap-3 p-4">
      <p className="m-0 text-[13px] leading-5 text-[var(--muted)]">
        Each request is a selfie video. Approving makes the account verified (with the tier, if
        chosen) on the website and in the app; declining keeps a note the person sees.
      </p>
      {requests.isLoading ? (
        <div className="skeleton h-40 rounded-[18px]" />
      ) : requests.isError ? (
        <p className="m-0 text-[13px] text-[var(--danger)]">Couldn&apos;t load the requests.</p>
      ) : items.length === 0 ? (
        <p className="m-0 text-[13px] text-[var(--muted)]">No requests waiting.</p>
      ) : (
        items.map((item) => <VerificationCard key={item.id} item={item} />)
      )}
    </div>
  );
}

function VerificationCard({ item }: { item: VerificationReviewItem }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [tier, setTier] = useState<VerificationTier | "">("");
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (approve: boolean) =>
      api.adminDecideVerification(item.id, { approve, tier: approve && tier ? tier : null, note: note.trim() || undefined }),
    onSuccess: (_result, approve) => {
      notify(approve ? "Verified" : "Declined");
      void queryClient.invalidateQueries({ queryKey: ["admin-verification"] });
    },
    onError: (error: Error) => notify("Couldn't save the decision", { variant: "error", detail: error.message })
  });
  return (
    <article className="grid gap-3 rounded-[18px] bg-[var(--surface-raised)] p-3">
      <header className="flex items-center gap-3">
        <UserAvatar src={item.user.avatar_url} name={item.user.display_name} size={40} />
        <span className="min-w-0 flex-1">
          <Link href={`/u/${item.user.username}`} className="block truncate text-[15px] font-semibold">
            {item.user.display_name}
          </Link>
          <span className="block text-[12px] text-[var(--muted)]">
            @{item.user.username} · {relativeTime(item.created_at)}
          </span>
        </span>
      </header>
      <video
        src={`${API_URL}${item.video}`}
        controls
        playsInline
        preload="metadata"
        className="max-h-[360px] w-full rounded-[14px] bg-black"
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={tier}
          onChange={(event) => setTier(event.target.value as VerificationTier | "")}
          aria-label="Tier"
          className="min-h-9 rounded-[12px] border-0 bg-white/[0.06] px-3 text-[13px]"
        >
          {TIERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={300}
          placeholder="Note for the person (optional)"
          aria-label="Note"
          className="min-h-9 min-w-0 flex-1 rounded-[12px] border-0 bg-white/[0.06] px-3 text-[13px] outline-none"
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => decide.mutate(true)}
          className="min-h-9 rounded-full bg-[var(--primary)] px-4 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          Approve
        </button>
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => decide.mutate(false)}
          className="min-h-9 rounded-full bg-white/[0.08] px-4 text-[13px] font-semibold disabled:opacity-50"
        >
          Decline
        </button>
      </div>
    </article>
  );
}

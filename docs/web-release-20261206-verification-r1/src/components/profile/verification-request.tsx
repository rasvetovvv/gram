"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { VerifiedMark } from "../verified-mark";
import { useToast } from "../ui/toast";

/**
 * «Verification»: ask for the blue mark with a short selfie video, the same request the GRAM app
 * sends. Administrators watch it and decide; the answer shows here and in the app.
 */
export function VerificationRequestCard() {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["my-verification"], queryFn: api.myVerification });
  const [video, setVideo] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const send = useMutation({
    mutationFn: (file: File) => api.requestVerification(file),
    onSuccess: (next) => {
      queryClient.setQueryData(["my-verification"], next);
      setVideo(null);
      setConsent(false);
    },
    onError: (error: Error) => notify("Request didn't send", { variant: "error", detail: error.message })
  });
  const request = state.data?.request ?? null;

  return (
    <div className="grid gap-1.5 rounded-[16px] bg-[var(--surface-raised)] p-3">
      <span className="flex items-center gap-2 text-[0.95rem] font-bold">
        <VerifiedMark size={16} />
        {t("Verification")}
      </span>
      {state.isLoading ? (
        <span className="block h-10 animate-pulse rounded-[12px] bg-white/[0.05]" />
      ) : state.data?.verified ? (
        <span className="text-[0.8rem] leading-5 text-[var(--muted)]">{t("Your account is verified.")}</span>
      ) : request?.status === "pending" ? (
        <span className="text-[0.8rem] leading-5 text-[var(--muted)]">
          {t("Your request is under review. We'll show the answer here and in the app.")}
        </span>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (video && consent) send.mutate(video);
          }}
        >
          {request?.status === "rejected" ? (
            <span className="text-[0.8rem] leading-5 text-[var(--danger)]">
              {t("The last request was declined.")}
              {request.note ? ` ${request.note}` : ""}
            </span>
          ) : null}
          <span className="text-[0.8rem] leading-5 text-[var(--muted)]">
            {t("Record a short selfie video saying your username. Only GRAM administrators see it.")}
          </span>
          <input
            type="file"
            accept="video/mp4,video/webm"
            aria-label={t("Selfie video")}
            onChange={(event) => setVideo(event.target.files?.[0] ?? null)}
            className="text-[0.8rem] file:mr-3 file:rounded-full file:border-0 file:bg-white/[0.08] file:px-3 file:py-1.5 file:text-[0.8rem] file:font-semibold file:text-[var(--ink)]"
          />
          <label className="flex items-start gap-2 text-[0.8rem] leading-5">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1" />
            <span>{t("I agree that GRAM administrators review this video to verify my account.")}</span>
          </label>
          <button
            type="submit"
            disabled={!video || !consent || send.isPending}
            className="justify-self-start rounded-full bg-[var(--primary)] px-4 py-2 text-[0.85rem] font-semibold text-white disabled:opacity-50"
          >
            {send.isPending ? t("Sending…") : t("Send request")}
          </button>
        </form>
      )}
    </div>
  );
}

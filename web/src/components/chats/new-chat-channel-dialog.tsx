"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, Globe, LockKeyhole, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Chat } from "@/lib/types";
import { ChatSetupDialog } from "../ui/chat-setup-dialog";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";

export const channelHandlePattern = /^[a-z][a-z0-9_]{4,31}$/;

export function NewChatChannelDialog({ onClose, onCreated }: {
  onClose: () => void;
  onCreated: (chat: Chat) => void;
}) {
  const { t } = useLocale();
  const { notify } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"details" | "access">("details");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<{ file: File; url: string }>();
  const [isPublic, setIsPublic] = useState(false);
  const [handle, setHandle] = useState("");
  const [checked, setChecked] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setChecked(handle), 300);
    return () => window.clearTimeout(timer);
  }, [handle]);

  useEffect(() => () => {
    if (image) URL.revokeObjectURL(image.url);
  }, [image]);

  const availability = useQuery({
    queryKey: ["chat-channel-handle", checked],
    queryFn: () => api.chatChannelHandleAvailable(checked),
    enabled: isPublic && channelHandlePattern.test(checked),
    retry: false
  });
  const addressIsFree = handle === checked && availability.data?.available === true;

  const create = useMutation({
    mutationFn: async () => {
      const channel = await api.createChatChannel({
        title: title.trim(), description, is_public: isPublic, handle: isPublic ? handle : null
      });
      if (!image) return channel;
      try {
        return await api.uploadChatChannelAvatar(channel.id, image.file);
      } catch {
        notify(t("Channel created. You can try uploading its picture again in settings."), { variant: "error" });
        return channel;
      }
    },
    onSuccess: onCreated
  });

  const details = step === "details";
  const heading = t(details ? "New channel" : "Channel type");
  const ready = Boolean(title.trim()) && !create.isPending && (details || !isPublic || addressIsFree);

  function back() {
    if (create.isPending) return;
    if (details) onClose();
    else {
      create.reset();
      setStep("details");
    }
  }

  return (
    <ChatSetupDialog open onClose={back} title={heading}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        if (details) setStep("access");
        else create.mutate();
      }}>
        <div className="flex flex-none items-center gap-2 border-b border-[var(--sheet-line)] px-2 py-3">
          <button type="button" className="icon-button" onClick={back} disabled={create.isPending}
            aria-label={t(details ? "Close" : "Back")}>
            {details ? <X size={21} /> : <ArrowLeft size={21} />}
          </button>
          <h2 className="m-0 min-w-0 flex-1 text-[18px] font-semibold">{heading}</h2>
          <button type="submit" className="h-9 shrink-0 rounded-full bg-[var(--primary)] px-3 text-sm font-semibold text-white disabled:opacity-45" disabled={!ready}>
            {t(details ? "Next" : create.isPending ? "Creating…" : "Create")}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5">
          {details ? (
            <div className="grid gap-5">
              <div className="flex items-center gap-4">
                <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) setImage({ file, url: URL.createObjectURL(file) });
                  }} />
                <button type="button" onClick={() => fileInput.current?.click()} aria-label={t("Channel picture")}
                  className="grid size-16 flex-none place-items-center overflow-hidden rounded-full bg-[var(--surface-raised)] text-[var(--ink)]">
                  {image ? <UserAvatar src={image.url} name={title || t("Channel name")} size={64} /> : <Camera size={27} />}
                </button>
                <label className="grid min-w-0 flex-1 gap-1 text-sm text-[var(--muted)]">
                  {t("Channel title")}
                  <input data-setup-autofocus value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)}
                    className="min-w-0 border-b border-[var(--sheet-line)] bg-transparent py-2 text-base text-[var(--ink)]" />
                </label>
              </div>
              <label className="grid gap-2 text-sm text-[var(--muted)]">
                {t("Description (optional)")}
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} maxLength={500}
                  className="w-full resize-y rounded-xl border border-[var(--sheet-line)] bg-[var(--surface-raised)] p-3 text-base text-[var(--ink)]" />
              </label>
            </div>
          ) : (
            <>
              <fieldset disabled={create.isPending} className="m-0 grid min-w-0 gap-2 border-0 p-0">
                <legend className="sr-only">{heading}</legend>
                {[
                  { public: false, icon: LockKeyhole, label: "Private channel", note: "People need an invitation link to subscribe." },
                  { public: true, icon: Globe, label: "Public channel", note: "Anyone with the public address can read posts and subscribe." }
                ].map((type) => (
                  <label key={type.label} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--sheet-line)] p-3 has-[:checked]:border-[var(--primary)]">
                    <type.icon className="mt-0.5 shrink-0 text-[var(--muted)]" size={19} />
                    <span className="min-w-0 flex-1">
                      <strong className="block text-sm">{t(type.label)}</strong>
                      <span className="block pt-0.5 text-xs leading-relaxed text-[var(--muted)]">{t(type.note)}</span>
                    </span>
                    <input type="radio" name="channel-access" checked={isPublic === type.public} onChange={() => setIsPublic(type.public)}
                      className="mt-1 accent-[var(--primary)]" />
                  </label>
                ))}
              </fieldset>
              {isPublic ? (
                <label className="mt-5 grid gap-2 text-sm text-[var(--muted)]">
                  {t("Public link")}
                  <span className="flex items-center gap-1.5 rounded-xl border border-[var(--sheet-line)] bg-[var(--surface-raised)] px-3">
                    <span aria-hidden>/ch/</span>
                    <input value={handle} onChange={(event) => setHandle(event.target.value.toLowerCase())}
                      maxLength={32} placeholder="gram_news" spellCheck={false} autoCapitalize="off" disabled={create.isPending}
                      className="min-w-0 flex-1 bg-transparent py-2.5 text-[var(--ink)]" />
                  </span>
                  <span aria-live="polite" className="text-xs leading-relaxed">
                    {!channelHandlePattern.test(handle) ? t("5–32 characters, starting with a Latin letter. Use letters, digits or underscores.")
                      : availability.isError && handle === checked ? t("Couldn't check the address.")
                      : handle !== checked || !availability.data ? t("Checking…")
                      : addressIsFree ? t("Address available") : t("Address taken")}
                  </span>
                </label>
              ) : null}
            </>
          )}
          {create.isError ? <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{create.error.message}</p> : null}
        </div>
      </form>
    </ChatSetupDialog>
  );
}

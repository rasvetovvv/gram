"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Check, LockKeyhole, Megaphone, MessageSquarePlus, Pencil, Users } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Chat, User } from "@/lib/types";
import { ChatSetupDialog } from "../ui/chat-setup-dialog";
import { useToast } from "../ui/toast";
import { PeoplePicker } from "./people-picker";
import { NewChatChannelDialog } from "./new-chat-channel-dialog";

const PICK_ACCENT = "var(--primary)";
type Step = "closed" | "menu" | "message" | "secret" | "group-members" | "group-name" | "channel";

/**
 * "New chat": the reference's round accent button, its three-item popover, and the
 * full-screen flows behind each item. Markup and geometry are lifted from the reference —
 * 52px button at 26px radius, and a 224px popover sitting one row above it.
 */
export function NewChatLauncher() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { t } = useLocale();
  const reduceMotion = useReducedMotion();
  const [step, setStep] = useState<Step>("closed");
  const [members, setMembers] = useState<User[]>([]);
  const [groupTitle, setGroupTitle] = useState("");
  // Who can enter and whether it is encrypted. Private by default: it's easier to hand out a link
  // later than to revoke one, and a secret group is a deliberate choice.
  const [groupAccess, setGroupAccess] = useState<"private" | "public" | "secret">("private");

  useEffect(() => {
    if (step !== "menu") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStep("closed");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  function showChat(chat: Chat) {
    setStep("closed");
    queryClient.setQueryData<Chat[]>(["chats"], (current) => {
      if (!current) return undefined;
      if (current.some((item) => item.id === chat.id)) return current;
      return [chat, ...current];
    });
    router.push(`/chats?chat=${chat.id}`, { scroll: false });
    void queryClient.invalidateQueries({ queryKey: ["chats"] });
  }

  const openChat = useMutation({
    mutationFn: ({ user, secret }: { user: User; secret: boolean }) =>
      secret ? api.secretChat(user.username) : api.directChat(user.username),
    onSuccess: showChat
  });

  const createGroup = useMutation({
    mutationFn: () =>
      api.createGroupChat(
        groupTitle.trim(),
        members.map((user) => user.username),
        groupAccess === "public",
        groupAccess === "secret"
      ),
    onSuccess: (chat) => {
      showChat(chat);
      setMembers([]);
      setGroupTitle("");
      setGroupAccess("private");
      notify(
        t(chat.is_secret
          ? "Secret group created"
          : chat.is_public
            ? "Public group created"
            : "Group created"),
        {
          variant: "success",
          detail: chat.is_secret
            ? t("End-to-end encrypted — keys are shared with members")
            : chat.is_public
              ? t("The link is in “About group”")
              : undefined
        }
      );
    }
  });

  function closePicker() {
    if (!openChat.isPending) setStep("closed");
  }

  function backToMembers() {
    if (!createGroup.isPending) {
      createGroup.reset();
      setStep("group-members");
    }
  }

  const items = [
    { key: "message", label: "New message", icon: MessageSquarePlus, run: () => { openChat.reset(); setStep("message"); } },
    { key: "group", label: "New group", icon: Users, run: () => {
      setMembers([]);
      setGroupTitle("");
      setGroupAccess("private");
      createGroup.reset();
      setStep("group-members");
    } },
    { key: "channel", label: "New channel", icon: Megaphone, run: () => setStep("channel") },
    { key: "secret", label: "Secret chat", icon: LockKeyhole, run: () => { openChat.reset(); setStep("secret"); } }
  ] as const;

  return (
    <>
      <button
        type="button"
        aria-label={t("New chat")}
        aria-expanded={step === "menu"}
        onClick={() => setStep((current) => (current === "menu" ? "closed" : "menu"))}
        className="chat-fab fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-5 z-40 inline-flex size-[52px] items-center justify-center rounded-[26px] text-white shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition active:scale-95 md:bottom-8"
        style={{ background: "var(--chat-accent, var(--primary))" }}
      >
        <Pencil size={22} />
      </button>

      <AnimatePresence>
        {step === "menu" ? (
          <>
            {/* A backdrop, so tapping anywhere dismisses without also hitting what is under it. */}
            <button
              type="button"
              aria-label={t("Close menu")}
              onClick={() => setStep("closed")}
              className="fixed inset-0 z-[39] cursor-default border-0 bg-transparent"
            />
            <motion.div
              role="menu"
              aria-label={t("New chat")}
              initial={reduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.97 }}
              animate={reduceMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="chat-fab-menu fixed bottom-[calc(9rem+env(safe-area-inset-bottom))] right-5 z-40 w-56 origin-bottom-right overflow-hidden rounded-2xl border border-[var(--sheet-line)] bg-[var(--surface-raised)] py-1 shadow-[0_8px_28px_rgba(0,0,0,0.5)] md:bottom-[7.5rem]"
            >
              {items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  onClick={item.run}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-[16px] transition hover:bg-white/[0.06] active:bg-white/[0.09]"
                >
                  <item.icon size={20} className="flex-none text-[var(--muted)]" />
                  {t(item.label)}
                </button>
              ))}
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      <PeoplePicker
        open={step === "message"}
        onClose={closePicker}
        title={t("New message")}
        mode="single"
        placeholder={t("Who to message")}
        pending={openChat.isPending}
        error={openChat.error?.message}
        onPick={(user) => openChat.mutate({ user, secret: false })}
      />
      <PeoplePicker
        open={step === "secret"}
        onClose={closePicker}
        title={t("Secret chat")}
        mode="single"
        tone="secret"
        placeholder={t("Who to start with")}
        note={t("Messages in this chat are end-to-end encrypted.")}
        pending={openChat.isPending}
        error={openChat.error?.message}
        onPick={(user) => openChat.mutate({ user, secret: true })}
      />
      <PeoplePicker
        open={step === "group-members"}
        onClose={() => setStep("closed")}
        title={t("New group")}
        mode="multi"
        placeholder={t("Who to add")}
        note={t("Select at least one member to continue.")}
        actionLabel={t("Next")}
        accent={PICK_ACCENT}
        initialPicked={members}
        onSubmit={(chosen) => {
          setMembers(chosen);
          setStep("group-name");
        }}
      />

      <ChatSetupDialog open={step === "group-name"} onClose={backToMembers} title={t("Group name")}>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              if (groupTitle.trim() && !createGroup.isPending) createGroup.mutate();
            }}
          >
            <div className="flex flex-none items-center gap-2 border-b border-[var(--sheet-line)] px-2 py-3">
              <button
                type="button"
                aria-label={t("Back")}
                onClick={backToMembers}
                disabled={createGroup.isPending}
                className="inline-flex size-10 items-center justify-center rounded-full transition active:bg-white/10"
              >
                <ArrowLeft size={24} />
              </button>
              <h2 className="m-0 flex-1 text-[18px] font-medium">{t("Group name")}</h2>
              <button
                type="submit"
                disabled={!groupTitle.trim() || createGroup.isPending}
                className="h-9 rounded-full px-4 text-[15px] font-medium text-white transition disabled:opacity-50"
                style={{ background: PICK_ACCENT }}
              >
                {createGroup.isPending ? t("Creating…") : t("Create")}
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6">
              <div className="flex items-center gap-3">
                <input
                  data-setup-autofocus
                  value={groupTitle}
                  onChange={(event) => setGroupTitle(event.target.value)}
                  maxLength={100}
                  disabled={createGroup.isPending}
                  placeholder={t("Group name")}
                  aria-label={t("Group name")}
                  className="min-w-0 flex-1 border-0 border-b border-[var(--sheet-line)] bg-transparent pb-2 text-[17px] outline-none placeholder:text-[var(--muted)]"
                />
              </div>
              <p className="mt-6 text-[13px] text-[var(--muted)]">{t("Selected members")} · {members.length}</p>
              {/* Who can enter and whether it is encrypted. A public group gets a link right away;
                  a private one is invite-only; a secret one is end-to-end encrypted and cannot be
                  public (its membership is fixed so keys can be shared). */}
              <div className="mt-5 grid gap-2">
                {(
                  [
                    {
                      value: "private",
                      label: "Private group",
                      hint: "Only the owner adds members"
                    },
                    {
                      value: "public",
                      label: "Public group",
                      hint: "Join via link — you can forward it to anyone"
                    },
                    {
                      value: "secret",
                      label: "Secret group",
                      hint: "End-to-end encrypted — no link, invite-only"
                    }
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    disabled={createGroup.isPending}
                    aria-pressed={groupAccess === option.value}
                    onClick={() => setGroupAccess(option.value)}
                    className="flex items-center gap-3 rounded-[14px] border-0 bg-white/[0.06] px-3 py-2.5 text-left transition hover:bg-white/[0.1]"
                  >
                    <span
                      aria-hidden
                      className="inline-flex size-5 flex-none items-center justify-center rounded-full border"
                      style={
                        groupAccess === option.value
                          ? { borderColor: PICK_ACCENT, background: PICK_ACCENT, color: "#fff" }
                          : { borderColor: "rgba(255,255,255,.28)" }
                      }
                    >
                      {groupAccess === option.value ? <Check size={13} /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold">{t(option.label)}</span>
                      <span className="block text-[12px] text-[var(--muted)]">{t(option.hint)}</span>
                    </span>
                  </button>
                ))}
              </div>
              {createGroup.error ? (
                <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{createGroup.error.message}</p>
              ) : null}
            </div>
          </form>
      </ChatSetupDialog>

      {step === "channel" ? <NewChatChannelDialog onClose={() => setStep("closed")} onCreated={showChat} /> : null}
    </>
  );
}

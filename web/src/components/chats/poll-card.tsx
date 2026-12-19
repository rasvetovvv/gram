"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { Check, CheckSquare, Plus, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { ChatPoll, Message } from "@/lib/types";
import { BottomSheet } from "../ui/bottom-sheet";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";

export type PollDraft = { kind: "poll" | "checklist"; question: string; options: string[]; multiple: boolean };

const MAX_OPTIONS = 12;

/**
 * A poll or a checklist inside its message bubble.
 *
 * A poll offers its options until I answer (several at once when it allows that, confirmed with a
 * button), then shows everyone's split as bars with my own answer ticked, and lets me take it
 * back. A checklist is a shared list: anyone in the chat ticks an item, and the item names who.
 */
export function PollCard({ message, chatId, mine }: { message: Message; chatId: string; mine: boolean }) {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const poll = message.poll as ChatPoll;
  const [picked, setPicked] = useState<number[]>([]);
  const vote = useMutation({
    mutationFn: (options: number[]) => api.votePoll(chatId, message.id, options),
    onSuccess: (updated) => {
      setPicked([]);
      queryClient.setQueryData<Message[]>(["messages", chatId], (current) =>
        current?.map((item) => (item.id === message.id ? { ...item, poll: updated } : item))
      );
    },
    onError: (error: Error) => notify(t("Couldn't save your answer"), { variant: "error", detail: error.message })
  });
  const tone = mine ? "text-white/70" : "text-[var(--muted)]";

  if (poll.kind === "checklist") {
    const done = poll.options.filter((option) => option.done_by).length;
    return (
      <div className="poll-card" data-mine={mine ? "true" : "false"}>
        <span className={`poll-kind ${tone}`}>
          <CheckSquare size={14} weight="bold" />
          {t("Checklist")}
        </span>
        <strong className="poll-question">{poll.question}</strong>
        <ul className="m-0 grid list-none gap-1 p-0">
          {poll.options.map((option, index) => (
            <li key={index}>
              <button
                type="button"
                className="check-item"
                data-done={option.done_by ? "true" : "false"}
                onClick={(event) => {
                  event.stopPropagation();
                  vote.mutate([index]);
                }}
                disabled={vote.isPending || Boolean(message.pending)}
              >
                <span className="check-box" aria-hidden>
                  {option.done_by ? <Check size={13} weight="bold" /> : null}
                </span>
                <span className="min-w-0 flex-1 text-left">{option.text}</span>
                {option.done_by ? (
                  <span title={option.done_by.display_name} className="flex-none">
                    <UserAvatar src={option.done_by.avatar_url} name={option.done_by.display_name} size={20} />
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        <span className={`poll-foot ${tone}`}>
          {t("Done")} {done} / {poll.options.length}
        </span>
      </div>
    );
  }

  const answered = poll.options.some((option) => option.mine);
  const total = poll.options.reduce((sum, option) => sum + option.votes, 0);
  const leader = Math.max(0, ...poll.options.map((option) => option.votes));
  return (
    <div className="poll-card" data-mine={mine ? "true" : "false"}>
      <span className={`poll-kind ${tone}`}>
        {poll.multiple ? t("Poll · several answers") : t("Poll")}
      </span>
      <strong className="poll-question">{poll.question}</strong>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {poll.options.map((option, index) => {
          const share = total ? Math.round((option.votes / total) * 100) : 0;
          if (answered) {
            return (
              <li key={index} className="poll-result" data-mine={option.mine ? "true" : "false"}>
                <span className="poll-result-line">
                  <span className="poll-share tabular">{share}%</span>
                  <span className="min-w-0 flex-1 truncate">{option.text}</span>
                  {option.mine ? <Check size={14} weight="bold" className="flex-none" /> : null}
                </span>
                <span className="poll-bar">
                  <motion.span
                    className="poll-bar-fill"
                    data-lead={option.votes === leader && leader > 0 ? "true" : "false"}
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(share, option.votes ? 4 : 0)}%` }}
                    transition={{ type: "spring", stiffness: 160, damping: 24 }}
                  />
                </span>
              </li>
            );
          }
          const on = picked.includes(index);
          return (
            <li key={index}>
              <button
                type="button"
                className="poll-option"
                data-on={on ? "true" : "false"}
                disabled={vote.isPending || Boolean(message.pending)}
                onClick={(event) => {
                  event.stopPropagation();
                  if (!poll.multiple) vote.mutate([index]);
                  else setPicked((current) => (on ? current.filter((item) => item !== index) : [...current, index]));
                }}
              >
                <span className="poll-radio" data-multi={poll.multiple ? "true" : "false"} aria-hidden>
                  {on ? <Check size={12} weight="bold" /> : null}
                </span>
                <span className="min-w-0 flex-1 text-left">{option.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <span className={`poll-foot ${tone}`}>
        {poll.voters} {t("voted")}
        {answered ? (
          <button
            type="button"
            className="poll-link"
            onClick={(event) => {
              event.stopPropagation();
              vote.mutate([]);
            }}
            disabled={vote.isPending}
          >
            {t("Take back")}
          </button>
        ) : poll.multiple ? (
          <button
            type="button"
            className="poll-link"
            disabled={!picked.length || vote.isPending}
            onClick={(event) => {
              event.stopPropagation();
              vote.mutate(picked);
            }}
          >
            {t("Vote")}
          </button>
        ) : null}
      </span>
    </div>
  );
}

/** The sheet that writes a poll or a checklist: a question, its options, and the one switch. */
export function PollComposer({
  kind,
  onOpenChange,
  onSend
}: {
  kind: "poll" | "checklist" | null;
  onOpenChange: (open: boolean) => void;
  onSend: (draft: PollDraft) => void;
}) {
  const { t } = useLocale();
  const checklist = kind === "checklist";
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const filled = options.map((option) => option.trim()).filter(Boolean);
  const unique = new Set(filled).size === filled.length;
  const ready = question.trim().length > 0 && filled.length >= (checklist ? 1 : 2) && unique;

  const close = (open: boolean) => {
    onOpenChange(open);
    if (!open) {
      setQuestion("");
      setOptions(["", ""]);
      setMultiple(false);
    }
  };

  return (
    <BottomSheet
      open={kind !== null}
      onOpenChange={close}
      title={checklist ? t("New checklist") : t("New poll")}
      footer={
        <button
          type="button"
          className="w-full rounded-full bg-[var(--primary)] py-3 text-[15px] font-bold text-white transition active:scale-[0.98] disabled:opacity-40"
          disabled={!ready}
          onClick={() => {
            onSend({ kind: checklist ? "checklist" : "poll", question: question.trim(), options: filled, multiple: !checklist && multiple });
            close(false);
          }}
        >
          {checklist ? t("Send checklist") : t("Send poll")}
        </button>
      }
    >
      <div className="grid gap-4 pb-2">
        <label className="grid gap-1.5">
          <span className="text-[13px] font-bold text-[var(--muted)]">{checklist ? t("Title") : t("Question")}</span>
          <input
            className="poll-input"
            value={question}
            maxLength={255}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={checklist ? t("What needs doing?") : t("Ask something")}
            autoFocus
          />
        </label>
        <div className="grid gap-1.5">
          <span className="text-[13px] font-bold text-[var(--muted)]">{checklist ? t("Items") : t("Options")}</span>
          {options.map((option, index) => (
            <span key={index} className="flex items-center gap-2">
              <input
                className="poll-input flex-1"
                value={option}
                maxLength={100}
                onChange={(event) => setOptions((current) => current.map((item, at) => (at === index ? event.target.value : item)))}
                placeholder={`${checklist ? t("Item") : t("Option")} ${index + 1}`}
              />
              {options.length > (checklist ? 1 : 2) ? (
                <button
                  type="button"
                  className="icon-button !size-10 flex-none"
                  onClick={() => setOptions((current) => current.filter((_, at) => at !== index))}
                  aria-label={t("Remove")}
                >
                  <X size={16} />
                </button>
              ) : null}
            </span>
          ))}
          {options.length < MAX_OPTIONS ? (
            <button type="button" className="poll-add" onClick={() => setOptions((current) => [...current, ""])}>
              <Plus size={16} weight="bold" />
              {checklist ? t("Add item") : t("Add option")}
            </button>
          ) : null}
          {!unique ? <span className="text-[12px] text-[var(--danger)]">{t("Options must differ")}</span> : null}
        </div>
        {!checklist ? (
          <label className="flex items-center justify-between gap-3 rounded-[14px] bg-white/[0.04] px-3.5 py-3">
            <span className="text-[14px] font-semibold">{t("Several answers")}</span>
            <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={multiple} onChange={(event) => setMultiple(event.target.checked)} />
          </label>
        ) : null}
      </div>
    </BottomSheet>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  Ban,
  Copy,
  CornerUpRight,
  Loader2,
  Pencil,
  Pin,
  Reply,
  Search,
  Trash2,
  X
} from "@/components/icons";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "@/lib/i18n";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { api, ApiError } from "@/lib/api";
import { locateHistory, prependHistory } from "@/lib/chat-location";
import { chatOutboxSnapshot, parseChatOutbox, putQueuedText, subscribeToChatOutbox, type QueuedText } from "@/lib/chat-outbox";
import type { Chat, Message } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { nickStyle } from "@/lib/profile-color";
import { presenceShort } from "@/lib/presence";
import { plural } from "@/lib/utils";
import { UserAvatar } from "../user-avatar";
import { PremiumMark } from "../premium-mark";
import { NameMarks } from "../name-marks";
import { AdminMark } from "../admin-mark";
import { VerifiedMark } from "../verified-mark";
import { useToast } from "../ui/toast";
import { useSocialEvents, type SocialEvent } from "../use-social-socket";
import { ChatAppearanceSheet, ChatWallpaperSheet } from "./chat-appearance-sheet";
import { ChatReportSheet } from "./report-sheets";
import { ChatGiftSheet } from "./chat-gift-sheet";
import type { VoiceTake } from "./voice";
import type { RoundTake } from "./round-video";
import type { PollDraft } from "./poll-card";
import { ChatInfoPanel } from "./chat-info-panel";
import { ChatList } from "./chat-list";
import { ChatMenu } from "./chat-menu";
import { ForwardPicker } from "./forward-picker";
import { MessageThread } from "./message-thread";
import { MessageComposer, type ComposerHandle } from "./message-composer";
import { ChatChannelInfo } from "./chat-channel-info";
import { useChatSocket, mergeMessage } from "./use-chat-socket";
import { reconcileWindow } from "./message-merge";
import { useSecretChat } from "./use-secret-chat";
import { useSecretGroup } from "./use-secret-group";
import { SafetyNumberSheet } from "./safety-number-sheet";
import { useVisualViewportHeight } from "./use-visual-viewport";

/** How many older messages one scroll-back fetches. */
const OLDER_PAGE = 60;

type ChatDraft = {
  chatId: string;
  editing: boolean;
  encrypted: boolean;
  queued?: QueuedText;
  senderId?: string;
  persisted?: boolean;
  sendToDestination: () => Promise<Message>;
};

function subscribeToConnection(change: () => void) {
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
}
const browserOnline = () => navigator.onLine;
const serverOnline = () => true;
const emptyChatOutbox = () => "{}";

export function ChatView() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  /**
   * Keeps the conversation's height in step with the keyboard on iOS, and follows the thread down
   * when it opens.
   *
   * The callback is indirected through a ref because `jumpToBottom` is defined further down, after
   * the state it closes over — and a keyboard appearing while you are reading the newest message
   * must not leave that message hidden behind it.
   */
  const onViewportResize = useRef<(() => void) | null>(null);
  useVisualViewportHeight(useCallback(() => onViewportResize.current?.(), []));
  const { data: chats = [], isLoading } = useQuery({
    queryKey: ["chats"],
    queryFn: api.chats,
    // The social socket invalidates this list the moment any of my chats moves; the poll is only
    // the net under a dropped connection, so it no longer needs to run every fifteen seconds.
    refetchInterval: 60_000,
    refetchIntervalInBackground: false
  });
  const requested = params.get("chat") ?? undefined;
  /**
   * A chat opened from somewhere else — a profile, a notification, a shared link — is usually
   * not in the cached list yet. Requiring it to be there dropped the caller back onto the
   * list, so a missing chat is fetched on its own instead.
   */
  const listed = chats.find((chat) => chat.id === requested);
  const fallback = useQuery({
    queryKey: ["chat-info", requested],
    queryFn: () => api.chatInfo(requested!),
    enabled: Boolean(requested) && !listed
  });
  const activeChat: Chat | undefined = listed ?? fallback.data?.chat;
  const isChannel = activeChat?.kind === "channel";
  const canWrite = !isChannel || Boolean(activeChat?.can_publish);
  const activeId = activeChat?.id;
  const activeIdRef = useRef(activeId);
  useLayoutEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    // An id that resolves to nothing is a dead link; return to the list rather than hang.
    if (requested && fallback.error instanceof ApiError && [403, 404].includes(fallback.error.status)) {
      router.replace("/chats");
    }
  }, [requested, fallback.error, router]);

  const { data: messages = [] } = useQuery({
    queryKey: ["messages", activeId],
    /* The newest window is what the server refreshes. History the reader already scrolled back
       through is kept in front of it: a refetch used to replace the whole list with the latest
       hundred, throwing away every older page and the reader's place in it. */
    queryFn: async () => {
      const fresh = await api.messages(activeId!);
      const cached = queryClient.getQueryData<Message[]>(["messages", activeId]) ?? [];
      return reconcileWindow(cached, fresh);
    },
    enabled: Boolean(activeId),
    // The socket carries new messages; the poll is only the net under a dropped connection.
    refetchInterval: 45_000,
    refetchIntervalInBackground: false
  });
  const { typing, notifyTyping, markRead } = useChatSocket(activeId);
  // Needed to author an optimistic bubble before the server has answered.
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.currentUser });
  const [personalFor, setPersonalFor] = useState<string>();
  const senderKey = activeId && me && activeChat?.is_owner && isChannel ? activeId + ":" + me.id : undefined;
  const signature = !isChannel ? undefined : senderKey && personalFor === senderKey ? "self" as const : "channel" as const;
  const signatureLabel = locale === "ru" ? "Отправить от имени" : "Send as";
  // A new conversation starts with its public signature, even after returning to an old tab.
  if (personalFor && personalFor !== senderKey) setPersonalFor(undefined);
  type Signed<T> = { value: T; chatId: string; reply?: string; sendAs?: "channel" | "self" };
  function withSignature<T>(value: T): Signed<T> {
    setPersonalFor(undefined);
    return { value, chatId: activeId!, reply: replyTo?.id, sendAs: signature };
  }
  const online = useSyncExternalStore(subscribeToConnection, browserOnline, serverOnline);
  const storedOutbox = useSyncExternalStore(subscribeToChatOutbox, () => chatOutboxSnapshot(me?.id), emptyChatOutbox);
  const persisted = useMemo(() => parseChatOutbox(storedOutbox), [storedOutbox]);
  const [delivery, setDelivery] = useState<Record<string, { draft: ChatDraft; sending: boolean }>>({});
  const inFlight = useRef(new Set<string>());
  // Secret chats: decrypt inbound bodies for display and encrypt outbound before send. For any
  // other chat this is a transparent pass-through (isSecret === false).
  const secret1to1 = useSecretChat(activeChat, me?.id, messages);
  const secretGroup = useSecretGroup(activeChat, me?.id, messages, chats);
  // A chat is either a 1:1 secret chat or a secret group, never both — pick whichever is active.
  const { isSecret, safetyNumber, safetyQr, verification, markVerified, reVerify, keyHealth } =
    secret1to1;
  const isSecretGroup = secretGroup.isSecretGroup;
  const displayMessages = isSecretGroup
    ? secretGroup.displayMessages
    : secret1to1.displayMessages;
  // Whether the composer must encrypt before sending — true for either secret mode.
  const encryptsOutbound = isSecret || isSecretGroup;
  const reduceMotion = useReducedMotion();

  /**
   * The shared social socket, for conversations that are *not* on screen.
   *
   * A conversation's own socket only exists while it is open, so a message arriving in another chat
   * moved nothing until the fifteen-second poll came round — the list was the one place in the app
   * that still felt like it needed reloading. The API now names the members of a chat when it moves
   * and sends them a thin frame; this turns that into a refetch of the list.
   */
  const onChatActivity = useCallback(
    (event: SocialEvent) => {
      if (event.type !== "chat_activity") return;
      queryClient.invalidateQueries({ queryKey: ["chats"] });
    },
    [queryClient]
  );
  useSocialEvents(onChatActivity);

  // Fetching the window is what clears the badge on the server, so the list is refreshed as
  // soon as that has happened instead of waiting out its own interval.
  //
  // A message the poll brought in — the socket having been down when it was sent — was never
  // marked read by anything, because only opening the thread does that. Saying so here covers
  // exactly that case, and costs one request per batch of arrivals rather than one per message.
  const seenCount = useRef(0);
  useEffect(() => {
    if (!activeId || !messages.length || seenCount.current === messages.length) return;
    seenCount.current = messages.length;
    queryClient.invalidateQueries({ queryKey: ["chats"] });
    if (typeof document !== "undefined" && !document.hidden) markRead();
  }, [activeId, markRead, messages.length, queryClient]);

  /**
   * The composer owns its own text and this is the handle onto it.
   *
   * It used to live here as `useState`, which meant every keystroke re-rendered this screen —
   * its header, the chat menu and the ten sheets mounted below — and typing visibly lagged
   * behind the keyboard. The field keeps its text to itself now; the screen only ever tells it
   * to seed, clear or focus.
   */
  const composer = useRef<ComposerHandle>(null);
  /**
   * One composer serves three jobs: new message, reply, and editing an existing one.
   *
   * The context carries its chat id so switching conversations discards it by derivation —
   * a reply or edit must never be applied to a different chat's message.
   */
  const [draftContext, setDraftContext] = useState<{
    chatId?: string;
    reply: Message | null;
    edit: Message | null;
  }>({ reply: null, edit: null });
  const context = draftContext.chatId === activeId ? draftContext : { reply: null, edit: null };
  const replyTo = context.reply;
  const editing = context.edit;

  // Wrapped in `useCallback` because the memoised thread compares these by identity: a handler
  // rebuilt on every keystroke would re-render a hundred bubbles and undo the memo entirely.
  const setReplyTo = useCallback(
    (message: Message | null) => {
      setDraftContext({ chatId: activeId, reply: message, edit: null });
      // Choosing "Reply" means the next keystroke is the reply: the field takes focus, or the
      // text typed straight after went nowhere.
      if (message) requestAnimationFrame(() => composer.current?.focus());
    },
    [activeId]
  );

  const beginEdit = useCallback(
    (message: Message) => {
      setDraftContext({ chatId: activeId, reply: null, edit: message });
      composer.current?.setText(message.content);
    },
    [activeId]
  );

  const cancelDraftContext = useCallback(() => {
    setDraftContext({ chatId: activeId, reply: null, edit: null });
    composer.current?.clear();
  }, [activeId]);

  /**
   * A picked image waits with its own chat id, so switching conversations discards it by
   * derivation rather than by an effect — the same trick the draft context uses.
   */
  const [pendingFile, setPendingFile] = useState<{
    chatId?: string;
    file: File;
    preview: string;
    /** Which of the three the upload is, so the composer previews it correctly. */
    kind: "image" | "video" | "file";
  } | null>(null);
  const attachment = pendingFile?.chatId === activeId ? pendingFile : null;

  function clearAttachment() {
    if (pendingFile) URL.revokeObjectURL(pendingFile.preview);
    setPendingFile(null);
  }

  // A die is thrown by the server, so there is nothing to show optimistically: the cube
  // arrives with its face already rolled, and tumbles in.
  const dice = useMutation({
    mutationFn: () => api.rollDice(activeId!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["messages", activeId] }),
    onError: (error: Error) => notify("Couldn't throw the die", { variant: "error", detail: error.message })
  });

  // A voice message goes up as a file; the bubble appears when the server has it.
  const voiceNote = useMutation({
    mutationFn: ({ value: take, chatId, reply, sendAs }: Signed<VoiceTake>) => api.sendVoice(chatId, take.blob, take.durationMs, take.peaks, reply, sendAs),
    onSuccess: () => {
      setReplyTo(null);
      return queryClient.invalidateQueries({ queryKey: ["messages", activeId] });
    },
    onError: (error: Error) => notify("Couldn't send the voice message", { variant: "error", detail: error.message })
  });

  const pollSend = useMutation({
    mutationFn: ({ value: draft, chatId, reply, sendAs }: Signed<PollDraft>) => api.sendPoll(chatId, draft, reply, sendAs),
    onSuccess: () => {
      setReplyTo(null);
      return queryClient.invalidateQueries({ queryKey: ["messages", activeId] });
    },
    onError: (error: Error) => notify("Couldn't send the poll", { variant: "error", detail: error.message })
  });

  // A sticker and a video circle arrive from the server like a die: no optimistic bubble.
  const stickerSend = useMutation({
    mutationFn: ({ value: slug, chatId, reply, sendAs }: Signed<string>) => api.sendSticker(chatId, slug, reply, sendAs),
    onSuccess: () => {
      setReplyTo(null);
      return queryClient.invalidateQueries({ queryKey: ["messages", activeId] });
    },
    onError: (error: Error) => notify("Couldn't send the sticker", { variant: "error", detail: error.message })
  });
  const roundSend = useMutation({
    mutationFn: ({ value: take, chatId, reply, sendAs }: Signed<RoundTake>) => api.sendRound(chatId, take.blob, take.durationMs, reply, sendAs),
    onSuccess: () => {
      setReplyTo(null);
      return queryClient.invalidateQueries({ queryKey: ["messages", activeId] });
    },
    onError: (error: Error) => notify("Couldn't send the video message", { variant: "error", detail: error.message })
  });

  const send = useMutation({
    networkMode: "always",
    mutationFn: (draft: ChatDraft) => {
      if (draft.senderId && useAuthStore.getState().user?.id !== draft.senderId) {
        throw new Error(t("Sign in to retry this message"));
      }
      return draft.sendToDestination();
    },
    onSuccess: async (sent, draft) => {
      if (draft.senderId && useAuthStore.getState().user?.id !== draft.senderId) return;
      if (!draft.queued && activeIdRef.current === draft.chatId) {
        cancelDraftContext();
        clearAttachment();
      }
      if (draft.queued) {
        const { id, text } = draft.queued;
        queryClient.setQueryData<Message[]>(["messages", draft.chatId], (current = []) =>
          mergeMessage(current, draft.encrypted ? { ...sent, content: text } : sent)
        );
        discardDraft(id, draft.senderId);
      }
      // A secret send is already correct in the cache after the merge above (the row keeps its
      // decrypted plaintext). Refetching the thread would replace it with the ciphertext envelope
      // and flash "🔒 …" until the async decrypt re-folds it, so skip the messages refetch for an
      // encrypted send and let the socket/poll be the backstop. The chat LIST still refreshes.
      await Promise.all([
        draft.encrypted
          ? Promise.resolve()
          : queryClient.invalidateQueries({ queryKey: ["messages", draft.chatId] }),
        queryClient.invalidateQueries({ queryKey: ["chats"] })
      ]);
      if (draft.editing) notify("Message edited", { variant: "success" });
    },
    onError: (error: Error, draft) => {
      if (draft.senderId && useAuthStore.getState().user?.id !== draft.senderId) return;
      if (draft.queued) {
        const id = draft.queued.id;
        setDelivery((current) => ({ ...current, [id]: { draft, sending: false } }));
      }
      notify(t(draft.editing ? "Couldn't edit" : "Not sent"), {
        variant: "error",
        detail: error.message
      });
    },
    onSettled: (_message, _error, draft) => {
      if (draft.queued) inFlight.current.delete(draft.queued.id);
    }
  });

  function discardDraft(id: string, senderId = me?.id) {
    if (senderId) putQueuedText(senderId, id);
    setDelivery((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
  }

  function sendQueued(draft: ChatDraft & { queued: QueuedText }) {
    const id = draft.queued.id;
    if (inFlight.current.has(id)) return;
    setDelivery((current) => ({ ...current, [id]: { draft, sending: online } }));
    if (online) {
      inFlight.current.add(id);
      send.mutate(draft);
    }
  }

  function ordinaryText(queued: QueuedText, senderId: string, saved = true): ChatDraft & { queued: QueuedText } {
    return {
      chatId: queued.chatId, editing: false, encrypted: false, queued, senderId, persisted: saved,
      sendToDestination: () => api.sendMessage(queued.chatId, queued.text, queued.replyToId, queued.effect, undefined, queued.id, queued.sendAs)
    };
  }

  function sendText(chatId: string, text: string, effect?: string | null) {
    if (!me) return;
    const queued: QueuedText = {
      id: crypto.randomUUID(), chatId, text, createdAt: new Date().toISOString(),
      replyToId: replyTo?.id ?? null, effect: effect ?? null, sendAs: signature
    };
    let draft = ordinaryText(queued, me.id, !encryptsOutbound && putQueuedText(me.id, queued.id, queued));
    if (encryptsOutbound) {
      let prepared: { content: string; revision?: string } | undefined;
      draft = {
        ...draft, encrypted: true,
        sendToDestination: async () => {
          prepared ??= isSecretGroup ? await secretGroup.encryptForSend(text) : { content: await secret1to1.encryptForSend(text) };
          if (useAuthStore.getState().user?.id !== me.id) throw new Error(t("Sign in to retry this message"));
          try {
            return await api.sendMessage(chatId, prepared.content, queued.replyToId, queued.effect, prepared.revision, queued.id);
          } catch (error) {
            if (isSecretGroup && error instanceof ApiError && error.status === 409) prepared = undefined;
            throw error;
          }
        }
      };
    }
    cancelDraftContext();
    sendQueued(draft);
  }

  function retryDraft(id: string) {
    const current = delivery[id]?.draft;
    if (current?.queued && current.senderId === me?.id) sendQueued({ ...current, queued: current.queued });
    else if (me && persisted[id]) sendQueued(ordinaryText(persisted[id], me.id));
  }

  const [giftOpen, setGiftOpen] = useState(false);
  // A complaint about the conversation, or about one message in it.
  const [report, setReport] = useState<{ open: boolean; messageId?: string }>({ open: false });
  /**
   * The info panel, the in-chat search, the appearance sheets and message selection all belong
   * to one conversation, so they carry its id and are derived away on switch — the same trick
   * the draft context uses above.
   */
  const [chatUi, setChatUi] = useState<{
    chatId?: string;
    info: boolean;
    searchOpen: boolean;
    search: string;
    appearance: boolean;
    wallpaper: boolean;
    verifyKeys: boolean;
    selecting: boolean;
    picked: string[];
    forwarding: boolean;
  }>({
    info: false,
    searchOpen: false,
    search: "",
    appearance: false,
    wallpaper: false,
    verifyKeys: false,
    selecting: false,
    picked: [],
    forwarding: false
  });
  const ui =
    chatUi.chatId === activeId
      ? chatUi
      : {
          info: false,
          searchOpen: false,
          search: "",
          appearance: false,
          wallpaper: false,
          verifyKeys: false,
          selecting: false,
          picked: [] as string[],
          forwarding: false
        };
  /**
   * Patches merge into the *previous* state, not into the value this render closed over: two
   * calls in one tick (a forward finishing, then its sheet closing) would otherwise clobber
   * each other and leave selection mode on.
   */
  const setUi = (patch: Partial<typeof chatUi>) =>
    setChatUi((current) => ({
      ...(current.chatId === activeId ? current : ui),
      chatId: activeId,
      ...patch
    }));

  const togglePicked = useCallback((id: string) => {
    setChatUi((current) => {
      const picked = current.picked.includes(id)
        ? current.picked.filter((item) => item !== id)
        : [...current.picked, id];
      return { ...current, chatId: activeId, picked };
    });
  }, [activeId]);

  /** Selection is checked once per row, so the list gets a set rather than an array. */
  const pickedSet = useMemo(() => new Set(ui.picked), [ui.picked]);

  // The thread's own handlers, stable for the same reason as the draft ones above.
  const startForward = useCallback(
    (item: Message) => setUi({ selecting: true, picked: [item.id], forwarding: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeId]
  );
  const startSelect = useCallback(
    (item: Message) => setUi({ selecting: true, picked: [item.id] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeId]
  );
  const startReport = useCallback(
    (item: Message) => setReport({ open: true, messageId: item.id }),
    []
  );

  const clearChat = useMutation({
    mutationFn: () => api.deleteChat(activeId!),
    onSuccess: async () => {
      setUi({ selecting: false, picked: [] });
      await queryClient.invalidateQueries({ queryKey: ["chats"] });
      await queryClient.invalidateQueries({ queryKey: ["messages", activeId] });
      notify("Chat cleared", { variant: "success", detail: "The history stays on the other side" });
    },
    onError: (error: Error) =>
      notify("Couldn't clear", { variant: "error", detail: error.message })
  });

  const deletePicked = useMutation({
    mutationFn: async () => {
      // "For everyone" is the author's right alone, so each message takes the widest scope
      // its own author allows and the rest are hidden for me.
      for (const id of ui.picked) {
        const message = messages.find((item) => item.id === id);
        await api.deleteMessage(activeId!, id, message?.is_mine ? "all" : "me");
      }
    },
    onSuccess: async () => {
      const count = ui.picked.length;
      setUi({ selecting: false, picked: [] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["messages", activeId] }),
        queryClient.invalidateQueries({ queryKey: ["chats"] })
      ]);
      notify(count === 1 ? "Message deleted" : `Deleted: ${count}`, { variant: "success" });
    },
    onError: (error: Error) =>
      notify("Couldn't delete", { variant: "error", detail: error.message })
  });

  async function copyPicked() {
    const text = displayMessages
      .filter((item) => ui.picked.includes(item.id))
      .map((item) => item.content)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setUi({ selecting: false, picked: [] });
      notify("Copied", { variant: "success" });
    } catch {
      notify("Couldn't copy", {
        variant: "error",
        detail: "The browser denied clipboard access"
      });
    }
  }

  // Search narrows what is already loaded; the API has no message search yet. For secret chats
  // this searches the decrypted plaintext held on the device, never the ciphertext.
  const thread = useMemo(() => {
    const sentIds = new Set(displayMessages.map((message) => message.id));
    const queuedById = { ...persisted };
    for (const { draft } of Object.values(delivery)) {
      if (draft.queued && !draft.persisted && draft.senderId === me?.id) queuedById[draft.queued.id] = draft.queued;
    }
    const queuedMessages: Message[] = me ? Object.values(queuedById)
      .filter((draft) => draft.chatId === activeId && !sentIds.has(draft.id))
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .map((draft) => ({
        id: draft.id, chat_id: draft.chatId, content: draft.text,
        ...(activeChat?.kind === "channel" && draft.sendAs !== "self" ? {
          sender_id: activeChat.id, sender_kind: "channel" as const,
          sender: { id: activeChat.id, display_name: activeChat.title || t("Channel"), username: "",
            avatar_url: activeChat.avatar_url ?? null, bio: "", joined_at: "", verified: false,
            is_online: false, followers_count: 0, following_count: 0 }
        } : {sender_id: me.id, sender: me}),
        created_at: draft.createdAt, is_mine: true, pending: true, send_failed: !delivery[draft.id]?.sending
      })) : [];
    return queuedMessages.length ? [...displayMessages, ...queuedMessages] : displayMessages;
  }, [displayMessages, persisted, delivery, me, activeId, activeChat, t]);
  const grouped = useMemo(() => {
    const needle = ui.search.trim().toLowerCase();
    return needle ? thread.filter((item) => item.content.toLowerCase().includes(needle)) : thread;
  }, [thread, ui.search]);

  useEffect(() => {
    if (!me || encryptsOutbound) return;
    for (const message of displayMessages) {
      if (message.is_mine && persisted[message.id]) putQueuedText(me.id, message.id);
    }
  }, [displayMessages, encryptsOutbound, me, persisted]);
  // Only one message is pinned per chat, so the bar takes the first it finds. Uses the decrypted
  // view so a pinned secret message shows its plaintext in the pin bar rather than ciphertext.
  const pinnedMessage = useMemo(
    () => displayMessages.find((item) => item.pinned),
    [displayMessages]
  );

  /**
   * Scroll position drives both the jump button and its count of messages missed while away.
   *
   * Like the draft context above, it hangs off the chat id and is derived back to defaults on
   * switch, so no effect has to reset it.
   */
  const scroller = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] = useState<{
    chatId?: string;
    atBottom: boolean;
    unseen: number;
  }>({ atBottom: true, unseen: 0 });
  const { atBottom, unseen } =
    scrollState.chatId === activeId ? scrollState : { atBottom: true, unseen: 0 };

  /**
   * History, a page at a time.
   *
   * The thread opens on the newest hundred messages and fetches the page above whenever the
   * reader nears the top. Older pages are prepended into the same cache the socket merges into,
   * and the reader's distance from the bottom is restored before paint, so the text they were
   * reading does not jump when a page lands above it.
   */
  const [history, setHistory] = useState<{ chatId?: string; loading: boolean; done: boolean }>({
    loading: false,
    done: false
  });
  const loadingOlder = history.chatId === activeId && history.loading;
  const historyRef = useRef<{ chatId?: string; busy: boolean; done: boolean }>({
    busy: false,
    done: false
  });
  const keepPlace = useRef<{ chatId: string; fromBottom: number } | null>(null);
  const jumpRequest = useRef<AbortController | null>(null);
  const [locating, setLocating] = useState<{ chatId: string; request: AbortController }>();
  useLayoutEffect(() => () => {
    jumpRequest.current?.abort();
    jumpRequest.current = null;
    historyRef.current = { busy: false, done: false };
    keepPlace.current = null;
  }, [activeId]);

  const jumpToMessage = useCallback(async (id: string) => {
    const chatId = activeId;
    if (!chatId || !id) return;
    jumpRequest.current?.abort();
    const request = new AbortController();
    jumpRequest.current = request;
    setLocating({ chatId, request });
    setChatUi((ui) => ui.chatId === chatId
      ? { ...ui, info: false, searchOpen: false, search: "" }
      : ui);
    const key = ["messages", chatId];
    try {
      const current = queryClient.getQueryData<Message[]>(key) ?? [];
      const earlier = await locateHistory(
        current, id,
        (before) => api.messages(chatId, { before, limit: 100, markRead: false }),
        request.signal, 100
      );
      if (request.signal.aborted || activeIdRef.current !== chatId) return;
      if (earlier === undefined) {
        notify(t("Message not found"), { variant: "error" });
        return;
      }
      if (earlier.length) {
        keepPlace.current = null;
        queryClient.setQueryData<Message[]>(key, (list = []) => prependHistory(earlier, list));
      }
      // The panel may still be closing and the cache update may not have painted yet.
      const deadline = performance.now() + 4000;
      do {
        await new Promise<void>((ready) => requestAnimationFrame(() => ready()));
        if (request.signal.aborted || activeIdRef.current !== chatId) return;
        const row = document.getElementById(`message-${id}`);
        if (!row || !scroller.current?.contains(row)) continue;
        row.scrollIntoView({ block: "center", behavior: reduceMotion ? "instant" : "smooth" });
        row.animate?.(
          [{ backgroundColor: "rgba(91, 157, 250, 0.28)" }, { backgroundColor: "transparent" }],
          { duration: reduceMotion ? 0 : 1800 }
        );
        return;
      } while (performance.now() < deadline);
      notify(t("Message not found"), { variant: "error" });
    } catch (error) {
      if (!request.signal.aborted && activeIdRef.current === chatId) {
        notify(t("Couldn't load messages"), { variant: "error", detail: (error as Error).message });
      }
    } finally {
      if (jumpRequest.current === request) jumpRequest.current = null;
      setLocating((current) => current?.request === request ? undefined : current);
    }
  }, [activeId, notify, queryClient, reduceMotion, t]);

  const loadOlder = useCallback(async () => {
    const chatId = activeId;
    const node = scroller.current;
    if (!chatId || !node) return;
    if (historyRef.current.chatId !== chatId) {
      historyRef.current = { chatId, busy: false, done: false };
    }
    if (historyRef.current.busy || historyRef.current.done || jumpRequest.current) return;
    const current = queryClient.getQueryData<Message[]>(["messages", chatId]) ?? [];
    const oldest = current.find((item) => !item.pending);
    if (!oldest) return;
    historyRef.current.busy = true;
    setHistory({ chatId, loading: true, done: false });
    try {
      const page = await api.messages(chatId, { before: oldest.id, limit: OLDER_PAGE, markRead: false });
      if (activeIdRef.current !== chatId) return;
      const done = page.length < OLDER_PAGE || page[0]?.id === oldest.id;
      historyRef.current = { chatId, busy: false, done };
      if (page.length) {
        keepPlace.current = { chatId, fromBottom: node.scrollHeight - node.scrollTop };
        queryClient.setQueryData<Message[]>(["messages", chatId], (list = []) => prependHistory(page, list));
      }
      setHistory({ chatId, loading: false, done });
    } catch {
      if (activeIdRef.current !== chatId) return;
      historyRef.current = { chatId, busy: false, done: false };
      setHistory({ chatId, loading: false, done: false });
    }
  }, [activeId, queryClient]);

  // Restores the reader's place after a page of history lands above them — before paint, so
  // there is no frame where the thread visibly jumps.
  useLayoutEffect(() => {
    const anchor = keepPlace.current;
    const node = scroller.current;
    if (!anchor || !node || anchor.chatId !== activeId) return;
    keepPlace.current = null;
    node.scrollTop = node.scrollHeight - anchor.fromBottom;
  }, [messages, activeId]);
  /* Mirrored into a ref so the viewport-resize callback can read it without being rebuilt on every
     scroll — a keyboard opening mid-flick must see the position as of that moment. */
  const atBottomRef = useRef(true);
  useEffect(() => {
    atBottomRef.current = atBottom;
  }, [atBottom]);
  const lastCount = useRef<{ chatId?: string; count: number; tail?: string }>({ count: 0 });

  // Both callbacks stamp the chat they belong to, or a scroll in a new conversation would be
  // filed against the previous one and derived away.
  const jumpToBottom = useCallback(
    (smooth = true) => {
      const node = scroller.current;
      if (!node) return;
      // Two frames: one for React to commit the new bubble, one for layout to measure it.
      // A single frame reads a stale scrollHeight and stops short of the newest message.
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          node.scrollTo({ top: node.scrollHeight, behavior: smooth ? "smooth" : "auto" })
        )
      );
      setScrollState({ chatId: activeId, atBottom: true, unseen: 0 });
    },
    [activeId]
  );

  /**
   * When the keyboard opens under a reader who was at the newest message, follow it down.
   *
   * Without this the viewport shrinks and the last bubble ends up above the fold — the message you
   * are replying to disappears the moment you tap the field. Only when already at the bottom: a
   * reader scrolled up into history stays where they are.
   */
  useEffect(() => {
    onViewportResize.current = () => {
      if (atBottomRef.current) jumpToBottom(false);
    };
  }, [jumpToBottom]);

  /**
   * While the chats screen is open, the document itself must not scroll.
   *
   * The shell is a scrolling column (`min-height: 100vh` on the body and the frame) and this screen
   * is a fixed-height pane. On a phone `100vh` overshoots the visible area, so the thread sat at the
   * top of a taller box with black below it, and the page could be dragged around under the
   * keyboard. The flag lets `globals.css` pin `html`/`body` for exactly as long as this screen is
   * mounted — the list included, since it is the same pane — and every other screen scrolls as
   * before.
   */
  useEffect(() => {
    document.documentElement.dataset.chatOpen = "true";
    return () => {
      delete document.documentElement.dataset.chatOpen;
    };
  }, []);

  const onScroll = useCallback(() => {
    const node = scroller.current;
    if (!node) return;
    const bottom = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    // Near the top of what is loaded: fetch the page above before the reader hits the edge.
    if (node.scrollTop < 320) void loadOlder();
    setScrollState((current) => {
      const unseen = bottom || current.chatId !== activeId ? 0 : current.unseen;
      // Scroll fires on every frame, and this used to set state each time — re-rendering the
      // screen dozens of times per flick. Nothing here changes on most of those frames.
      if (current.chatId === activeId && current.atBottom === bottom && current.unseen === unseen) {
        return current;
      }
      return { chatId: activeId, atBottom: bottom, unseen };
    });
  }, [activeId, loadOlder]);

  /*
   * Runs before paint (a layout effect), so a bubble that just joined the foot of the thread is
   * already in view on the frame it first appears. This used to wait two animation frames and
   * then smooth-scroll down to it: the message existed, but sat below the fold while the thread
   * glided, which read as a lag between pressing send and seeing the message.
   */
  useLayoutEffect(() => {
    if (!activeId) return;
    // A new conversation starts from its newest message, with nothing yet missed.
    const switched = lastCount.current.chatId !== activeId;
    const previous = switched ? 0 : lastCount.current.count;
    const last = thread[thread.length - 1];
    const tail = last ? (last.client_key ?? last.id) : undefined;
    const sameTail = !switched && lastCount.current.tail === tail;
    lastCount.current = { chatId: activeId, count: thread.length, tail };
    // Older history prepended above, or an edit somewhere: the foot of the thread did not move,
    // so nothing is new to the reader and nothing should follow them down.
    if (sameTail) return;
    const grew = thread.length - previous;
    if (grew <= 0) return;
    const mine = last?.is_mine;
    // Reading further up should not be yanked away; my own message always follows me down.
    if (switched || atBottom || mine) {
      const node = scroller.current;
      if (node) node.scrollTop = node.scrollHeight;
      // And once more after layout settles, for images and embeds that size themselves late.
      jumpToBottom(false);
      return;
    }
    setScrollState((current) => ({
      chatId: activeId,
      atBottom: false,
      unseen: (current.chatId === activeId ? current.unseen : 0) + grew
    }));
  }, [activeId, thread, atBottom, jumpToBottom]);

  /*
   * What the line under the title says, most urgent thing first.
   *
   * Typing wins over everything except a staff decision, because it is the only line here that is
   * true for a second and a half: presence, member counts and block states are all still true a
   * minute later, so making the reader wait for the next poll to see them costs nothing.
   */
  const typingLabel = !typing
    ? null
    : activeChat?.is_group
      ? `${typing.displayName} is typing…`
      : "typing…";
  const subtitle = !activeChat
    ? ""
    : isChannel
      ? `${activeChat.members_count ?? 0} ${t("subscribers")}`
    : // Staff decisions outrank the rest: a blocked account is why nothing else here works.
      activeChat.participant?.is_banned
      ? "blocked by administration"
      : (typingLabel ??
        (activeChat.is_group
          ? activeChat.is_secret
            ? `🔒 ${activeChat.members_count ?? 0} ${plural(activeChat.members_count ?? 0, "member", "members", "members")} · сквозное шифрование`
            : `${activeChat.members_count ?? 0} ${plural(activeChat.members_count ?? 0, "member", "members", "members")}`
          : activeChat.kind === "saved"
            ? "for your eyes only"
            : activeChat.kind === "secret"
              ? // A secret chat is end-to-end encrypted; the line also reflects key-verification state.
                verification === "changed"
                ? "⚠️ ключ собеседника изменился"
                : verification === "verified"
                  ? "🔒 проверено · сквозное шифрование"
                  : "🔒 сквозное шифрование"
              : // A closed conversation is the next thing worth knowing about it.
                activeChat.peer_blocked
                ? "blocked"
                : activeChat.blocked_by_peer
                  ? "you are blocked"
                  : activeChat.participant?.is_official
                    ? (activeChat.participant.role_title ?? "service notifications").toLowerCase()
                    : // Presence, worded once in `lib/presence` and reused by the profile.
                      presenceShort(activeChat.participant ?? { is_online: false }) ||
                      `@${activeChat.participant?.username ?? ""}`));

  return (
    <div
      /*
       * A pane fixed to the *visible* part of the screen, not to the document.
       *
       * `--chat-vh` is the visual viewport's height and `--chat-offset` is how far Safari has
       * scrolled the layout viewport to reveal a focused field. Sizing by the first alone left the
       * pane the right height in the wrong place: the keyboard pushed the document up, the pane went
       * with it, and its bottom edge — the composer — ended up at the top of the screen with the
       * page background below. `position: fixed` plus that offset keeps it exactly over what the
       * person can see, whatever the keyboard does.
       */
      className="chat-shell flex min-h-0 flex-col overflow-hidden"
      /* Both flags are read by `globals.css`. `data-chat-shell` covers the list *and* an open
         conversation — the whole screen is a fixed-height pane either way. `data-active-chat` is
         narrower: it also hides the dock and the compose button, which the list still needs. */
      data-chat-shell="true"
      data-active-chat={Boolean(activeChat)}
    >
      <div className="chat-split flex min-h-0 flex-1 flex-col">
        {/* Wide screens: one wallpaper under the whole screen, the list floating on it. */}
        <div className="chat-wallpaper chat-split-wall" aria-hidden />
        <section className={`chat-split-list ${activeChat ? "hidden" : "flex"} min-h-0 flex-1 flex-col overflow-y-auto`}>
          <ChatList chats={chats} isLoading={isLoading} activeId={activeId} />
        </section>

        {/* Wide screens keep the list beside the conversation, as the reference does; until a
            chat is picked, the right-hand pane says what it is for instead of sitting empty. */}
        {activeChat ? null : (
          <section className="chat-split-empty" aria-hidden>
            <div className="chat-wallpaper" />
            <span className="chat-date-pill relative z-10 !px-4 !py-1.5 !text-[13px]">
              {t("Select a chat to start messaging")}
            </span>
          </section>
        )}

        {activeChat ? (
          <section className="chat-split-thread relative flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Wallpaper sits behind the whole conversation, as in the reference. */}
            <div className="chat-wallpaper" aria-hidden />

            <header className="relative z-30 flex-none px-2 pb-1.5 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-2.5 sm:pb-2 sm:pt-[max(1rem,env(safe-area-inset-top))]">
              {ui.selecting ? (
                /* Selection replaces the header, as in the reference: clear on one side,
                   the running count in the middle, and a way out on the other. */
                <div className="chat-topbar">
                  <button
                    type="button"
                    onClick={() => clearChat.mutate()}
                    disabled={clearChat.isPending}
                    className="h-9 flex-none rounded-full px-3 text-[15px] text-[var(--danger)] transition active:bg-white/10 disabled:opacity-50"
                  >
                    Clear chat
                  </button>
                  <span className="min-w-0 flex-1 text-center text-[15px] font-semibold">
                    {ui.picked.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setUi({ selecting: false, picked: [] })}
                    className="h-9 flex-none rounded-full px-3 text-[15px] transition active:bg-white/10"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
              <div className="chat-topbar">
                <button className="chat-back icon-button !size-10" onClick={() => router.push("/chats")} aria-label="Back to chat list"><ArrowLeft size={22} /></button>
                {/* The whole title block is the way into the info panel, as in the reference. */}
                <button
                  type="button"
                  onClick={() => setUi({ info: true })}
                  aria-label={isChannel ? t("Channel info") : activeChat.is_group ? "About the group" : "About the chat"}
                  className="flex min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 pr-1 text-left transition active:opacity-70"
                >
                  {activeChat.is_group || !activeChat.participant ? (
                    <UserAvatar
                      src={activeChat.avatar_url}
                      name={activeChat.title ?? "Chat"}
                      size={42}
                      radius={activeChat.kind === "saved" ? "50%" : "12px"}
                    />
                  ) : (
                    <UserAvatar
                      src={activeChat.participant.avatar_url}
                      name={activeChat.participant.display_name}
                      online={activeChat.participant.is_online}
                      size={42}
                    />
                  )}
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="flex items-center gap-1.5 text-[15px] font-bold">
                      <span
                        className="truncate"
                        style={activeChat.is_group ? { color: "var(--ink)" } : nickStyle(activeChat.participant)}
                      >
                        {activeChat.title ?? activeChat.participant?.display_name}
                      </span>
                      {/* A group's title carries no member's marks. */}
                      {!activeChat.is_group && activeChat.participant?.verified ? <VerifiedMark size={16} /> : null}
                      {!activeChat.is_group && activeChat.participant?.is_admin ? <AdminMark size={15} /> : null}
                      {!activeChat.is_group && activeChat.participant?.is_premium ? (
                        <PremiumMark size={15} profileColor={activeChat.participant.profile_color} />
                      ) : null}
                      {!activeChat.is_group ? <NameMarks marks={activeChat.participant?.name_marks} size={15} /> : null}
                    </span>
                    <span className="block truncate text-[13px] text-[var(--muted)]">{subtitle}</span>
                  </span>
                </button>
                <button className="icon-button !size-10" aria-label="Search the chat" onClick={() => setUi({ searchOpen: !ui.searchOpen })}><Search size={20} /></button>
                <ChatMenu
                  chat={activeChat}
                  onSearch={() => setUi({ searchOpen: true })}
                  onSendGift={() => setGiftOpen(true)}
                  onSelectMessages={() => setUi({ selecting: true, picked: [] })}
                  onOpenInfo={() => setUi({ info: true })}
                  onAppearance={() => setUi({ appearance: true })}
                  onWallpaper={() => setUi({ wallpaper: true })}
                  onVerifyKeys={() => setUi({ verifyKeys: true })}
                  onReport={() => setReport({ open: true, messageId: undefined })}
                />
              </div>
              )}
            </header>

            {ui.searchOpen ? (
              <div className="relative z-30 mx-2.5 mb-2 flex flex-none items-center gap-2 rounded-[20px] bg-[var(--surface-raised)] px-3 py-2 shadow-[0_1px_5px_-1px_rgba(0,0,0,.21)]">
                <Search size={16} className="flex-none text-[var(--muted)]" />
                <input
                  autoFocus
                  value={ui.search}
                  onChange={(event) => setUi({ search: event.target.value })}
                  placeholder="Search messages"
                  aria-label="Search messages"
                  className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none placeholder:text-[var(--dim)]"
                />
                <span className="flex-none text-xs text-[var(--dim)]">
                  {ui.search.trim() ? `${grouped.length} found` : null}
                </span>
                <button
                  type="button"
                  className="icon-button !size-8"
                  aria-label="Close search"
                  onClick={() => {
                    setUi({ searchOpen: false, search: "" });
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            ) : null}

            {locating && locating.chatId === activeId ? (
              <div role="status" className="flex items-center justify-center gap-2 py-2 text-sm">
                <Loader2 className="animate-spin" size={14} />
                {t("Loading history…")}
                <button type="button" className="px-2 text-[var(--link)]" onClick={() => {
                  jumpRequest.current?.abort();
                  jumpRequest.current = null;
                  setLocating(undefined);
                }}>{t("Cancel")}</button>
              </div>
            ) : null}
            {pinnedMessage ? (
              <PinnedBar
                message={pinnedMessage}
                chatId={activeChat.id}
                onJump={() => void jumpToMessage(pinnedMessage.id)}
              />
            ) : null}

            {(!online || (attachment && send.isPending)) && (
              <p role="status" className="relative z-10 m-0 bg-[var(--surface)] px-4 py-2 text-sm text-[var(--muted)]">
                {online
                  ? t("Sending attachment…")
                  : t("No connection. Retry unsent messages when you’re back online.")}
              </p>
            )}
            <div
              ref={scroller}
              onScroll={onScroll}
              /* `touch-pan-y` so a horizontal drag is not stolen from a swipeable child, and the
                 padding is tighter on a phone where the wallpaper margin is wasted width. */
              className="chat-thread-scroll relative z-10 min-h-0 flex-1 touch-pan-y overflow-y-auto overflow-x-clip overscroll-contain px-1.5 pb-1.5 sm:px-2.5 sm:pb-2"
            >
              <div className="chat-column flex min-h-full flex-col gap-1 sm:px-2 min-[1000px]:px-4">
                {/* An auto margin rather than `justify-end`: with justify-end a thread taller
                    than the viewport is clipped at the top and cannot be scrolled back to. */}
                <div aria-hidden className="mt-auto" />
                {loadingOlder ? (
                  <div className="flex justify-center py-2" role="status">
                    <span className="chat-date-pill inline-flex items-center gap-1.5">
                      <Loader2 size={13} className="animate-spin" />
                      {t("Loading history…")}
                    </span>
                  </div>
                ) : null}
                <MessageThread
                  messages={grouped}
                  chatId={activeChat.id}
                  group={activeChat.is_group}
                  channel={isChannel}
                  selecting={ui.selecting}
                  picked={pickedSet}
                  onLocate={jumpToMessage}
                  onReply={canWrite ? setReplyTo : undefined}
                  onEdit={encryptsOutbound || !canWrite ? undefined : beginEdit}
                  canPin={canWrite}
                  allowReactions={activeChat.channel_reactions !== false}
                  onForward={encryptsOutbound ? undefined : startForward}
                  onSelect={startSelect}
                  onReport={startReport}
                  onToggleSelect={togglePicked}
                  online={online}
                  onRetry={retryDraft}
                  onDiscard={discardDraft}
                />
                {/* The bubble that is about to arrive. At the foot of the thread rather than only in
                    the header, because that is where the reader is already looking. */}
                <AnimatePresence initial={false}>
                  {typing ? (
                    <motion.div
                      key="typing"
                      initial={reduceMotion ? undefined : { opacity: 0, y: 6, scale: 0.96 }}
                      animate={reduceMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
                      exit={reduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="flex items-center gap-2 px-0.5 py-[3px]"
                    >
                      {activeChat.is_group ? (
                        <span className="order-first flex size-8 flex-none items-start">
                          <UserAvatar src={null} name={typing.displayName} size={32} />
                        </span>
                      ) : null}
                      <span className="typing-bubble" aria-live="polite">
                        <span aria-hidden />
                        <span aria-hidden />
                        <span aria-hidden />
                        <span className="sr-only">
                          {activeChat.is_group ? `${typing.displayName} is typing` : "typing"}
                        </span>
                      </span>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
                <div data-message-end />
              </div>
            </div>

            <JumpToBottom show={!atBottom} unseen={unseen} onJump={() => jumpToBottom()} />

            {/* The draft's context — a reply or an edit — floats over the wallpaper just above the
                composer, as a glass card with the accent strip the quote will carry. It used to be a
                static strip with no stacking context, which the absolutely positioned wallpaper
                painted over: on screen the reply simply never appeared. */}
            <AnimatePresence initial={false}>
              {replyTo || editing ? (
                <motion.div
                  key={editing ? "edit" : "reply"}
                  initial={reduceMotion ? undefined : { opacity: 0, y: 10 }}
                  animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: 10, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="chat-draft-context relative z-20 mx-2 mb-1.5 flex flex-none items-center gap-2.5 sm:mx-2.5"
                >
                  <span className="grid size-8 flex-none place-items-center rounded-full text-[var(--chat-accent,var(--primary-strong))]">
                    {editing ? <Pencil size={18} /> : <Reply size={18} />}
                  </span>
                  <span className="chat-draft-quote min-w-0 flex-1">
                    <strong className="block truncate text-[13px] font-semibold text-[var(--chat-accent,var(--primary-strong))]">
                      {editing ? t("Editing message") : `${t("Reply to")} ${replyTo?.is_mine ? t("yourself") : (replyTo?.sender?.display_name ?? activeChat.participant?.display_name ?? t("the group"))}`}
                    </strong>
                    <span className="block truncate text-[13px] text-[var(--muted)]">{(editing ?? replyTo)?.content}</span>
                  </span>
                  <button type="button" className="icon-button !size-8" aria-label="Cancel" onClick={cancelDraftContext}>
                    <X size={17} />
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {ui.selecting ? (
              /* The reference's own three actions, pinned where the composer was. `z-20`
                 matches the composer: the wallpaper is absolutely positioned, so a static
                 bar would be painted underneath it. */
              <div className="relative z-20 flex flex-none items-center justify-around gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
                <SelectionAction
                  icon={Trash2}
                  label="Delete"
                  danger
                  disabled={!ui.picked.length || deletePicked.isPending}
                  onClick={() => deletePicked.mutate()}
                />
                <SelectionAction
                  icon={Copy}
                  label="Copy"
                  disabled={!ui.picked.length}
                  onClick={copyPicked}
                />
                {!encryptsOutbound ? (
                  <SelectionAction
                    icon={CornerUpRight}
                    label="Forward"
                    disabled={!ui.picked.length}
                    onClick={() => setUi({ forwarding: true })}
                  />
                ) : null}
              </div>
            ) : !canWrite ? (
              <button type="button" className="quiet-button relative z-20 mx-auto mb-2" onClick={() => setUi({ info: true })}>
                {t(activeChat.has_discussion ? "Discussion" : "Channel info")}
              </button>
            ) : activeChat.participant?.is_banned ? (
              /* Writing to a blocked account is refused by the server, so the composer says so
                 instead of collecting a message that cannot be delivered. */
              <div className="relative z-20 flex flex-none items-center justify-center gap-2 border-t border-[var(--line-structural)] bg-[var(--surface)] px-4 py-3.5 text-center text-[14px] text-[var(--muted)]">
                <Ban size={16} className="shrink-0 text-[var(--danger)]" />
                The account is blocked by administration — messaging is unavailable
              </div>
            ) : activeChat.peer_blocked || activeChat.blocked_by_peer ? (
              <BlockedBar chat={activeChat} />
            ) : (
              <>
              {senderKey && me && !editing ? (
                <label className="relative z-20 mx-auto mb-1 flex min-w-0 max-w-[95%] items-center gap-2 rounded-full bg-[var(--surface)] px-3 py-1 text-[13px] shadow-sm">
                  <UserAvatar
                    name={signature === "self" ? me.display_name : activeChat.title ?? t("Channel")}
                    src={signature === "self" ? me.avatar_url : activeChat.avatar_url}
                    size={24}
                  />
                  <span className="shrink-0 text-[var(--muted)]">{signatureLabel}</span>
                  <select
                    aria-label={signatureLabel}
                    className="min-w-0 max-w-[45vw] truncate bg-[var(--surface)] font-semibold text-[var(--ink)]"
                    value={signature}
                    onChange={(event) => setPersonalFor(event.target.value === "self" ? senderKey : undefined)}
                  >
                    <option value="channel">{activeChat.title || t("Channel")}</option>
                    <option value="self">@{me.username} · {locale === "ru" ? "один раз" : "once"}</option>
                  </select>
                </label>
              ) : null}
              <MessageComposer
                ref={composer}
                onSubmit={(text, effect) => {
                  const body = text.trim();
                  if (!activeId || (!body && !attachment)) return;
                  if (!editing) setPersonalFor(undefined);
                  if (!editing && !attachment) {
                    sendText(activeId, body, effect);
                    return;
                  }
                  const editId = editing?.id;
                  const file = attachment?.file;
                  send.mutate({
                    chatId: activeId,
                    editing: Boolean(editing),
                    encrypted: encryptsOutbound,
                    senderId: me?.id,
                    sendToDestination: () => {
                      if (encryptsOutbound) throw new Error(t("This action is unavailable in an encrypted chat"));
                      return editId
                        ? api.editMessage(activeId, editId, body)
                        : api.sendMessageMedia(activeId, file!, body, replyTo?.id, signature);
                    }
                  });
                }}
                onPickFile={(file) => {
                  clearAttachment();
                  setPendingFile({
                    chatId: activeId,
                    file,
                    preview: URL.createObjectURL(file),
                    /* Decided from the upload's declared type, the same way the API decides how to
                       store it — so the preview matches what will actually be sent. */
                    kind: file.type.startsWith("video/")
                      ? "video"
                      : file.type.startsWith("image/")
                        ? "image"
                        : "file"
                  });
                }}
                attachment={
                  attachment
                    ? {
                        name: attachment.file.name,
                        preview: attachment.preview,
                        kind: attachment.kind
                      }
                    : null
                }
                onClearAttachment={clearAttachment}
                editing={Boolean(editing)}
                pending={send.isPending}
                placeholder={isChannel ? t("Write a post") : undefined}
                allowAttachments={!encryptsOutbound}
                onTyping={isChannel ? undefined : notifyTyping}
                onGift={encryptsOutbound || isChannel ? undefined : () => setGiftOpen(true)}
                onDice={encryptsOutbound || isChannel ? undefined : () => dice.mutate()}
                onVoice={encryptsOutbound ? undefined : (take) => voiceNote.mutate(withSignature(take))}
                onSticker={encryptsOutbound ? undefined : (slug) => stickerSend.mutate(withSignature(slug))}
                onRound={encryptsOutbound ? undefined : (take) => roundSend.mutate(withSignature(take))}
                onPoll={encryptsOutbound ? undefined : (draft) => pollSend.mutate(withSignature(draft))}
              />
              </>
            )}
            {!encryptsOutbound && !isChannel ? (
              <ChatGiftSheet chat={activeChat} open={giftOpen} onOpenChange={setGiftOpen} />
            ) : null}
            <ChatReportSheet
              chatId={activeChat.id}
              messageId={report.messageId}
              subject={
                report.messageId
                  ? "Message in chat"
                  : isChannel
                    ? `${t("Channel")} «${activeChat.title ?? ""}»`
                  : activeChat.is_group
                    ? `Group «${activeChat.title ?? "untitled"}»`
                    : `Conversation with @${activeChat.participant?.username ?? ""}`
              }
              open={report.open}
              onOpenChange={(next) => setReport((current) => ({ ...current, open: next }))}
            />
            {isSecret ? (
              <SafetyNumberSheet
                open={ui.verifyKeys}
                onOpenChange={(open) => setUi({ verifyKeys: open })}
                peerName={activeChat.participant?.display_name ?? `@${activeChat.participant?.username ?? ""}`}
                safetyNumber={safetyNumber}
                safetyQr={safetyQr}
                verification={verification}
                onMarkVerified={markVerified}
                onReVerify={reVerify}
                keyHealth={keyHealth}
              />
            ) : null}
            <ChatAppearanceSheet
              open={ui.appearance}
              onOpenChange={(open) => setUi({ appearance: open })}
            />
            <ChatWallpaperSheet
              open={ui.wallpaper}
              onOpenChange={(open) => setUi({ wallpaper: open })}
            />
            <ForwardPicker
              open={!encryptsOutbound && ui.forwarding}
              onClose={() => setUi({ forwarding: false })}
              fromChatId={activeChat.id}
              messageIds={ui.picked}
              onDone={() => setUi({ selecting: false, picked: [], forwarding: false })}
            />
          </section>
        ) : null}

        {/* About the chat: a third pane beside the conversation on wide screens, as in the
            reference; a full-screen page on a phone. */}
        {activeChat && isChannel ? (
          ui.info ? <ChatChannelInfo key={activeChat.id} chat={activeChat} username={me?.username} onClose={() => setUi({ info: false })} /> : null
        ) : activeChat ? (
          <ChatInfoPanel
            chat={activeChat}
            open={ui.info}
            onClose={() => setUi({ info: false })}
            onJump={jumpToMessage}
            onSendGift={() => setGiftOpen(true)}
            onVerifyKeys={() => setUi({ info: false, verifyKeys: true })}
          />
        ) : null}
      </div>
    </div>
  );
}


/**
 * What stands where the composer would be in a closed conversation.
 *
 * My own block is undoable right here, which is where anyone would look for it. Their block is
 * not mine to lift, so the bar says plainly why there is nothing to type into — the send would
 * be refused anyway, and a dead field explains nothing.
 */
function BlockedBar({ chat }: { chat: Chat }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const peer = chat.participant?.username;
  const unblock = useMutation({
    mutationFn: () => api.unblockUser(peer!),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chats"] }),
        queryClient.invalidateQueries({ queryKey: ["chat-info", chat.id] }),
        queryClient.invalidateQueries({ queryKey: ["profile", peer] })
      ]);
      notify(result.detail, { variant: "success", detail: "The conversation is open again" });
    },
    onError: (error: Error) =>
      notify("Couldn't unblock", { variant: "error", detail: error.message })
  });

  return (
    <div className="relative z-20 flex-none border-t border-[var(--line)] bg-[var(--surface)] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
      {chat.peer_blocked ? (
        <>
          <p className="m-0 mb-2 flex items-center justify-center gap-1.5 text-[13px] text-[var(--muted)]">
            <Ban size={14} className="text-[var(--danger)]" />
            You blocked {chat.participant?.display_name ?? "this user"}
          </p>
          <button
            type="button"
            onClick={() => unblock.mutate()}
            disabled={unblock.isPending || !peer}
            className="min-h-11 w-full rounded-[14px] text-[15px] font-bold text-[var(--danger)] transition active:scale-[0.99] disabled:opacity-50"
            style={{ background: "rgba(239,68,68,.14)" }}
          >
            {unblock.isPending ? "Unblocking…" : "Unblock"}
          </button>
        </>
      ) : (
        <p className="m-0 flex min-h-11 items-center justify-center gap-1.5 text-center text-[13px] text-[var(--muted)]">
          <Ban size={14} className="flex-none" />
          You can&apos;t message this user
        </p>
      )}
    </div>
  );
}

/**
 * One action in the selection bar: a glyph over its name, disabled until something is picked.
 */
function SelectionAction({
  icon: Icon,
  label,
  onClick,
  disabled,
  danger = false
}: {
  icon: typeof Copy;
  label: string;
  onClick: () => void;
  disabled: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] text-[12px] transition active:bg-white/[0.06] disabled:opacity-40 ${
        danger ? "text-[var(--danger)]" : "text-[var(--ink)]"
      }`}
    >
      <Icon size={20} />
      {label}
    </button>
  );
}

/**
 * The reference's jump button: a round action above the composer carrying the number of
 * messages that arrived while the reader was further up the thread.
 */
function JumpToBottom({
  show,
  unseen,
  onJump
}: {
  show: boolean;
  unseen: number;
  onJump: () => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <AnimatePresence>
      {show ? (
        <motion.button
          type="button"
          onClick={onJump}
          initial={reduceMotion ? undefined : { opacity: 0, y: 12, scale: 0.9 }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: 12, scale: 0.9 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          aria-label={unseen ? `Down, ${unseen} new` : "Down"}
          className="chat-jump absolute bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-3 z-30 grid size-11 place-items-center rounded-full bg-[var(--surface-raised)] text-[var(--ink)] shadow-[0_6px_20px_rgba(0,0,0,.45)]"
        >
          <ArrowDown size={20} />
          {unseen ? (
            <span
              className="absolute -top-1 right-0 inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1 text-[11px] font-bold text-white"
              style={{ background: "var(--primary)" }}
            >
              {unseen > 99 ? "99+" : unseen}
            </span>
          ) : null}
        </motion.button>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Pinned message bar under the topbar, matching the reference: pin glyph, accent strip,
 * accent title, one-line preview, and a round unpin button. The bar itself jumps to the
 * message, which is the only way to reach a pin far up the thread.
 */
function PinnedBar({
  message,
  chatId,
  onJump
}: {
  message: Message;
  chatId: string;
  onJump: () => void;
}) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const unpin = useMutation({
    mutationFn: () => api.pinMessage(chatId, message.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["messages", chatId] });
      notify("Message unpinned", { variant: "success" });
    },
    onError: (error: Error) =>
      notify("Couldn't unpin", { variant: "error", detail: error.message })
  });
  return (
    <div className="chat-pinned-bar">
      <Pin size={18} className="flex-none text-[var(--muted)]" />
      <span aria-hidden className="chat-pinned-strip" />
      <button
        type="button"
        onClick={onJump}
        className="min-w-0 flex-1 border-0 bg-transparent p-0 text-left"
      >
        <span className="block text-[14px] leading-tight text-[var(--primary-strong)]">
          Pinned message
        </span>
        <span className="block truncate text-[14px] leading-tight text-[var(--muted)]">
          {message.content}
        </span>
      </button>
      <button
        type="button"
        onClick={() => unpin.mutate()}
        disabled={unpin.isPending}
        className="icon-button !size-8 flex-none"
        aria-label="Unpin"
      >
        <X size={18} />
      </button>
    </div>
  );
}

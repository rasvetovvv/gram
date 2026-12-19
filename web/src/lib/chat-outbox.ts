export type QueuedText = {
  id: string;
  chatId: string;
  text: string;
  sendAs?: "channel" | "self";
  createdAt: string;
  replyToId: string | null;
  effect: string | null;
};

const PREFIX = "gram:chat-outbox:";
const CHANGE = "gram:chat-outbox";

export function subscribeToChatOutbox(change: () => void) {
  window.addEventListener(CHANGE, change);
  window.addEventListener("storage", change);
  return () => {
    window.removeEventListener(CHANGE, change);
    window.removeEventListener("storage", change);
  };
}

export function chatOutboxSnapshot(userId: string | undefined) {
  if (!userId) return "{}";
  try {
    const userPrefix = `${PREFIX}${userId}:`;
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(userPrefix)).sort();
    return `{${keys.map((key) =>
      `${JSON.stringify(key.slice(userPrefix.length))}:${localStorage.getItem(key) ?? "null"}`
    ).join(",")}}`;
  } catch {
    return "{}";
  }
}

export function parseChatOutbox(snapshot: string): Record<string, QueuedText> {
  try {
    const data: unknown = JSON.parse(snapshot);
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([id, item]) =>
      item && item.id === id && typeof item.chatId === "string" &&
      (item.sendAs === undefined || item.sendAs === "self" || item.sendAs === "channel") &&
      typeof item.text === "string" && item.text.length <= 16000 &&
      typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt)) &&
      (item.replyToId === null || typeof item.replyToId === "string") &&
      (item.effect === null || typeof item.effect === "string")
    ));
  } catch {
    return {};
  }
}

export function putQueuedText(userId: string, id: string, draft?: QueuedText) {
  try {
    const key = `${PREFIX}${userId}:${id}`;
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    window.dispatchEvent(new Event(CHANGE));
    return true;
  } catch {
    return false;
  }
}

export function clearChatOutbox(userId: string) {
  try {
    const userPrefix = `${PREFIX}${userId}:`;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(userPrefix)) localStorage.removeItem(key);
    }
    window.dispatchEvent(new Event(CHANGE));
  } catch {
    // The browser may already have disabled access to its storage.
  }
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { chatOutboxSnapshot, clearChatOutbox, parseChatOutbox, putQueuedText, type QueuedText } from "./chat-outbox";

describe("chat outbox", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps queued text after reload and clears only the signed-out account", () => {
    const data: Record<string, string> = {};
    Object.defineProperties(data, {
      getItem: { value: (key: string) => data[key] ?? null },
      setItem: { value: (key: string, value: string) => { data[key] = value; } },
      removeItem: { value: (key: string) => { delete data[key]; } }
    });
    vi.stubGlobal("localStorage", data);
    vi.stubGlobal("window", new EventTarget());
    const draft: QueuedText = {
      id: "draft-1", chatId: "chat-1", text: "hello", createdAt: "2026-01-01T10:00:00Z",
      replyToId: null, effect: null
    };
    expect(putQueuedText("alex", draft.id, draft)).toBe(true);
    expect(putQueuedText("sam", draft.id, { ...draft, text: "different account" })).toBe(true);
    expect(parseChatOutbox(chatOutboxSnapshot("alex"))).toEqual({ [draft.id]: draft });
    expect(parseChatOutbox(chatOutboxSnapshot("sam"))[draft.id].text).toBe("different account");
    clearChatOutbox("alex");
    expect(parseChatOutbox(chatOutboxSnapshot("alex"))).toEqual({});
    expect(parseChatOutbox(chatOutboxSnapshot("sam"))[draft.id].text).toBe("different account");
  });
});

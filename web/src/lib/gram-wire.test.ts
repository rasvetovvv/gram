import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "./api";
import {
  RecordLayer,
  fetchWireTicket,
  gramWireEndpoint,
  gramWireFailureClass,
  gramWireIdentityPins,
  gramWireRetryDelay,
  gramWireResumeCursor,
  gramWireRolloutAllowsBrowser,
  gramWireSocialEventType
} from "./gram-wire";

describe("GRAM Wire browser protocol contract", () => {
  it("accepts the server resume_cursor response and not the obsolete resume boolean", () => {
    expect(
      gramWireResumeCursor({ type: "ready", body: { resume_cursor: 42n } })
    ).toBe(42n);
    expect(
      gramWireResumeCursor({ type: "ready", body: { resume_cursor: 0 } })
    ).toBe(0n);
    expect(gramWireResumeCursor({ type: "ready", body: { resume: true } })).toBeNull();
  });

  it("rejects cursors outside Redis signed sequence range", () => {
    expect(() =>
      gramWireResumeCursor({
        type: "ready",
        body: { resume_cursor: 9_223_372_036_854_775_808n }
      })
    ).toThrow("invalid resume cursor");
  });

  it("keeps diagnostics coarse and payload-free", () => {
    expect(gramWireFailureClass(new Error("GRAM Wire ticket request failed"))).toBe(
      "authentication"
    );
    expect(gramWireFailureClass(new Error("invalid envelope"))).toBe("protocol");
    expect(gramWireFailureClass(new Error("secret payload value"))).toBe("internal");
  });

  it("retries a temporary ticket failure but stops after an authorization refusal", async () => {
    const ticket = vi.spyOn(api, "issueWireTicket")
      .mockRejectedValueOnce(new ApiError(503, "not available"))
      .mockRejectedValueOnce(new ApiError(403, "denied"))
      .mockResolvedValueOnce({ ticket: "authenticated-ticket" });

    try {
      const channelBinding = new Uint8Array(32);
      await expect(fetchWireTicket(channelBinding).catch(
        (error) => gramWireRetryDelay(gramWireFailureClass(error), 0)
      )).resolves.toBe(1000);
      await expect(fetchWireTicket(channelBinding).catch(
        (error) => gramWireRetryDelay(gramWireFailureClass(error), 0)
      )).resolves.toBeUndefined();
      await expect(fetchWireTicket(channelBinding)).resolves.toBe("authenticated-ticket");
    } finally {
      ticket.mockRestore();
    }
  });

  it("keeps Wire disabled unless an explicitly canary-only browser opts in", () => {
    expect(gramWireRolloutAllowsBrowser(false, true, "1")).toBe(false);
    expect(gramWireRolloutAllowsBrowser(true, true, null)).toBe(false);
    expect(gramWireRolloutAllowsBrowser(true, true, "0")).toBe(false);
    expect(gramWireRolloutAllowsBrowser(true, true, "1")).toBe(true);
    expect(gramWireRolloutAllowsBrowser(true, false, null)).toBe(true);
  });

  it("allows WSS remotely and limits plaintext WebSockets to local development", () => {
    expect(gramWireEndpoint("wss://example.test/wire")).toBe("wss://example.test/wire");
    for (const address of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(gramWireEndpoint(`ws://${address}:4001/wire`)).toBe(`ws://${address}:4001/wire`);
    }
    for (const endpoint of ["ws://example.test/wire", "https://example.test/wire", "wss://example.test/wire#fragment"]) {
      expect(() => gramWireEndpoint(endpoint)).toThrow("invalid GRAM Wire transport URL");
    }
  });

  it("keeps overlapping AES-GCM writes in sequence through the socket boundary", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const prefix = new Uint8Array([1, 2, 3, 4]);
    const records = new RecordLayer(key, key, prefix, prefix);
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    const gate = Promise.withResolvers<void>();
    const writes: Uint8Array[] = [];
    const mock = vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...args) => {
      await gate.promise;
      return encrypt(...args);
    });

    try {
      const first = records.send(Uint8Array.of(10), (frame) => writes.push(frame));
      const second = records.send(Uint8Array.of(20), (frame) => writes.push(frame));
      await Promise.resolve();
      expect(mock).toHaveBeenCalledTimes(1);
      expect(writes).toHaveLength(0);
      gate.resolve();
      await Promise.all([first, second]);
    } finally {
      gate.resolve();
      mock.mockRestore();
    }

    for (const [index, frame] of writes.entries()) {
      const sequence = BigInt(index + 1);
      expect(new DataView(frame.buffer, frame.byteOffset).getBigUint64(0)).toBe(sequence);
      const { iv, additionalData } = recordAuthentication(prefix, 1, sequence);
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData }, key, new Uint8Array(frame.subarray(8))
      );
      expect(new Uint8Array(plain)).toEqual(Uint8Array.of(Number(sequence) * 10));
    }
    expect(writes).toHaveLength(2);
  });

  it("keeps the receive counter unchanged after failed authentication and rejects repeats", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const prefix = new Uint8Array([5, 6, 7, 8]);
    const records = new RecordLayer(key, key, prefix, prefix);
    const { iv, additionalData } = recordAuthentication(prefix, 2, 1n);
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData }, key, Uint8Array.of(42)
    );
    const frame = new Uint8Array(encrypted.byteLength + 8);
    new DataView(frame.buffer).setBigUint64(0, 1n);
    frame.set(new Uint8Array(encrypted), 8);
    const corrupted = frame.slice();
    corrupted[corrupted.length - 1] ^= 1;
    await expect(records.open(corrupted)).rejects.toThrow();
    await expect(records.open(frame)).resolves.toEqual(Uint8Array.of(42));
    await expect(records.open(frame)).rejects.toThrow("invalid frame sequence");
  });

  it("maps every durable chat event to the existing chat_activity contract", () => {
    for (const eventType of [
      "chat.message_created",
      "chat.message_edited",
      "chat.message_deleted",
      "chat.message_reacted",
      "chat.message_pinned",
      "chat.read"
    ]) {
      expect(gramWireSocialEventType(eventType)).toBe("chat_activity");
    }
    expect(gramWireSocialEventType("post_updated")).toBe("post_updated");
  });

  it("passes every durable social event through under the name the screens listen for", () => {
    // feed-view and post-comments switch on these exact strings, so a Wire frame has to arrive
    // spelled the same way the legacy socket spelled it or the screen silently ignores it.
    for (const eventType of [
      "post_created",
      "post_updated",
      "post_deleted",
      "post_reacted",
      "comment_created",
      "comment_updated",
      "comment_deleted",
      "comment_reacted"
    ]) {
      expect(gramWireSocialEventType(eventType)).toBe(eventType);
    }
  });

  it("trusts the primary identity pin plus every rotated pin, newest first, deduplicated", () => {
    const primary = process.env.NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEY_B64;
    const extra = process.env.NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEYS_B64;
    afterEachRestore.push(() => {
      restoreEnv("NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEY_B64", primary);
      restoreEnv("NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEYS_B64", extra);
    });

    process.env.NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEY_B64 = "newKey";
    process.env.NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEYS_B64 = " oldKey , newKey ,olderKey";
    // Primary comes first, whitespace is trimmed, and the duplicate of the primary is dropped so
    // rotation can add the previous key without listing the same pin twice.
    expect(gramWireIdentityPins()).toEqual(["newKey", "oldKey", "olderKey"]);

    process.env.NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEY_B64 = "solo";
    delete process.env.NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEYS_B64;
    expect(gramWireIdentityPins()).toEqual(["solo"]);

    delete process.env.NEXT_PUBLIC_GRAM_WIRE_IDENTITY_PUBLIC_KEY_B64;
    expect(gramWireIdentityPins()).toEqual([]);
  });
});

const afterEachRestore: Array<() => void> = [];

function recordAuthentication(prefix: Uint8Array, direction: 1 | 2, sequence: bigint) {
  const iv = new Uint8Array(12);
  iv.set(prefix);
  new DataView(iv.buffer).setBigUint64(4, sequence);
  const additionalData = new Uint8Array(15);
  additionalData.set([0x47, 0x52, 0x4d, 0x31, 0, 1, direction]);
  new DataView(additionalData.buffer).setBigUint64(7, sequence);
  return { iv, additionalData };
}

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

afterEach(() => {
  while (afterEachRestore.length) afterEachRestore.pop()?.();
});

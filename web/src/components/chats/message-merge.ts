import type { Message } from "@/lib/types";
import { looksLikeEnvelope, looksLikeGroupEnvelope } from "@/lib/e2ee/envelope-detect";

/** True for an E2EE ciphertext body (1:1 ratchet envelope or group sender-key envelope). */
function isCiphertextBody(body: string | undefined): boolean {
  return looksLikeEnvelope(body) || looksLikeGroupEnvelope(body);
}

/**
 * Fold one message into a cached thread, optimistic rows included.
 *
 * A message I sent appears twice unless something reconciles the two copies: once as the
 * optimistic bubble drawn on submit, and again as the server's row arriving over the socket or
 * from the mutation's response. They carry different ids, so identity is re-established by
 * content: the pending row is *replaced* rather than appended to, and its `client_key` is
 * carried onto the server row so the list keeps drawing it under the same key. Without that the
 * swap is an unmount plus a remount, and the bubble visibly blinks.
 *
 * Secret chats complicate this: the optimistic bubble holds PLAINTEXT while the server echo holds
 * the CIPHERTEXT envelope, so a content match never succeeds. Own messages are sent and echoed in
 * order, so the oldest still-pending own row is reconciled instead, and the optimistic plaintext
 * is kept as the visible body so the bubble never flashes ciphertext before the decrypt catches up.
 */
export function mergeMessage(current: Message[], incoming: Message): Message[] {
  const index = current.findIndex((item) => item.id === incoming.id);
  if (index >= 0) {
    const existing = current[index];
    // Guard against re-ciphering a row we already folded to plaintext: when a later copy of the
    // SAME message (socket echo, poll) arrives carrying the ciphertext envelope, keep the plaintext
    // body we are already showing. Otherwise the bubble flips back to "🔒 …" after the first decrypt.
    const keepBody = isCiphertextBody(incoming.content) && !isCiphertextBody(existing.content);
    const next = current.slice();
    next[index] = {
      ...existing,
      ...incoming,
      content: keepBody ? existing.content : incoming.content,
      // `read` is the sender's business and can arrive blank; keep what the last poll knew.
      read: incoming.read ?? existing.read,
      client_key: existing.client_key ?? incoming.client_key,
      pending: false
    };
    return next;
  }
  if (incoming.is_mine) {
    const text = incoming.content.trim();
    // Plaintext chats: the optimistic bubble and the echo carry the same text, so match on it.
    let waiting = current.findIndex(
      (item) => item.pending && item.is_mine && item.content.trim() === text
    );
    // Secret chats: no content match is possible (plaintext vs ciphertext). Reconcile the oldest
    // still-pending own row — this stops a secret message appearing twice and flickering.
    if (waiting < 0) {
      waiting = current.findIndex((item) => item.pending && item.is_mine);
    }
    if (waiting >= 0) {
      const next = current.slice();
      next[waiting] = {
        ...incoming,
        // Keep the optimistic plaintext visible: `messages` would otherwise briefly hold the
        // ciphertext for this id until the per-message decrypt effect runs — the "🔒 …" flash.
        // The persisted own-plaintext store keeps it stable across a reload too.
        content: current[waiting].content,
        client_key: current[waiting].client_key ?? incoming.client_key,
        pending: false
      };
      return next;
    }
  }
  return [...current, { ...incoming, pending: false }];
}

/**
 * Lay a freshly fetched window of the newest messages over the cached thread, without changing
 * the identity of any bubble already on screen.
 *
 * A refetch answers with plain server rows: no `client_key`, and none of the pages of history the
 * reader already scrolled back through. Swapping the cache for that answer re-keyed every bubble
 * that started optimistic — an unmount plus a remount, so a just-sent message faded out and slid
 * back in, which read as lag after pressing send — and threw older pages away. Here:
 * - pages above the window are kept;
 * - a row the cache already knows keeps its `client_key` (and its decrypted body);
 * - a row still pending is folded onto its server copy by text, or kept at the foot if the
 *   server has not answered for it yet.
 */
export function reconcileWindow(cached: Message[], fresh: Message[]): Message[] {
  const firstFresh = fresh[0]?.created_at;
  const older = firstFresh
    ? cached.filter((item) => !item.pending && item.created_at < firstFresh)
    : [];
  const known = new Map(
    cached.filter((item) => !item.pending && item.client_key).map((item) => [item.id, item])
  );
  let next = fresh.map((item) => {
    const before = known.get(item.id);
    if (!before) return item;
    const keepBody = isCiphertextBody(item.content) && !isCiphertextBody(before.content);
    return {
      ...item,
      client_key: before.client_key,
      content: keepBody ? before.content : item.content
    };
  });
  for (const pending of cached.filter((item) => item.pending)) {
    const text = pending.content.trim();
    const match = next.findIndex(
      (item) => item.is_mine && !item.client_key && item.content.trim() === text
    );
    if (match >= 0) {
      next[match] = { ...next[match], client_key: pending.client_key };
    } else {
      next = [...next, pending];
    }
  }
  return older.length ? [...older, ...next] : next;
}

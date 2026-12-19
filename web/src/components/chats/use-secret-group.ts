"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { Chat, Message } from "@/lib/types";
import { e2eeManager } from "@/lib/e2ee/manager";
import { GROUP_KEY_DISTRIBUTION_MARKER } from "@/lib/e2ee/group-wire";
import { looksLikeEnvelope, looksLikeGroupEnvelope } from "@/lib/e2ee/envelope-detect";
import { VAULT_KEYS, vaultGet, vaultPut } from "@/lib/e2ee/vault";

async function withPreparedGroup<T>(
  chatId: string,
  userId: string,
  run: (manager: ReturnType<typeof e2eeManager>, revision: string) => Promise<T>
): Promise<T> {
  if (!navigator.locks) throw new Error("e2ee: secure browser locking unavailable");
  return navigator.locks.request(`gram-e2ee-group-roster:${userId}:${chatId}`, async () => {
    const { members, revision } = await api.chatMembers(chatId);
    const peers = new Map(
      members.filter(({ user }) => user.id !== userId).map(({ user }) => [user.id, user.username])
    );
    const manager = e2eeManager(userId);
    await manager.ensureDevice();

    const revisionKey = `${VAULT_KEYS.groupSender(userId, chatId)}:roster`;
    if ((await vaultGet<string>(revisionKey)) !== revision) {
      await manager.rotateGroupOnMembershipChange(chatId);
      await vaultPut(revisionKey, revision);
    }

    await manager.distributeGroupKeys(chatId, userId, peers.keys(), async (peerUserId, wire) => {
      const username = peers.get(peerUserId);
      if (!username) throw new Error("e2ee: unknown group member");
      const secretChat = await api.secretChat(username);
      const encrypted = await manager.encrypt(secretChat.id, username, wire);
      await api.sendMessage(secretChat.id, encrypted);
    });
    return run(manager, revision);
  });
}

/**
 * Wires a SECRET GROUP (is_group && is_secret) to the sender-key E2EE engine.
 *
 * Each member distributes their secret sender-chain key and public verification key through the
 * authenticated pairwise secret channels. The server then relays one ciphertext to the group.
 * This hook:
 *   - on open, ensures this browser has a device and hands our sender key to members who lack it;
 *   - decrypts inbound group ciphertext per sender (showing a "waiting for key" marker until that
 *     sender's key has arrived over the pairwise channel);
 *   - encrypts outgoing text into the group wire envelope before send.
 *
 * For any non-secret-group chat it is a transparent pass-through (isSecretGroup === false).
 */
export function useSecretGroup(
  activeChat: Chat | undefined,
  currentUserId: string | undefined,
  messages: Message[],
  chats: Chat[]
) {
  const isSecretGroup = Boolean(activeChat?.is_group && activeChat?.is_secret);
  const chatId = activeChat?.id;
  const memberCount = activeChat?.members_count;

  const [decrypted, setDecrypted] = useState<{
    chatId: string;
    userId: string;
    bodies: Record<string, string>;
  } | null>(null);
  const plaintextById =
    decrypted && decrypted.chatId === chatId && decrypted.userId === currentUserId
      ? decrypted.bodies
      : undefined;

  // Prepare on open as well as before every send. Send preparation always reads the current roster.
  useEffect(() => {
    if (!isSecretGroup || !currentUserId || !chatId) return;
    void withPreparedGroup(chatId, currentUserId, async () => {}).catch(() => {
      // Transient preparation errors are retried on send or when reopening the group.
    });
  }, [isSecretGroup, currentUserId, chatId, memberCount]);

  // Recover sender keys through the established pairwise encryption channel without marking that
  // conversation read. Missing keys are retried when the chat list or message window changes.
  useEffect(() => {
    if (!isSecretGroup || !currentUserId || !chatId) return;
    const manager = e2eeManager(currentUserId);
    const pairwise = new Map(
      chats.filter((chat) => chat.kind === "secret").map((chat) => [chat.participant?.id, chat.id])
    );
    const syncedSenders = new Set<string>();
    let cancelled = false;
    (async () => {
      const bodies: Record<string, string> = {};
      for (const message of messages) {
        if (cancelled) return;
        if (message.service || message.pending || !looksLikeGroupEnvelope(message.content)) continue;
        try {
          bodies[message.id] = await manager.decryptGroup(
            chatId, message.sender_id, message.content, message.id
          );
          continue;
        } catch {
          // No authenticated group plaintext yet. Try to bring in this sender's key once.
        }
        const peerChatId = pairwise.get(message.sender_id);
        if (!peerChatId || syncedSenders.has(message.sender_id)) continue;
        syncedSenders.add(message.sender_id);
        try {
          const incoming = await api.messages(peerChatId, { markRead: false });
          for (const handoff of incoming) {
            if (cancelled) return;
            if (handoff.sender_id !== message.sender_id || !looksLikeEnvelope(handoff.content)) continue;
            await manager.decrypt(peerChatId, handoff.content, handoff.sender_id, handoff.id).catch(() => {
              // Older non-decryptable records do not prevent later handoffs in the same window.
            });
          }
          bodies[message.id] = await manager.decryptGroup(
            chatId, message.sender_id, message.content, message.id
          );
        } catch {
          // The sender may be offline or the handoff may still be in flight.
        }
      }
      if (!cancelled && Object.keys(bodies).length) {
        setDecrypted((previous) => ({
          chatId,
          userId: currentUserId,
          bodies: {
            ...(previous?.chatId === chatId && previous.userId === currentUserId ? previous.bodies : {}),
            ...bodies
          }
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSecretGroup, currentUserId, chatId, messages, chats]);

  // Replace ciphertext with the decrypted body for rendering; hide a key-handshake message
  // entirely (it is plumbing that arrived in the thread, not something anyone wrote).
  const displayMessages = useMemo(() => {
    if (!isSecretGroup) return messages;
    return messages
      .map((message) => {
        if (message.service) return message;
        if (message.pending) return message; // optimistic bubble already holds plaintext
        const plaintext = plaintextById?.[message.id];
        if (plaintext !== undefined) return { ...message, content: plaintext };
        // Only a real undecrypted group envelope gets the lock placeholder; our own just-sent row
        // (already folded to plaintext) and non-envelope bodies are shown as-is.
        return looksLikeGroupEnvelope(message.content)
          ? { ...message, content: "🔒 Ожидание ключа отправителя…" }
          : message;
      })
      .filter((message) => message.content !== GROUP_KEY_DISTRIBUTION_MARKER);
  }, [isSecretGroup, messages, plaintextById]);

  /** Encrypt against the latest roster and pass its revision to the server with the ciphertext. */
  const encryptForSend = useCallback(
    async (text: string) => {
      if (!isSecretGroup || !currentUserId || !chatId) throw new Error("e2ee: group unavailable");
      return withPreparedGroup(chatId, currentUserId, async (manager, revision) => ({
        content: await manager.encryptGroup(chatId, currentUserId, text),
        revision
      }));
    },
    [isSecretGroup, currentUserId, chatId]
  );

  return { isSecretGroup, displayMessages, encryptForSend };
}

// High-level orchestration for GRAM secret-chat E2EE in the browser.
//
// This is the one module the UI talks to. It owns:
//   - ensuring this browser has a device with a published PUBLIC prekey bundle;
//   - opening an encrypted session with a peer (initiator side) and caching it;
//   - lazily accepting an inbound session from the first ciphertext (responder side);
//   - encrypting outgoing text and decrypting inbound envelopes for a secret chat;
//   - persisting all SECRET state through the device-local encrypted vault.
//
// Nothing here ever sends a private key or plaintext to the server. The server calls it makes go
// only to the public key-directory endpoints in api.ts.

import { api } from "../api";
import type { E2eeFetchedBundle } from "../types";
import {
  consumeOneTimePreKey,
  createDevice,
  publishableBundle,
  replenishOneTimePreKeys,
  rotateSignedPreKey,
  type DeviceState
} from "./device";
import { fromBase64, toBase64, type KeyPair } from "./primitives";
import { computeSafetyNumber, safetyNumberQrPayload, verificationStatus, type VerificationStatus } from "./fingerprint";
import { GroupSession, type GroupSessionState } from "./group-session";
import { GroupKeyCoordinator } from "./group-coordinator";
import {
  buildGroupKeyDistributionWire,
  buildGroupMessageWire,
  parseGroupKeyDistributionWire,
  parseGroupMessageWire,
  type GroupKeyDistributionEnvelope,
  GROUP_KEY_DISTRIBUTION_MARKER
} from "./group-wire";
import {
  InitiatorSession,
  ResponderSession,
  type EncryptedEnvelope,
  type SessionState
} from "./session";
import type { DeviceKeyMaterial } from "./x3dh";
import { VAULT_KEYS, vaultDelete, vaultGet, vaultPut, vaultPutMany } from "./vault";

const ONE_TIME_PREKEY_TARGET = 50;
const REPLENISH_THRESHOLD = 10;
const LOCAL_HISTORY_LIMIT = 500;
const encoder = new TextEncoder();
// A signed prekey is medium-lived: rotating it weekly limits how long a future compromise of one
// signed prekey can help an attacker start NEW sessions. Existing sessions are unaffected (the
// Double Ratchet has already moved past X3DH), so rotation is safe to do silently on load.
const SIGNED_PREKEY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Persisted, base64-encoded form of a device's own key material + one-time prekey pool. */
interface StoredDevice {
  devicePublicId: string;
  identityDhPrivate: string;
  identityDhPublic: string;
  identitySigningPrivate: string;
  identitySigningPublic: string;
  signedPreKeyId: number;
  signedPreKeyPrivate: string;
  signedPreKeyPublic: string;
  oneTimePreKeys: Record<number, { priv: string; pub: string }>;
  nextOneTimePreKeyId: number;
  // When the signed prekey was last rotated (epoch ms). Absent on devices created before rotation
  // existed; treated as "rotate now" so an old device gets a fresh signed prekey on next load.
  signedPreKeyRotatedAt?: number;
}

function serializeDevice(
  devicePublicId: string,
  device: DeviceState,
  signedPreKeyRotatedAt: number
): StoredDevice {
  const oneTimePreKeys: Record<number, { priv: string; pub: string }> = {};
  for (const [id, keyPair] of device.oneTimePreKeys) {
    oneTimePreKeys[id] = { priv: toBase64(keyPair.privateKey), pub: toBase64(keyPair.publicKey) };
  }
  return {
    devicePublicId,
    identityDhPrivate: toBase64(device.material.identityDh.privateKey),
    identityDhPublic: toBase64(device.material.identityDh.publicKey),
    identitySigningPrivate: toBase64(device.material.identitySigning.privateKey),
    identitySigningPublic: toBase64(device.material.identitySigning.publicKey),
    signedPreKeyId: device.material.signedPreKeyId,
    signedPreKeyPrivate: toBase64(device.material.signedPreKey.privateKey),
    signedPreKeyPublic: toBase64(device.material.signedPreKey.publicKey),
    oneTimePreKeys,
    nextOneTimePreKeyId: device.nextOneTimePreKeyId,
    signedPreKeyRotatedAt
  };
}

function deserializeDevice(stored: StoredDevice): {
  publicId: string;
  device: DeviceState;
  signedPreKeyRotatedAt: number;
} {
  const material: DeviceKeyMaterial = {
    identityDh: {
      privateKey: fromBase64(stored.identityDhPrivate),
      publicKey: fromBase64(stored.identityDhPublic)
    },
    identitySigning: {
      privateKey: fromBase64(stored.identitySigningPrivate),
      publicKey: fromBase64(stored.identitySigningPublic)
    },
    signedPreKey: {
      privateKey: fromBase64(stored.signedPreKeyPrivate),
      publicKey: fromBase64(stored.signedPreKeyPublic)
    },
    signedPreKeyId: stored.signedPreKeyId
  };
  const oneTimePreKeys = new Map<number, KeyPair>();
  for (const [id, pair] of Object.entries(stored.oneTimePreKeys)) {
    oneTimePreKeys.set(Number(id), {
      privateKey: fromBase64(pair.priv),
      publicKey: fromBase64(pair.pub)
    });
  }
  return {
    publicId: stored.devicePublicId,
    device: { material, oneTimePreKeys, nextOneTimePreKeyId: stored.nextOneTimePreKeyId },
    // Absent on pre-rotation devices: default to 0 (epoch) so they are seen as overdue and rotated.
    signedPreKeyRotatedAt: stored.signedPreKeyRotatedAt ?? 0
  };
}

/** Manages one user's E2EE state for the lifetime of a signed-in browser session. */
export class E2eeManager {
  private readonly userId: string;
  private devicePublicId = "";
  private device: DeviceState | null = null;
  // Epoch ms of the last signed-prekey rotation, so a stale one is refreshed on load.
  private signedPreKeyRotatedAt = 0;
  // A sender cannot decrypt its own outbound ciphertext (its sending chain is not its receiving
  // chain). When the server echoes our own message back, we look its plaintext up here by the
  // ciphertext bytes. Bounded so it cannot grow without limit within a session.
  private readonly ownPlaintext = new Map<string, string>();
  private readonly ownPlaintextOrder: string[] = [];

  constructor(userId: string) {
    this.userId = userId;
  }

  private withEncryptionState<T>(operation: () => Promise<T>): Promise<T> {
    // Each tab reloads from the same vault while holding the lock. In v1, a pairwise message
    // has a fixed nonce under a single-use key, so concurrent use of one chain is unsafe.
    if (!navigator.locks) throw new Error("e2ee: secure browser locking unavailable");
    return navigator.locks.request(`gram-e2ee:${this.userId}`, operation);
  }

  private rememberOwn(cacheKey: string, plaintext: string): void {
    if (this.ownPlaintext.has(cacheKey)) return;
    this.ownPlaintext.set(cacheKey, plaintext);
    this.ownPlaintextOrder.push(cacheKey);
    if (this.ownPlaintextOrder.length > LOCAL_HISTORY_LIMIT) {
      const evicted = this.ownPlaintextOrder.shift();
      if (evicted !== undefined) this.ownPlaintext.delete(evicted);
    }
  }

  /**
   * Persist our own outbound plaintext for a chat so the SENDER can still read their own messages
   * after a page reload. A sending-chain ciphertext cannot be decrypted by the receiving chain, so
   * without this the sender's own bubbles would come back as "undecryptable" on the next load.
   * Stored device-locally and encrypted-at-rest in the same vault as every other secret; bounded
   * to the most recent 500 messages per chat so it cannot grow without limit.
   */
  private async persistSend(
    chatId: string,
    ciphertext: string,
    plaintext: string,
    state: readonly [string, SessionState | GroupSessionState]
  ): Promise<void> {
    const key = VAULT_KEYS.ownMessages(this.userId, chatId);
    const stored = (await vaultGet<Record<string, string>>(key)) ?? {};
    stored[ciphertext] = plaintext;
    const keys = Object.keys(stored);
    if (keys.length > LOCAL_HISTORY_LIMIT) {
      // Drop the oldest insertions (object key order is insertion order for string keys).
      for (const old of keys.slice(0, keys.length - LOCAL_HISTORY_LIMIT)) delete stored[old];
    }
    await vaultPutMany([state, [key, stored]]);
    this.rememberOwn(JSON.stringify([chatId, ciphertext]), plaintext);
  }

  /** Our own plaintext for a ciphertext in this chat, from memory or the persisted vault copy. */
  private async ownPlaintextFor(chatId: string, ciphertext: string): Promise<string | undefined> {
    const cacheKey = JSON.stringify([chatId, ciphertext]);
    const inMemory = this.ownPlaintext.get(cacheKey);
    if (inMemory !== undefined) return inMemory;
    const stored = await vaultGet<Record<string, string>>(VAULT_KEYS.ownMessages(this.userId, chatId));
    const value = stored?.[ciphertext];
    if (value !== undefined) this.rememberOwn(cacheKey, value);
    return value;
  }

  private async receivedMessageKey(
    chatId: string,
    messageId: string,
    senderId: string,
    ciphertext: string
  ): Promise<string> {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      encoder.encode(JSON.stringify([messageId, senderId, ciphertext]))
    );
    return VAULT_KEYS.receivedMessage(this.userId, chatId, toBase64(new Uint8Array(digest)));
  }

  // A receiving key is single-use. Keep a bounded local copy of the displayed text so reloading
  // the thread does not require replaying ciphertext or retaining old keys. Group key handoffs
  // are stored as the hide marker only, never as raw key distribution plaintext.
  private async persistReceived(
    chatId: string,
    recordId: string,
    plaintext: string,
    changes: ReadonlyArray<readonly [string, unknown]>
  ): Promise<void> {
    const indexId = VAULT_KEYS.receivedMessages(this.userId, chatId);
    const index = (await vaultGet<string[]>(indexId)) ?? [];
    index.push(recordId);
    const expired = index.splice(0, Math.max(0, index.length - LOCAL_HISTORY_LIMIT));
    await vaultPutMany([...changes, [recordId, plaintext], [indexId, index]], expired);
  }

  /** Load-or-create this browser's device and make sure its public bundle is on the server. */
  async ensureDevice(): Promise<void> {
    await this.withEncryptionState(() => this.loadDevice());
  }

  private async loadDevice(): Promise<void> {
    const stored = await vaultGet<StoredDevice>(VAULT_KEYS.device(this.userId));
    if (stored) {
      const { publicId, device, signedPreKeyRotatedAt } = deserializeDevice(stored);
      this.devicePublicId = publicId;
      this.device = device;
      this.signedPreKeyRotatedAt = signedPreKeyRotatedAt;
      await this.rotateSignedPreKeyIfStale();
      await this.replenishIfLow();
      return;
    }
    // First run on this browser: mint a device, persist its secrets, publish only public material.
    const device = createDevice(ONE_TIME_PREKEY_TARGET);
    const devicePublicId = crypto.randomUUID();
    this.devicePublicId = devicePublicId;
    this.device = device;
    this.signedPreKeyRotatedAt = Date.now();
    await this.persistDevice();
    await this.publishBundle();
  }

  private async persistDevice(): Promise<void> {
    if (!this.device) return;
    await vaultPut(
      VAULT_KEYS.device(this.userId),
      serializeDevice(this.devicePublicId, this.device, this.signedPreKeyRotatedAt)
    );
  }

  /**
   * Rotate the signed prekey when it is older than the max age. Only the signed prekey (and its
   * signature) change; the identity keys and already-established sessions are untouched, so this
   * is safe to run silently on load. The rotated PUBLIC bundle is re-published so new initiators
   * use the fresh signed prekey.
   */
  private async rotateSignedPreKeyIfStale(): Promise<void> {
    if (!this.device) return;
    if (Date.now() - this.signedPreKeyRotatedAt < SIGNED_PREKEY_MAX_AGE_MS) return;
    const rotated = rotateSignedPreKey(this.device);
    this.device = {
      material: rotated.material,
      oneTimePreKeys: this.device.oneTimePreKeys,
      nextOneTimePreKeyId: this.device.nextOneTimePreKeyId
    };
    this.signedPreKeyRotatedAt = Date.now();
    await this.persistDevice();
    await this.publishBundle();
  }

  /** Days until the signed prekey is next due for rotation (0 = due now). Null if no device yet. */
  async signedPreKeyAgeDays(): Promise<number | null> {
    await this.ensureDevice();
    if (!this.signedPreKeyRotatedAt) return 0;
    return Math.floor((Date.now() - this.signedPreKeyRotatedAt) / (24 * 60 * 60 * 1000));
  }

  /** How many one-time prekeys this device still holds locally (its unconsumed pool). */
  async oneTimePreKeyPoolSize(): Promise<number> {
    await this.ensureDevice();
    return this.device?.oneTimePreKeys.size ?? 0;
  }

  /**
   * A compact health summary of this device's key material for a settings/security panel:
   * the one-time prekey pool size, its target, whether a top-up is due, and the signed-prekey age.
   */
  async keyHealth(): Promise<{
    oneTimePreKeys: number;
    target: number;
    lowThreshold: number;
    low: boolean;
    signedPreKeyAgeDays: number;
    signedPreKeyMaxAgeDays: number;
  }> {
    await this.ensureDevice();
    const pool = this.device?.oneTimePreKeys.size ?? 0;
    const ageDays = this.signedPreKeyRotatedAt
      ? Math.floor((Date.now() - this.signedPreKeyRotatedAt) / (24 * 60 * 60 * 1000))
      : 0;
    return {
      oneTimePreKeys: pool,
      target: ONE_TIME_PREKEY_TARGET,
      lowThreshold: REPLENISH_THRESHOLD,
      low: pool < REPLENISH_THRESHOLD,
      signedPreKeyAgeDays: ageDays,
      signedPreKeyMaxAgeDays: Math.floor(SIGNED_PREKEY_MAX_AGE_MS / (24 * 60 * 60 * 1000))
    };
  }

  private async publishBundle(): Promise<void> {
    if (!this.device) throw new Error("e2ee: device not initialised");
    const bundle = publishableBundle(this.device, true);
    const oneTimePrekeys = [];
    for (const [id, keyPair] of this.device.oneTimePreKeys) {
      oneTimePrekeys.push({ id, public_key: toBase64(keyPair.publicKey) });
    }
    await api.publishE2eeBundle({
      device_public_id: this.devicePublicId,
      identity_dh_public: toBase64(this.device.material.identityDh.publicKey),
      identity_signing_public: toBase64(this.device.material.identitySigning.publicKey),
      signed_prekey_id: this.device.material.signedPreKeyId,
      signed_prekey_public: toBase64(this.device.material.signedPreKey.publicKey),
      signed_prekey_signature: toBase64(bundle.signedPreKeySignature),
      one_time_prekeys: oneTimePrekeys
    });
  }

  private async replenishIfLow(): Promise<void> {
    if (!this.device) return;
    if (this.device.oneTimePreKeys.size >= REPLENISH_THRESHOLD) return;
    const minted = replenishOneTimePreKeys(
      this.device,
      ONE_TIME_PREKEY_TARGET - this.device.oneTimePreKeys.size
    );
    await this.persistDevice();
    if (minted.length > 0) {
      await api.replenishE2eePrekeys(
        this.devicePublicId,
        minted.map((prekey) => ({ id: prekey.id, public_key: prekey.publicKey }))
      );
    }
  }

  /** Start a new pairwise session while holding the encryption-state lock. */
  private async startSession(peerUsername: string): Promise<InitiatorSession> {
    await this.loadDevice();
    const response = await api.startE2eeSession(peerUsername);
    const bundle = pickBundle(response.devices);
    if (!bundle || !this.device) throw new Error("e2ee: peer has no encryption device");
    return new InitiatorSession(
      this.device.material.identityDh,
      this.device.material.identitySigning.publicKey,
      {
        identityDhPublic: fromBase64(bundle.identity_dh_public),
        identitySigningPublic: fromBase64(bundle.identity_signing_public),
        signedPreKeyId: bundle.signed_prekey_id,
        signedPreKeyPublic: fromBase64(bundle.signed_prekey_public),
        signedPreKeySignature: fromBase64(bundle.signed_prekey_signature),
        ...(bundle.one_time_prekey_id !== null && bundle.one_time_prekey_public
          ? {
              oneTimePreKeyId: bundle.one_time_prekey_id,
              oneTimePreKeyPublic: fromBase64(bundle.one_time_prekey_public)
            }
          : {})
      }
    );
  }

  /** Encrypt outgoing plaintext for a secret chat into the wire envelope (as JSON string). */
  async encrypt(chatId: string, peerUsername: string, plaintext: string): Promise<string> {
    return this.withEncryptionState(async () => {
      const session = (await this.loadSession(chatId)) ?? (await this.startSession(peerUsername));
      const wire = JSON.stringify(session.encrypt(plaintext));
      const history = parseGroupKeyDistributionWire(plaintext) ? GROUP_KEY_DISTRIBUTION_MARKER : plaintext;
      await this.persistSend(chatId, wire, history, [VAULT_KEYS.session(this.userId, chatId), session.serialize()]);
      return wire;
    });
  }

  /** Decrypt an inbound secret-chat message body. Lazily accepts a session on the first envelope. */
  async decrypt(chatId: string, rawContent: string, senderId: string, messageId: string): Promise<string> {
    let envelope: EncryptedEnvelope;
    try {
      envelope = JSON.parse(rawContent) as EncryptedEnvelope;
    } catch {
      return rawContent; // not an E2EE envelope (e.g. a plaintext service message)
    }
    if (typeof envelope !== "object" || envelope === null || !("ct" in envelope)) {
      return rawContent;
    }
    return this.withEncryptionState(async () => {
      if (senderId === this.userId) {
        const own = await this.ownPlaintextFor(chatId, rawContent);
        if (own === undefined) throw new Error("e2ee: own message was not encrypted on this device");
        return parseGroupKeyDistributionWire(own) ? GROUP_KEY_DISTRIBUTION_MARKER : own;
      }

      const recordId = await this.receivedMessageKey(chatId, messageId, senderId, rawContent);
      const cached = await vaultGet<string>(recordId);
      if (cached !== null) return cached;

      const changes: Array<readonly [string, unknown]> = [];
      let session = await this.loadSession(chatId);
      let plaintext: string;
      if (session) {
        plaintext = session.decrypt(envelope);
      } else {
        await this.loadDevice();
        const device = this.device;
        if (!device) throw new Error("e2ee: device not initialised");
        const accepted = ResponderSession.accept(
          device.material,
          envelope,
          (id) => device.oneTimePreKeys.get(id) ?? null
        );
        session = accepted.session;
        plaintext = accepted.firstPlaintext;
        // Consume the private prekey only when authentication succeeded and the session can be
        // committed in the same transaction. A failed write can be retried with that prekey.
        const prekeyId = envelope.prelude?.opk;
        if (prekeyId !== undefined) {
          consumeOneTimePreKey(device, prekeyId);
          changes.push([
            VAULT_KEYS.device(this.userId),
            serializeDevice(this.devicePublicId, device, this.signedPreKeyRotatedAt)
          ]);
        }
      }
      changes.push([VAULT_KEYS.session(this.userId, chatId), session.serialize()]);

      const distribution = parseGroupKeyDistributionWire(plaintext);
      if (distribution) {
        const group = await this.importGroupDistribution(distribution, senderId);
        changes.push([VAULT_KEYS.group(this.userId, distribution.group), group.serialize()]);
      }
      const history = distribution ? GROUP_KEY_DISTRIBUTION_MARKER : plaintext;
      await this.persistReceived(chatId, recordId, history, changes);
      return history;
    });
  }

  private async importGroupDistribution(
    envelope: GroupKeyDistributionEnvelope,
    senderId: string
  ): Promise<GroupSession> {
    if (envelope.from !== senderId) throw new Error("e2ee: sender-key author mismatch");
    const group = (await this.loadGroup(envelope.group)) ?? GroupSession.create();
    group.acceptDistribution(senderId, envelope.skd);
    return group;
  }

  get ownerId(): string {
    return this.userId;
  }

  private async loadSession(chatId: string): Promise<InitiatorSession | ResponderSession | null> {
    const state = await vaultGet<SessionState>(VAULT_KEYS.session(this.userId, chatId));
    if (!state) return null;
    return state.role === "initiator" ? InitiatorSession.restore(state) : ResponderSession.restore(state);
  }

  /**
   * The safety number for a secret chat, or null if no session exists yet on this device (nothing
   * has been sent or received, so there are no bound identity keys to fingerprint). Opening the
   * session first (sending or receiving one message) is what makes a number available.
   */
  async safetyNumber(chatId: string): Promise<string | null> {
    const session = await this.loadSession(chatId);
    if (!session) return null;
    const { local, peer } = session.identities();
    if (local.length === 0 || peer.length === 0) return null;
    return computeSafetyNumber(local, peer);
  }

  /** The QR payload mirroring the safety number, or null when no session exists yet. */
  async safetyNumberQr(chatId: string): Promise<string | null> {
    const session = await this.loadSession(chatId);
    if (!session) return null;
    const { local, peer } = session.identities();
    if (local.length === 0 || peer.length === 0) return null;
    return safetyNumberQrPayload(local, peer);
  }

  /**
   * The verification state of a secret chat's peer key: whether the user has confirmed it out of
   * band and whether the key currently in the session still matches that confirmed value.
   * Returns "unverified" when no session exists yet (nothing to compare).
   */
  async verificationStatus(chatId: string): Promise<VerificationStatus> {
    const session = await this.loadSession(chatId);
    if (!session) return "unverified";
    const { peer } = session.identities();
    if (peer.length === 0) return "unverified";
    const confirmed = await vaultGet<string>(VAULT_KEYS.verification(this.userId, chatId));
    return verificationStatus(confirmed, toBase64(peer));
  }

  /**
   * Record the current peer identity key as verified — called when the user confirms the safety
   * number matches out of band. Persists only the PUBLIC peer key so a later key change is
   * detectable as a "changed" state.
   */
  async markVerified(chatId: string): Promise<void> {
    const session = await this.loadSession(chatId);
    if (!session) return;
    const { peer } = session.identities();
    if (peer.length === 0) return;
    await vaultPut(VAULT_KEYS.verification(this.userId, chatId), toBase64(peer));
  }

  /** Clear a previously recorded verification (e.g. the user chooses to re-verify). */
  async clearVerification(chatId: string): Promise<void> {
    await vaultDelete(VAULT_KEYS.verification(this.userId, chatId));
  }

  // ─── Secret GROUP chats (sender-key fan-out) ────────────────────────────────────────────────
  //
  // A secret group never establishes one shared ratchet. Instead every member owns a sender key
  // (group-session.ts) and distributes its PUBLIC half to each other member over the pairwise 1:1
  // secret channel. Thereafter a member encrypts each message once and the server fans the single
  // ciphertext out. Each GroupSession is loaded from the device vault.

  private async loadGroup(chatId: string): Promise<GroupSession | null> {
    const state = await vaultGet<GroupSessionState>(VAULT_KEYS.group(this.userId, chatId));
    return state ? GroupSession.restore(state) : null;
  }

  private async persistGroup(chatId: string, session: GroupSession): Promise<void> {
    await vaultPut(VAULT_KEYS.group(this.userId, chatId), session.serialize());
  }

  /** Encrypt a group message into the wire string stored as the chat's message content. */
  async encryptGroup(chatId: string, selfMemberId: string, plaintext: string): Promise<string> {
    return this.withEncryptionState(async () => {
      const session = (await this.loadGroup(chatId)) ?? GroupSession.create();
      const wire = buildGroupMessageWire(selfMemberId, session.encrypt(plaintext));
      await this.persistSend(chatId, wire, plaintext, [VAULT_KEYS.group(this.userId, chatId), session.serialize()]);
      return wire;
    });
  }

  /**
   * Decrypt an inbound group message. `rawContent` is the stored message body and `senderId` is
   * the server-attested author. A distribution payload or a non-group body returns the raw string
   * unchanged (service messages, or a key handshake the UI shows as a system notice). Throws only
   * when a genuine group ciphertext cannot be decrypted (missing/!matching sender key).
   */
  async decryptGroup(chatId: string, senderId: string, rawContent: string, messageId: string): Promise<string> {
    const envelope = parseGroupMessageWire(rawContent);
    if (!envelope) return rawContent; // not a group ciphertext (service text, etc.)
    // The envelope's claimed sender must match the server-attested author: a mismatch means a
    // relabelled message. The sender key's signature (checked in group.ts) is the real authority,
    // but refusing a mismatch here closes an obvious spoof before any crypto runs.
    if (envelope.from !== senderId) throw new Error("e2ee: group message sender mismatch");
    return this.withEncryptionState(async () => {
      if (senderId === this.userId) {
        const own = await this.ownPlaintextFor(chatId, rawContent);
        if (own === undefined) throw new Error("e2ee: own message was not encrypted on this device");
        return own;
      }
      const recordId = await this.receivedMessageKey(chatId, messageId, senderId, rawContent);
      const cached = await vaultGet<string>(recordId);
      if (cached !== null) return cached;
      const session = await this.loadGroup(chatId);
      if (!session) throw new Error("e2ee: no group session on this device");
      const plaintext = session.decrypt(senderId, envelope.msg);
      await this.persistReceived(chatId, recordId, plaintext, [
        [VAULT_KEYS.group(this.userId, chatId), session.serialize()]
      ]);
      return plaintext;
    });
  }

  /** Whether this device holds the sender key for `senderId` in `chatId` (can decrypt them yet). */
  async hasGroupSenderKey(chatId: string, senderId: string): Promise<boolean> {
    const session = await this.loadGroup(chatId);
    return session?.hasPeer(senderId) ?? false;
  }

  /**
   * Rotate this member's sender key on a membership change and persist. The caller MUST then send
   * a fresh `groupDistributionWire` to every remaining member. `remainingMemberIds` excludes self.
   */
  async rotateGroup(chatId: string, remainingMemberIds: Iterable<string>): Promise<void> {
    await this.withEncryptionState(async () => {
      const session = (await this.loadGroup(chatId)) ?? GroupSession.create();
      session.rotate(remainingMemberIds);
      await this.persistGroup(chatId, session);
    });
  }

  /**
   * React to a member leaving a secret group: mint a fresh OWN sender key (so the departed member,
   * who still holds our old key, cannot read anything we send next), keep the remaining members'
   * imported keys (so their history stays readable), and clear the device-local "already seeded"
   * record so the fresh key is re-distributed to everyone still here on the next distributeGroupKeys.
   * This does NOT send anything — the caller runs distributeGroupKeys afterwards.
   */
  async rotateGroupOnMembershipChange(chatId: string): Promise<void> {
    await this.withEncryptionState(async () => {
      const session = (await this.loadGroup(chatId)) ?? GroupSession.create();
      session.rotateOwnKey();
      // Forget who was seeded as part of the same transaction as the key rotation.
      await vaultPutMany([
        [VAULT_KEYS.group(this.userId, chatId), session.serialize()],
        [VAULT_KEYS.groupSender(this.userId, chatId), []]
      ]);
    });
  }

  /**
   * Hand this member's current sender key to every group member who does not already hold it, by
   * sending the distribution wire over each peer's pairwise 1:1 secret channel. `send(peerUserId,
   * wire)` is the injected transport (the UI wires it to the 1:1 secret-chat send against that
   * peer). `peerUserIds` excludes self. Returns the peers actually sent to; a failed send is left
   * un-seeded so a later call retries it. Delivery is tracked device-locally per group.
   */
  async distributeGroupKeys(
    chatId: string,
    selfMemberId: string,
    peerUserIds: Iterable<string>,
    send: (peerUserId: string, wire: string) => Promise<void>
  ): Promise<string[]> {
    const seededKey = VAULT_KEYS.groupSender(this.userId, chatId);
    const { distribution, seeded } = await this.withEncryptionState(async () => {
      let session = await this.loadGroup(chatId);
      if (!session) {
        session = GroupSession.create();
        await this.persistGroup(chatId, session);
      }
      return { distribution: session.ownDistribution(), seeded: (await vaultGet<string[]>(seededKey)) ?? [] };
    });
    const coordinator = new GroupKeyCoordinator(
      selfMemberId,
      buildGroupKeyDistributionWire(chatId, selfMemberId, distribution),
      { sendToMember: send },
      seeded
    );
    const sent = await coordinator.distributeTo(peerUserIds);
    if (sent.length > 0) {
      await this.withEncryptionState(async () => {
        const session = await this.loadGroup(chatId);
        if (session?.ownDistribution().chainId !== distribution.chainId) return;
        const latest = (await vaultGet<string[]>(seededKey)) ?? [];
        await vaultPut(seededKey, [...new Set([...latest, ...sent])]);
      });
    }
    return sent;
  }
}

function pickBundle(devices: E2eeFetchedBundle[]): E2eeFetchedBundle | null {
  // Single-device model for now: prefer a device that still had a one-time prekey to consume.
  const withOtk = devices.find((device) => device.one_time_prekey_id !== null);
  return withOtk ?? devices[0] ?? null;
}

let manager: E2eeManager | null = null;

/** Process-wide manager for the signed-in user; recreated when the user changes. */
export function e2eeManager(userId: string): E2eeManager {
  if (!manager || manager.ownerId !== userId) manager = new E2eeManager(userId);
  return manager;
}

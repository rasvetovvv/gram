import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/public/public-info.module.css";

export const metadata: Metadata = {
  title: "GRAM Wire",
  description: "How the GRAM realtime protocol authenticates connections, protects frames and resumes events.",
  alternates: { canonical: "/protocol" }
};

const MESSAGE_PATH = [
  ["Sender", "Browser", "HTTPS"],
  ["GRAM API", "Chat membership check", "Transaction"],
  ["PostgreSQL", "Message and outbox event", "Outbox publisher"],
  ["Redis", "Event stream and live notification", "Fan-out"],
  ["Wire gateway", "Go service behind the HTTPS proxy", "Encrypted WebSocket"],
  ["Recipient", "Browser refreshes the conversation", ""]
] as const;

export default function ProtocolPage() {
  return <>
    <header className={styles.hero}>
      <h1>GRAM Wire</h1>
      <p className={styles.heroLead}>How GRAM delivers updates, authenticates the gateway and catches up after a disconnect.</p>
    </header>
    <figure className={styles.protocolFigure} aria-labelledby="message-path">
      <h2 id="message-path">Path of a message</h2>
      <ol className={styles.protocolPath}>
        {MESSAGE_PATH.map(([title, detail, transfer]) => <li key={title}>
          <strong>{title}</strong><span>{detail}</span>
          {transfer && <span className={styles.pathTransfer} aria-label={`Next over ${transfer}`} title={transfer}>→</span>}
        </li>)}
      </ol>
      <figcaption>The API commits the message and its event together. Redis distributes the event to the gateway. The recipient’s browser uses it to update the conversation, and the API checks membership when serving the message.</figcaption>
    </figure>

    <div className={styles.docGrid}>
      <nav className={styles.toc} aria-label="On this page">
        <p className={styles.tocTitle}>On this page</p>
        <a href="#connection">Handshake and session</a>
        <a href="#frames">Frames and transport</a>
        <a href="#recovery">Reconnecting</a>
        <a href="#protection">What Wire protects</a>
      </nav>
      <article className={styles.article}>
      <section className={styles.section} id="connection">
        <h2>Handshake and session</h2>
        <ol>
          <li>The browser opens a WebSocket over TLS and sends a fresh X25519 public key. The gateway replies with its own ephemeral key and signs the handshake using Ed25519.</li>
          <li>The browser verifies the signature against the trusted gateway key. Both sides use X25519 and HKDF-SHA256 to derive separate encryption keys for each direction and a channel binding.</li>
          <li>The signed-in browser requests a short-lived ticket bound to that handshake over HTTPS. The gateway validates the ticket in the first encrypted frame and checks that the session is active.</li>
        </ol>
        <p>A failed identity check or invalid session stops the Wire handshake.</p>
      </section>
      <section className={styles.section} id="frames">
        <h2>Frames and transport</h2>
        <p>The browser uses the <code>gram-wire-v1</code> WebSocket subprotocol. Each binary frame carries one record with a sequence number and a MessagePack envelope protected by AES-GCM. The receiver checks the next sequence number and the authentication tag before processing the envelope.</p>
        <p>GRAM also has a TCP gateway listener for deployments that need it. The web client uses WebSocket, and regular chat operations use the <Link href="/developers/client-api">Client API</Link>.</p>
      </section>
      <section className={styles.section} id="recovery">
        <h2>Reconnecting</h2>
        <ol>
          <li>After a temporary failure the browser retries with an increasing delay. Existing WebSockets can provide updates while Wire reconnects.</li>
          <li>The browser sends its last processed event ID. The gateway replays available events from Redis and continues with live delivery.</li>
          <li>If the replay window has expired, the browser refreshes its conversations and feed from the HTTP API.</li>
        </ol>
        <Link href="/developers/realtime">Realtime event reference</Link>
      </section>
      <section className={styles.section} id="protection">
        <h2>What it protects</h2>
        <p>Wire protects data in transit between the browser and the gateway. Secret chat text has an additional layer of device-to-device encryption.</p>
        <Link href="/security">Read about chat and account protection</Link>
      </section>
      </article>
    </div>
  </>;
}

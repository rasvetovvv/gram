import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/public/public-info.module.css";

export const metadata: Metadata = {
  title: "Realtime events",
  description: "GRAM WebSocket channels, realtime events and recovery after a network interruption.",
  alternates: { canonical: "/developers/realtime" }
};

const EVENTS = [
  ["chat_activity", "A conversation changed. Refresh its preview and, if open, its message list."],
  ["post_updated", "A post changed. Read the updated post over HTTP."],
  ["comment_created", "A new comment was posted. Refresh the relevant comment thread."],
  ["post_reacted", "A reaction changed on a post. Refresh its counters."]
] as const;

export default function RealtimePage() {
  return <>
    <header className={styles.hero}>
      <Link href="/developers" className={styles.inlineLink}>Developers</Link>
      <h1>Realtime events</h1>
      <p className={styles.heroLead}>Receive an update, then read the current data with the same permissions as the web app.</p>
    </header>
    <div className={styles.docGrid}>
      <nav className={styles.toc} aria-label="On this page">
        <p className={styles.tocTitle}>On this page</p>
        <a href="#channels">Channels</a>
        <a href="#events">Social events</a>
        <a href="#recovery">Delivery and recovery</a>
      </nav>
      <article className={styles.article}>
        <section className={styles.section} id="channels">
          <h2>Channels</h2>
          <p><code>/ws/social</code> carries feed and conversation activity. The signed-in browser opens the socket with its session, receives <code>ready</code>, and can send <code>{'{"type":"ping"}'}</code> to receive <code>pong</code>.</p>
          <p><code>/ws/chats/&#123;chat_id&#125;</code> is scoped to a conversation. Its live activity includes new messages, reads and typing.</p>
          <p>The web client also supports <Link href="/protocol">GRAM Wire</Link> at <code>/wire</code>. It verifies the gateway identity, authenticates with a short-lived ticket and uses event IDs for recovery.</p>
        </section>
        <section className={styles.section} id="events">
          <h2>Social events</h2>
          <dl className={styles.methodList}>
            {EVENTS.map(([event, detail]) => <div key={event}><dt><code>{event}</code></dt><dd>{detail}</dd></div>)}
          </dl>
        </section>
        <section className={styles.section} id="recovery">
          <h2>Delivery and recovery</h2>
          <p>Wire resumes from the last processed event ID. The client can receive events again after a reconnect, so refresh or merge data by ID.</p>
          <p>If Wire returns <code>resync_required</code>, refresh your view through HTTP and restart from the current stream. With a standard WebSocket, refresh through HTTP after reconnecting to recover changes during the gap.</p>
          <Link href="/developers/client-api">Browse the Client API</Link>
        </section>
      </article>
    </div>
  </>;
}

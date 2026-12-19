import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/public/public-info.module.css";

export const metadata: Metadata = {
  title: "Client API",
  description: "How the GRAM web client authenticates and reads profiles, conversations and posts over HTTP.",
  alternates: { canonical: "/developers/client-api" }
};

const READ_METHODS = [
  ["GET /api/users/me", "The current account’s profile."],
  ["GET /api/chats", "Conversations visible to the current account."],
  ["GET /api/chats/{chat_id}/messages", "Messages visible to a conversation member. Pass before=<message_id> to page backwards."],
  ["GET /api/feed?mode=following&limit=20", "Posts from followed accounts and the current account."]
] as const;

export default function ClientApiPage() {
  return <>
    <header className={styles.hero}>
      <Link href="/developers" className={styles.inlineLink}>Developers</Link>
      <h1>Client API</h1>
      <p className={styles.heroLead}>The HTTP endpoints used by the GRAM web app.</p>
    </header>
    <div className={styles.docGrid}>
      <nav className={styles.toc} aria-label="On this page">
        <p className={styles.tocTitle}>On this page</p>
        <a href="#session">Session</a>
        <a href="#methods">Read methods</a>
        <a href="#responses">Responses</a>
      </nav>
      <article className={styles.article}>
        <section className={styles.section} id="session">
          <h2>Session</h2>
          <p>These routes use the same permissions as the web app. After sign-in, the browser sends its HttpOnly session cookie automatically for requests to the configured API origin. The web client can renew an expired access session through <code>POST /api/auth/refresh</code>.</p>
          <p>Browser requests that change data must come from an allowed origin. The following example reads your profile from GRAM’s signed-in production page.</p>
          <pre className={styles.docExample}><code>{`const response = await fetch("/api/users/me");
if (!response.ok) throw new Error(\`GRAM: \${response.status}\`);
const profile = await response.json();`}</code></pre>
        </section>
        <section className={styles.section} id="methods">
          <h2>Read methods</h2>
          <dl className={styles.methodList}>
            {READ_METHODS.map(([route, detail]) => <div key={route}><dt><code>{route}</code></dt><dd>{detail}</dd></div>)}
          </dl>
          <p>Use <code>mark_read=false</code> on the messages endpoint when you only need to fetch history without changing the read state.</p>
        </section>
        <section className={styles.section} id="responses">
          <h2>Responses</h2>
          <p>Successful reads return a JSON object or array. Error responses include a <code>detail</code> field. Common statuses are <code>401</code> for a missing or expired session, <code>403</code> for a denied action and <code>422</code> for invalid input.</p>
          <p>This reference describes the current web client. Integrations should account for API changes between versions.</p>
          <Link href="/developers/realtime">Get notified when data changes</Link>
        </section>
      </article>
    </div>
  </>;
}

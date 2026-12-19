import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/public/public-info.module.css";

export const metadata: Metadata = {
  title: "Developers",
  description: "Learn how GRAM handles HTTP, live updates and service health.",
  alternates: { canonical: "/developers" }
};

export default function DevelopersPage() {
  return <>
    <header className={styles.hero}>
      <h1>Developers</h1>
      <p className={styles.heroLead}>How GRAM delivers updates and which interfaces you can use today.</p>
    </header>
    <div className={styles.indexGrid}>
      <Link href="/developers/client-api" className={styles.indexCard}>
        <h2>Client API</h2><p>Session cookies, profile and feed reads, chat history and errors.</p>
        <span className={styles.cardArrow}>Read the reference →</span>
      </Link>
      <Link href="/developers/realtime" className={styles.indexCard}>
        <h2>Realtime</h2><p>WebSocket channels, events and reconnecting after a network interruption.</p>
        <span className={styles.cardArrow}>Browse events →</span>
      </Link>
      <Link href="/protocol" className={styles.indexCard}>
        <h2>GRAM Wire</h2><p>Follow a message from the sender through PostgreSQL, Redis and the gateway.</p>
        <span className={styles.cardArrow}>View the message path →</span>
      </Link>
      <Link href="/status" className={styles.indexCard}>
        <h2>Service status</h2><p>Check whether the web app, API and database respond.</p>
        <span className={styles.cardArrow}>Check status →</span>
      </Link>
    </div>
    <article className={`${styles.article} mt-10`}>
      <section className={styles.section}>
        <h2>Bots and mini apps</h2>
        <p>A public Bot API and a platform for mini apps are planned.</p>
      </section>
    </article>
  </>;
}

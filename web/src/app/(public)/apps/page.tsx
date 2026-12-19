import type { Metadata } from "next";
import Link from "next/link";
import { Globe } from "@/components/icons";
import { Desktop, DeviceMobile } from "@phosphor-icons/react/dist/ssr";
import styles from "@/components/public/public-info.module.css";

export const metadata: Metadata = {
  title: "Apps",
  description: "Use GRAM on a phone or computer with the browser app.",
  alternates: { canonical: "/apps" }
};

export default function AppsPage() {
  return <div className={styles.readingWidth}>
    <header className={styles.hero}>
      <h1>GRAM apps</h1>
      <p className={styles.heroLead}>Open GRAM on your phone or computer. Use the same account to reach your chats, channels and collection.</p>
    </header>
    <article className={styles.article}>
      <section className={styles.section}>
        <h2>Open in your browser</h2>
        <div className={styles.platformList}>
          <div className={styles.platformRow}>
            <span className={styles.cardIcon}><DeviceMobile size={21} aria-hidden /></span>
            <div><strong>Phone and tablet</strong><small>Use GRAM in your mobile browser.</small></div>
          </div>
          <div className={styles.platformRow}>
            <span className={styles.cardIcon}><Desktop size={21} aria-hidden /></span>
            <div><strong>Computer</strong><small>Use your usual browser. You can also sign in by QR code.</small></div>
            <Link href="/login/qr" className={styles.secondaryLink}>QR sign-in</Link>
          </div>
          <div className={styles.platformRow}>
            <span className={styles.cardIcon}><Globe size={21} aria-hidden /></span>
            <div><strong>GRAM Web</strong><small>Chats, posts, communities and gifts.</small></div>
            <Link href="/" className={styles.secondaryLink}>Open GRAM Web</Link>
          </div>
        </div>
      </section>
      <section className={styles.section}>
        <h2>Native apps</h2>
        <p>The web app is the current GRAM release. Native apps are planned.</p>
      </section>
      <section className={styles.section}>
        <h2>Where your history is available</h2>
        <p>Ordinary chat history syncs when you sign in. Secret chat keys belong to the device where you used the secret chat.</p>
        <Link href="/security">How GRAM protects your account</Link>
      </section>
    </article>
  </div>;
}

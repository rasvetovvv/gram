import type { Metadata } from "next";
import { ArrowRight, ShieldCheck } from "@/components/icons";
import Link from "next/link";

import { SECURITY_FACTS, SECURITY_FAQ } from "@/components/public/security-data";
import styles from "@/components/public/public-info.module.css";
import { JsonLd } from "@/components/seo/json-ld";
import {
  SITE_NAME,
  absolute,
  breadcrumbSchema,
  faqSchema,
  webPageSchema
} from "@/lib/seo";

const DESCRIPTION =
  "Two-factor authentication, active devices, chat encryption, privacy settings and Stars payment safety on GRAM.";

export const metadata: Metadata = {
  title: "Security and privacy",
  description: DESCRIPTION,
  alternates: { canonical: "/security" },
  openGraph: {
    type: "website",
    url: "/security",
    title: `${SITE_NAME} security and privacy`,
    description: DESCRIPTION
  }
};

const FAQ_ID = `${absolute("/security")}#faq`;

export default function SecurityPage() {
  const page = webPageSchema({
    path: "/security",
    name: `${SITE_NAME} security and privacy`,
    description: DESCRIPTION,
    extra: { mainEntity: { "@id": FAQ_ID } }
  });

  return (
    <>
      <JsonLd
        nodes={[
          page,
          faqSchema(FAQ_ID, `${SITE_NAME} security questions`, SECURITY_FAQ),
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Security", path: "/security" }
          ])
        ]}
      />

      <header className={styles.hero}>
        <p className={styles.eyebrow}>
          <ShieldCheck size={13} aria-hidden />
          Security
        </p>
        <h1>Security and privacy</h1>
        <p className={styles.heroLead}>{DESCRIPTION}</p>
      </header>

      <aside className={styles.notice} aria-label="The essentials">
        <strong>The essentials</strong>
        <p>
          Turn on two-factor authentication and manage active sessions in Settings. Secret chat text
          is end-to-end encrypted. The server processes regular chats to deliver and sync them.
        </p>
      </aside>

      <div className={styles.docGrid}>
        <nav className={styles.toc} aria-label="Page contents">
          <p className={styles.tocTitle}>Sections</p>
          {SECURITY_FACTS.map((group) => (
            <a key={group.id} href={`#${group.id}`}>
              {group.title}
            </a>
          ))}
          <a href="#faq">Frequently asked questions</a>
        </nav>

        <article className={styles.article}>
          {SECURITY_FACTS.map((group) => (
            <section key={group.id} id={group.id} className={styles.section}>
              <h2>{group.title}</h2>
              <p>{group.summary}</p>
              <ul>
                {group.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </section>
          ))}

          <section id="faq" className={styles.section}>
            <h2>Frequently asked security questions</h2>
            <div className={styles.faqList}>
              {SECURITY_FAQ.map((item) => (
                <details key={item.question} className={styles.faqItem}>
                  <summary>{item.question}</summary>
                  <div className={styles.helpAnswer}>
                    <p>{item.answer}</p>
                  </div>
                </details>
              ))}
            </div>
          </section>

          <aside className={`${styles.callout} mt-8`}>
            <strong>Suspect an unauthorized login or fraud?</strong>
            <p>
              Change your password, end the other sessions, then describe the situation via the{" "}
              <Link href="/report">report form</Link>. Don&apos;t send your password or one-time code —
              they aren&apos;t needed for verification.
            </p>
            <Link href="/report?type=account_access" className={`${styles.secondaryLink} mt-4`}>
              Report an account access issue
              <ArrowRight size={15} />
            </Link>
          </aside>

          <section className={styles.relatedDocs} aria-label="Related documents">
            <p className={styles.tocTitle}>Next</p>
            <div className={styles.relatedRow}>
              <Link href="/privacy" className={styles.relatedLink}>
                Privacy Policy
              </Link>
              <Link href="/data-processing" className={styles.relatedLink}>
                Data processing
              </Link>
              <Link href="/cookies" className={styles.relatedLink}>
                Cookie Policy
              </Link>
              <Link href="/help" className={styles.relatedLink}>
                Help Center
              </Link>
              <Link href="/glossary" className={styles.relatedLink}>
                Glossary
              </Link>
            </div>
          </section>
        </article>
      </div>
    </>
  );
}

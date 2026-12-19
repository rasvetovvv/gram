import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/public/public-info.module.css";
import { PUBLIC_ROUTES } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Documents",
  description: "GRAM service terms, privacy policies, community rules and creator terms in one place.",
  alternates: { canonical: "/documents" }
};

const POLICY_PATHS = ["/terms", "/privacy", "/community-guidelines", "/cookies", "/data-processing", "/creator-terms"];

export default function DocumentsPage() {
  const documents = PUBLIC_ROUTES.filter((route) => POLICY_PATHS.includes(route.path));
  return <>
    <header className={styles.hero}>
      <h1>Documents</h1>
      <p className={styles.heroLead}>The policies for using GRAM, handling data and publishing content.</p>
    </header>
    <div className={styles.indexGrid}>
      {documents.map((document) => <Link key={document.path} className={styles.indexCard} href={document.path}>
        <h2>{document.title}</h2><p>{document.summary}</p><span className={styles.cardArrow}>Read document →</span>
      </Link>)}
    </div>
  </>;
}

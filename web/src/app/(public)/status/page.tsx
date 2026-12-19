import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/public/public-info.module.css";
import { SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Service status",
  description: "Current GRAM web, API and database health.",
  alternates: { canonical: "/status" }
};

async function checkApi() {
  const origin = process.env.API_INTERNAL_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:8000" : SITE_URL);
  try {
    const response = await fetch(new URL("/health", origin), { cache: "no-store", signal: AbortSignal.timeout(2500) });
    const body = await response.json() as { status?: string; database?: string };
    return { api: response.ok && body.status === "ok", database: body.database === "ok" };
  } catch {
    return { api: false, database: false };
  }
}

export default async function StatusPage() {
  const health = await checkApi();
  return <>
    <header className={styles.hero}>
      <h1>Service status</h1>
      <p className={styles.heroLead}>GRAM checks the API and database when you open this page.</p>
    </header>
    <article className={styles.article}>
      <section className={styles.section}>
        <h2>Components</h2>
        <ul>
          <li>Web · Available</li>
          <li>API · {health.api ? "Available" : "Unavailable"}</li>
          <li>Database · {health.database ? "Available" : "Could not verify"}</li>
        </ul>
        <Link href="/report">Report a problem</Link>
      </section>
    </article>
  </>;
}

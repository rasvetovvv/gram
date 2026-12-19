import type { Metadata } from "next";
import {
  ArrowRight,
  BookOpen,
  Gift,
  LockKeyhole,
  MessageCircle,
  Globe,
  Send,
  ShieldCheck,
  Sparkles,
  Users
} from "@/components/icons";
import Link from "next/link";

import { FEATURE_GROUPS } from "@/components/public/features-data";
import styles from "@/components/public/public-info.module.css";
import { JsonLd } from "@/components/seo/json-ld";
import {
  SITE_DESCRIPTION,
  SITE_EMAIL_AUTH_ENABLED,
  SITE_NAME,
  SITE_HOST,
  SITE_TAGLINE,
  absolute,
  faqSchema,
  itemListSchema,
  webPageSchema
} from "@/lib/seo";

/**
 * The root URL is the signed-in feed for a person with an auth cookie. `proxy.ts` rewrites an
 * anonymous GET for `/` here, preserving the canonical domain in the address bar. That gives a crawler
 * a real server-rendered landing page instead of "Checking session…", while an existing session still
 * opens the product exactly as before.
 *
 * `/public-home` itself is not linked or placed in the sitemap. Its canonical is `/`, so even if a
 * crawler discovers the internal rewrite target it consolidates signals into the real homepage.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: `${SITE_NAME} — ${SITE_TAGLINE}` },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION
  }
};

const HOME_FAQ = [
  {
    question: "What is GRAM?",
    answer:
      `GRAM is a social messenger at ${SITE_HOST}: private and group chats, a post feed, communities and channels, stories, collectible gifts, usernames and an internal Stars balance in a single web app.`
  },
  {
    question: "Do I need to install the GRAM app?",
    answer:
      "No. GRAM works in the browser on your phone and computer; there is no separate app to install."
  },
  {
    question: "Is GRAM free?",
    answer:
      "The core account, feed, chat and community features are available without a mandatory subscription. Premium, Stars, gifts and paid communities show the price before you confirm."
  },
  {
    question: "How is signing in to GRAM protected?",
    answer:
      (SITE_EMAIL_AUTH_ENABLED
        ? "Registration and password sign-in require a one-time email code. "
        : "GRAM uses password sign-in. Email verification is currently unavailable. ") +
      "You can enable an authenticator app and manage active sessions in Settings."
  },
  {
    question: "Does GRAM have end-to-end encryption?",
    answer:
      "Text in secret chats is end-to-end encrypted. Ordinary chats are encrypted in transit and at rest. The server decrypts ordinary chats for delivery and synchronization across devices."
  }
] as const;

const CARD_FEATURES = [
  {
    icon: MessageCircle,
    title: "Chats",
    text: "Private and group conversations, attachments, replies, reactions, forwarding, folders and archive.",
    href: "/features#chats"
  },
  {
    icon: Sparkles,
    title: "Feed and stories",
    text: "Posts with galleries, video, files, music and polls; live comments without reloading.",
    href: "/features#feed"
  },
  {
    icon: Users,
    title: "Communities and channels",
    text: "Public, private and paid spaces with members, roles and invitations.",
    href: "/features#communities"
  },
  {
    icon: Gift,
    title: "Gifts and usernames",
    text: "Collectible gifts, upgrades, a profile collection and a market of public addresses.",
    href: "/features#gifts"
  },
  {
    icon: LockKeyhole,
    title: "Secret chats",
    text: "Text protected with keys on your devices. You can also set an auto-delete timer for a conversation.",
    href: "/security#message-privacy"
  },
  {
    icon: BookOpen,
    title: "Chat appearance",
    text: "Change the theme, message colors, fonts and wallpapers. Save a theme and share it with friends.",
    href: "/features#account"
  }
];

const FEATURE_LIST_ID = `${absolute("/")}#features`;
const FAQ_ID = `${absolute("/")}#faq`;

export default function PublicHomePage() {
  return (
    <>
      <JsonLd
        nodes={[
          webPageSchema({
            path: "/",
            name: `${SITE_NAME} — ${SITE_TAGLINE}`,
            description: SITE_DESCRIPTION,
            type: "WebPage",
            extra: {
              mainEntity: [{ "@id": FEATURE_LIST_ID }, { "@id": FAQ_ID }],
              significantLink: [
                absolute("/features"),
                absolute("/security"),
                absolute("/help"),
                absolute("/faq")
              ]
            }
          }),
          itemListSchema({
            id: FEATURE_LIST_ID,
            name: `${SITE_NAME} features`,
            items: FEATURE_GROUPS.map((group) => ({
              name: group.title,
              description: group.lead,
              url: `${absolute("/features")}#${group.id}`
            }))
          }),
          faqSchema(FAQ_ID, `Key questions about ${SITE_NAME}`, HOME_FAQ)
        ]}
      />

      <header className={styles.landingHero}>
        <div className={styles.landingIntro}>
          <h1>GRAM</h1>
          <p className={styles.landingTagline}>Chats, stories and communities.</p>
          <p className={styles.heroLead}>Talk privately, share posts in your feed and collect gifts with friends. GRAM opens in your browser on a phone or computer.</p>
          <div className={styles.landingActions}>
            <Link href="/register" className={styles.primaryLink}>
              <Globe size={17} /> Start using GRAM <ArrowRight size={17} />
            </Link>
            <Link href="/apps" className={styles.secondaryLink}>Apps and platforms</Link>
          </div>
          <Link href="/login" className={styles.inlineLink}>Already have an account? Sign in</Link>
        </div>
        <div className={styles.landingArtwork} aria-hidden="true">
          <div className={styles.landingOrbit} />
          <div className={styles.landingConversation}>
            <div className={styles.previewBar}><span>G</span><strong>GRAM</strong><MessageCircle size={19} /></div>
            <div className={styles.previewMessages}>
              <div><small>Alex</small>Are we still meeting tonight?</div>
              <div>Yes. I’ll share the location.<small>18:05 · ✓✓</small></div>
              <div><small>Alex</small>See you there!</div>
            </div>
            <div className={styles.previewInput}>Message <Send size={16} /></div>
          </div>
        </div>
      </header>

      <section className={`${styles.landingSection} ${styles.landingFeatures}`} aria-labelledby="home-features">
        <div className={styles.landingSectionHeading}>
          <h2 id="home-features">What you can do in GRAM</h2>
          <Link href="/features" className={styles.inlineLink}>All features <span aria-hidden>→</span></Link>
        </div>
        <div className={styles.featureRows}>
          {CARD_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <Link key={feature.title} href={feature.href} className={styles.featureRow}>
                <span className={styles.cardIcon}>
                  <Icon size={20} aria-hidden />
                </span>
                <span>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className={`${styles.landingSection} ${styles.landingDeveloper}`} aria-labelledby="home-developers">
        <div>
          <h2 id="home-developers">Build with GRAM</h2>
          <p className={styles.heroLead}>Read the interfaces GRAM uses for profiles, chats, posts and live updates.</p>
          <div className={styles.landingActions}>
            <Link href="/developers/client-api" className={styles.secondaryLink}>Client API</Link>
            <Link href="/developers/realtime" className={styles.secondaryLink}>Realtime</Link>
            <Link href="/protocol" className={styles.secondaryLink}>GRAM Wire</Link>
          </div>
        </div>
        <pre className={styles.docExample}><code>{`GET /api/users/me
GET /api/chats
GET /api/feed?mode=following

WebSocket   /ws/social
GRAM Wire   /wire`}</code></pre>
      </section>

      <section className={styles.landingSection} aria-labelledby="home-trust">
        <h2 id="home-trust">Security and privacy</h2>
        <div className={styles.notice}>
          <strong className="flex items-center gap-2">
            <ShieldCheck size={18} />
            What protects your account
          </strong>
          <p>
            Turn on two-factor authentication and manage active devices in Settings. Secret chat text is end-to-end encrypted. Regular chats are processed by the service so your history can sync across devices.
          </p>
          <Link href="/security" className={`${styles.secondaryLink} mt-4`}>
            Security and privacy
            <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      <section id="faq" className={styles.landingSection} aria-labelledby="home-faq-title">
        <h2 id="home-faq-title">Frequently asked questions</h2>
        <div className={styles.faqList}>
          {HOME_FAQ.map((item) => (
            <details key={item.question} className={styles.faqItem}>
              <summary>{item.question}</summary>
              <div className={styles.helpAnswer}>
                <p>{item.answer}</p>
              </div>
            </details>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/faq" className={styles.secondaryLink}>
            All frequent questions
          </Link>
          <Link href="/help" className={styles.secondaryLink}>
            Help center
          </Link>
          <Link href="/glossary" className={styles.secondaryLink}>
            Glossary
          </Link>
        </div>
      </section>

    </>
  );
}

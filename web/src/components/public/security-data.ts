import { SITE_EMAIL_AUTH_ENABLED } from "@/lib/seo";

export type SecurityFactGroup = {
  id: string;
  title: string;
  summary: string;
  points: string[];
};

export const SECURITY_FACTS: SecurityFactGroup[] = [
  {
    id: "authentication",
    title: "Sign-in and identity verification",
    summary: SITE_EMAIL_AUTH_ENABLED
      ? "GRAM supports password sign-in with email verification."
      : "GRAM uses password sign-in with optional two-factor authentication.",
    points: [
      "A password must be at least 10 characters and is stored only as a hash — support cannot read it or tell it to you.",
      ...(SITE_EMAIL_AUTH_ENABLED
        ? ["One-time codes expire. Resending has a timer and the number of attempts is limited."]
        : ["Password sign-in attempts are rate-limited."]),
      "Set up two-factor authentication in Settings. You can use an authenticator app or one of your single-use recovery codes.",
      "QR-code sign-in is available as a separate flow on the sign-in page.",
      "Automatic password reset by email is not connected yet: access is recovered from an active session or through the request form."
    ]
  },
  {
    id: "sessions",
    title: "Sessions and devices",
    summary:
      "A session lives in an httpOnly cookie, so it cannot be read from the page's JavaScript, and the account owner can see the list of sign-ins.",
    points: [
      "The \u201cSecurity\u201d section shows the browser, system, IP, and time of last activity for each session.",
      "You can end a single unfamiliar session or all the others without signing out of your current device.",
      "The account switcher keeps only profile details in its display list. Active sessions use separate HttpOnly cookies.",
      "Changing your password is the first step when you suspect a compromise, followed by ending the other sessions."
    ]
  },
  {
    id: "privacy-controls",
    title: "Privacy settings",
    summary:
      "The visibility of your presence, the audience for your posts, and who may message you first are configured independently of one another.",
    points: [
      "Your \u201conline\u201d status can be hidden: others will see a general \u201clast seen recently\u201d instead of the exact time.",
      "A private account turns new followers into requests that the owner accepts or declines.",
      "You can limit who is allowed to start a conversation, and block a specific account.",
      "Blocking stops direct messages between accounts until it is undone."
    ]
  },
  {
    id: "message-privacy",
    title: "What happens to your messages",
    summary:
      "Secret chat text is end-to-end encrypted. The server processes regular chats to deliver and sync them across devices.",
    points: [
      "HTTPS protects data in transit. With encrypted storage configured, chat and post text and new uploads are encrypted at rest using keys managed by the service.",
      "You can edit or delete your own message, either just for yourself or for everyone, when the action is available.",
      "Clearing your local view of a chat and deleting the history are different actions; the confirmation text states which one is being performed."
    ]
  },
  {
    id: "payments",
    title: "Stars, gifts, and scam protection",
    summary:
      "Payment always starts from the GRAM interface and is confirmed in the official Telegram bot; payment details from private messages are a sign of fraud.",
    points: [
      "A top-up order is created in the \u201cStars\u201d section, and you go to the bot via a button from the order itself.",
      "A paid order is credited once and is visible in your wallet history.",
      "The price of Premium, gifts, and upgrades is shown before you confirm the operation.",
      "Stars are an internal feature of the service, not a bank deposit and not a cryptocurrency; the terms for refund and withdrawal depend on the operation.",
      "Do not transfer funds using payment details sent to you in a private message, even if the account looks official."
    ]
  },
  {
    id: "support-boundaries",
    title: "What support never asks for",
    summary:
      "Verifying your connection to an account is done with public data: email, username, links, and the request number.",
    points: [
      "Support never asks for your password, one-time code, seed phrase, or private key.",
      "Support never asks for your full card number and never offers to install third-party software.",
      "Documents may only be needed on a separate staff request, not in your first message.",
      "Every request gets a number like GRAM-…, which you can use to come back with a clarification or appeal."
    ]
  },
  {
    id: "data-rights",
    title: "Data and account deletion",
    summary:
      "An account is deleted by its owner after password confirmation, and separate data requests go through the public form.",
    points: [
      "Account deletion is irreversible: before confirming, transfer or delete your communities and save any material you need.",
      "A personal data request is submitted through the request form with the \u201cPrivacy and personal data\u201d category.",
      "What data is collected and how long it is stored is described in the privacy policy and the data processing policy.",
      "Session cookies are required for sign-in; their purpose is described in the cookie policy."
    ]
  }
];

/** Answers to the questions a searcher actually types about safety. Emitted as `FAQPage`. */
export const SECURITY_FAQ = [
  {
    question: "Is GRAM safe?",
    answer:
      (SITE_EMAIL_AUTH_ENABLED ? "Sign-in uses a password and a one-time email code. " : "Sign-in uses a password. ") +
      "You can enable an authenticator app in Settings. Browser sessions use HttpOnly cookies, and you can end sessions from Settings."
  },
  {
    question: "Does GRAM have end-to-end encryption?",
    answer:
      "Secret chat text is end-to-end encrypted. Regular chats use HTTPS and server-side processing for delivery and syncing across devices."
  },
  {
    question: "Does GRAM send email verification codes?",
    answer: SITE_EMAIL_AUTH_ENABLED
      ? "Yes. A one-time code confirms access to your mailbox after you enter your password. Keep the code private."
      : "Email verification is currently unavailable. Sign in with your password and, if enabled, an authenticator or recovery code."
  },
  {
    question: "What should I do if my account was hacked?",
    answer:
      "From an active device, change your password, then end all the other sessions in the \u201cSecurity\u201d section, and check your email, username, communities, and recent operations. If you cannot sign in, submit a request in the \u201cAccount access\u201d category with your original email and username."
  },
  {
    question: "Can support ask for my password or code?",
    answer:
      "No. For verification, your email, username, links, and request number may be needed, but never your password, one-time code, seed phrase, or private key. Any such request is a scam."
  },
  {
    question: "How do I pay for Stars without falling for a scam?",
    answer:
      "Create an order in the \u201cStars\u201d section and go to the official Telegram bot only via the button from the order itself. Do not transfer funds using payment details from private messages — GRAM does not send them."
  },
  {
    question: "How do I hide my last seen time?",
    answer:
      "Open your profile → edit → \u201cPrivacy\u201d and turn off showing your \u201conline\u201d status. Other users will see a general status instead of your exact presence time."
  },
  {
    question: "Can I delete my data?",
    answer:
      "You can delete your account in settings after password confirmation; deletion is irreversible. For a separate data request, use the request form with the \u201cPrivacy and personal data\u201d category."
  }
] as const;

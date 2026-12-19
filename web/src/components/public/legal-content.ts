import { SITE_HOST } from "@/lib/seo";
import type { LegalSection } from "./legal-document";

export const termsSections: LegalSection[] = [
  {
    id: "scope",
    title: "1. Scope and acceptance of the terms",
    blocks: [
      {
        paragraphs: [
          `These Terms govern access to GRAM at ${SITE_HOST}, including the web interface, API, bot, communities, chats, posts, digital gifts, usernames, Stars, and creator tools.`,
          "By creating an account, signing in, or continuing to use the service, you confirm that you have read these Terms and agree to abide by them together with the Privacy Policy, the Community Guidelines, and any applicable special terms."
        ]
      },
      {
        paragraphs: [
          "If the law of your country does not allow you to accept these Terms on your own, use GRAM only with the involvement of a legal representative. Do not use the service where it is prohibited by applicable law."
        ]
      }
    ]
  },
  {
    id: "account",
    title: "2. Account and security",
    blocks: [
      {
        bullets: [
          "Provide a valid email and do not impersonate another person or organization.",
          "Keep your password, one-time codes, and active sessions private; GRAM never asks you to share a login code in a chat.",
          "You are responsible for actions taken from your account until you report a compromise or end suspicious sessions.",
          "A username does not create ownership of a trademark or someone else's name and may be revoked if it infringes on rights."
        ]
      },
      {
        paragraphs: [
          "GRAM may request additional confirmation of your identity or authority when this is necessary for security, payouts, a rights dispute, or account recovery."
        ]
      }
    ]
  },
  {
    id: "acceptable-use",
    title: "3. Acceptable use",
    blocks: [
      {
        paragraphs: [
          "Use the service lawfully and in good faith. Hacking attempts, circumventing restrictions, mass automated registration, malicious code, collecting other people's data without permission, load attacks, and interference with other users are prohibited."
        ]
      },
      {
        bullets: [
          "Do not post illegal content or help commit offenses.",
          "Do not organize harassment, threats, fraud, spam, or manipulation of payments and digital assets.",
          "Do not upload material you do not have the necessary rights or permissions for.",
          "Do not bypass blocks, age gates, or other protective restrictions."
        ]
      }
    ]
  },
  {
    id: "content",
    title: "4. User content",
    blocks: [
      {
        paragraphs: [
          "You keep the rights to the content you create. By posting it on GRAM, you grant the operator a limited, non-exclusive, royalty-free license to store, technically process, reproduce, transmit, and display that content only to the extent necessary to operate, protect, and promote the service's features for the audience you have chosen.",
          "You confirm that you are entitled to post the material and to grant this license. If content is deleted, copies of it may temporarily remain in backup systems, security logs, complaint evidence, or material that other users have lawfully saved or forwarded."
        ]
      }
    ]
  },
  {
    id: "communications",
    title: "5. Chats, communities, and privacy",
    blocks: [
      {
        paragraphs: [
          "Audience and privacy settings help limit visibility but do not guarantee that a recipient will not screenshot, forward, or save what they have seen. Post only what you are willing to share with the audience you have chosen.",
          "GRAM stores and processes messages and attachments to the extent necessary for delivery, synchronization, protection against abuse, and carrying out your commands. Do not assume that your correspondence is end-to-end encrypted unless a specific interface explicitly states otherwise."
        ]
      },
      {
        paragraphs: [
          "Community owners are responsible for the name, description, moderation, invitations, paid access, and the actions of the administrators they appoint."
        ]
      }
    ]
  },
  {
    id: "digital-features",
    title: "6. Stars, gifts, and usernames",
    blocks: [
      {
        paragraphs: [
          "Stars, digital gifts, collectible attributes, and usernames are features inside GRAM. Unless the interface explicitly states otherwise, they are not a bank deposit, electronic currency, a security, or a guaranteed convertible asset.",
          "The price, availability, supply, fees, and the ability to transfer, refund, or withdraw are shown before you confirm a transaction. Do not complete a transaction if the terms are not clear to you."
        ]
      },
      {
        bullets: [
          "Transactions may be suspended to check for fraud, a technical error, or a dispute.",
          "Assets credited by mistake may be adjusted, with a record kept in the transaction log.",
          "External payments are additionally governed by the rules of Telegram, the payment provider, or the network they are carried out through."
        ]
      }
    ]
  },
  {
    id: "moderation",
    title: "7. Moderation and enforcement",
    blocks: [
      {
        paragraphs: [
          "GRAM may limit the display of material, remove it, disable features, freeze a disputed transaction, restrict an account, or terminate access if there are reasonable grounds to believe that these Terms, the Community Guidelines, third-party rights, or the law have been violated.",
          "When choosing a measure, we take into account the nature of the violation, whether it is repeated, the risk of harm, and the possibility of correcting it. In urgent cases, action may be taken before notice is given."
        ]
      },
      {
        paragraphs: [
          "You can appeal a decision or report content through the contact form. Abusing complaints, filing knowingly false notices, and pressuring moderation are themselves violations."
        ]
      }
    ]
  },
  {
    id: "intellectual-property",
    title: "8. GRAM intellectual property",
    blocks: [
      {
        paragraphs: [
          "The code, design, trademarks, documentation, and content created by GRAM are protected by applicable rights. These Terms give you a personal, limited, revocable, and non-transferable right to use the interface as intended, but do not transfer any rights to the brand or the technology."
        ]
      }
    ]
  },
  {
    id: "termination",
    title: "9. Account deletion and termination of access",
    blocks: [
      {
        paragraphs: [
          "You can delete your account in the settings, first transferring or closing the communities you own if the interface requires it. Deletion is irreversible and may release usernames and end access to digital features.",
          "GRAM may terminate or restrict access in the event of a material violation, a security threat, a legal requirement, or discontinuation of the service. Where reasonable and safe, notice or an opportunity to correct the violation will be provided."
        ]
      }
    ]
  },
  {
    id: "availability",
    title: "10. Availability and disclaimer of warranties",
    blocks: [
      {
        paragraphs: [
          "The service is provided on an as-available basis. We strive to keep it secure and stable, but we do not guarantee uninterrupted operation, the absence of errors, the preservation of every external link, or compatibility with all devices.",
          "Keep your own copies of important content and do not use GRAM as the only place to store critically important data."
        ]
      }
    ]
  },
  {
    id: "liability",
    title: "11. Liability",
    blocks: [
      {
        paragraphs: [
          "Each party is liable within the limits set by applicable law. GRAM is not responsible for the actions of users, external services, or indirect damage that could not reasonably be foreseen, but nothing in these Terms excludes liability that the law prohibits excluding."
        ]
      }
    ]
  },
  {
    id: "changes",
    title: "12. Changes and contact",
    blocks: [
      {
        paragraphs: [
          "These Terms may be updated when features, risks, or legal requirements change. The new version is published on this page with the date of the update. If a change materially affects users' rights, we will try to announce it in the interface before it takes effect.",
          "Send questions about the Terms, your rights, or disputed material through the contact form. Include your account number or a link only if it is needed for a reply."
        ]
      }
    ]
  }
];

export const privacySections: LegalSection[] = [
  {
    id: "operator",
    title: "1. Who processes the data",
    blocks: [
      {
        paragraphs: [
          `The operator of the GRAM service at ${SITE_HOST} determines why and how users' data is processed. You can get in touch about privacy matters, obtain the operator's details for an applicable request, or exercise a data subject right through the contact form using the «Privacy and personal data» category.`
        ]
      }
    ]
  },
  {
    id: "data",
    title: "2. What data we receive",
    blocks: [
      {
        bullets: [
          "Account data: email, password hash, email confirmation, username, name, and security settings.",
          "Profile and social connections: avatar, bio, links, follows, blocks, and visibility and status settings.",
          "Content: posts, comments, stories, communities, messages, reactions, attachments, and details of complaints.",
          "Digital transactions: Stars balance, orders, gifts, usernames, subscriptions, refunds, and withdrawal requests.",
          "Technical data: the active session's IP address, user-agent, sign-in time, and error, security, and administrator-action logs.",
          "Contact requests: name, contact email, links, a description of the situation, and other information you voluntarily include in the form."
        ]
      }
    ]
  },
  {
    id: "collection",
    title: "3. Data sources",
    blocks: [
      {
        paragraphs: [
          "You provide the main data when you register, use features, and send contact requests. Some data is generated automatically as you use the service: session identifiers, transaction times, security logs, and aggregated creator statistics.",
          "Payment and status information may come from Telegram, NOWPayments, or another provider you choose. We do not ask you to enter your full card number, seed phrase, private key, or password into the contact form."
        ]
      }
    ]
  },
  {
    id: "purposes",
    title: "4. Why we use the data",
    blocks: [
      {
        bullets: [
          "Creating an account, email verification, signing in, and maintaining and protecting sessions.",
          "Delivering messages, publishing content, running communities, and applying your chosen privacy settings.",
          "Accounting for Stars, gifts, usernames, subscriptions, refunds, and payouts.",
          "Preventing spam, fraud, hacking, and violations of the Community Guidelines.",
          "Responding to contact requests, verifying rights, resolving disputes, and keeping a moderation audit trail.",
          "Diagnosing errors, improving performance, and developing the features you request."
        ]
      }
    ]
  },
  {
    id: "legal-bases",
    title: "5. Grounds for processing",
    blocks: [
      {
        paragraphs: [
          "Depending on your country and situation, processing relies on the performance of a contract with you, your consent, a legitimate interest in the security and development of the service, and compliance with legal obligations and the protection of the rights of users or the operator.",
          "Where processing is based on consent, it can be withdrawn for the future. Withdrawal does not make processing carried out before it unlawful and may make impossible a feature the data is necessary for."
        ]
      }
    ]
  },
  {
    id: "visibility",
    title: "6. Who sees the data",
    blocks: [
      {
        paragraphs: [
          "Publicity is determined by the feature and your settings. Your profile, public posts, and communities are visible to the audience you choose; private messages are visible to the participants of the relevant chat and to a limited number of staff, only when necessary for support, security, a complaint, or a legal requirement.",
          "Administrators are granted access to information only to the extent necessary for a specific review. Access to legal requests is limited to the staff interface and is not published."
        ]
      }
    ]
  },
  {
    id: "sharing",
    title: "7. Sharing with providers and third parties",
    blocks: [
      {
        bullets: [
          "Hosting and infrastructure — to host the application, database, files, and backups.",
          "Email infrastructure — for one-time codes and service messages.",
          "Telegram and payment providers — when you choose the corresponding payment, refund, or payout.",
          "Government authorities or parties to a dispute — only on a valid legal basis or to protect rights and safety."
        ]
      },
      {
        paragraphs: [
          "We do not sell personal data and do not use it for third-party behavioral advertising. Providers receive only the amount necessary for their task and must comply with applicable privacy requirements."
        ]
      }
    ]
  },
  {
    id: "retention",
    title: "8. Retention period",
    blocks: [
      {
        paragraphs: [
          "Account data and content are stored while the account is active or while they are needed to provide the feature you have chosen. After deletion, some data is deleted or anonymized, but information about security, payments, audits, complaints, and disputes may be kept longer where this is necessary to prevent abuse, meet obligations, or protect rights.",
          "Backups are updated on a cycle and may temporarily contain deleted data until it is safely overwritten."
        ]
      }
    ]
  },
  {
    id: "security",
    title: "9. Data protection",
    blocks: [
      {
        bullets: [
          "Passwords are stored as strong hashes, not as plain text.",
          "Sessions use secure httpOnly cookies and server-side rotation of refresh tokens.",
          "Administrator access is verified by the server, and decisions are written to an audit log.",
          "Transmission across the public site is protected by HTTPS; secrets must not reach the interface or the logs."
        ]
      },
      {
        paragraphs: [
          "No system eliminates risk entirely. If you suspect a compromise, end any extra sessions, change your password, and send a contact request."
        ]
      }
    ]
  },
  {
    id: "rights",
    title: "10. Your rights and choices",
    blocks: [
      {
        bullets: [
          "Obtain information and a copy of the data relating to you.",
          "Correct your profile and any inaccurate information.",
          "Delete your account or ask us to delete data when there is no basis to keep it.",
          "Restrict processing, object to it, or withdraw consent where applicable.",
          "File a complaint with the competent authority in your country."
        ]
      },
      {
        paragraphs: [
          "To protect your account, we may ask you to confirm your identity and your connection to the email provided. Do not send unnecessary documents until staff have explained why they are needed."
        ]
      }
    ]
  },
  {
    id: "children",
    title: "11. Minors' data and changes",
    blocks: [
      {
        paragraphs: [
          "GRAM is not intended for persons whom the law of their country prohibits from using such a service on their own. If a legal representative believes that a child's data has been processed unlawfully, they can send a contact request for review and deletion.",
          "The new version of this Policy is published here with a date. Where possible, material changes are additionally shown in the interface."
        ]
      }
    ]
  }
];

export const cookieSections: LegalSection[] = [
  {
    id: "definition",
    title: "1. What the browser stores",
    blocks: [
      {
        paragraphs: [
          "GRAM uses cookies and the browser's local storage to keep you signed in, secure multiple accounts, and remember your chosen appearance. Cookies are small values the browser sends to the site; localStorage stays on your device and is not sent automatically with every request."
        ]
      }
    ]
  },
  {
    id: "essential",
    title: "2. Essential cookies",
    blocks: [
      {
        bullets: [
          "Access cookie — a short-lived marker of an authorized session.",
          "Refresh cookie — lets your sign-in be renewed securely without constantly re-entering your password.",
          "Parked-account cookies — keep separate server sessions for switching between accounts.",
          "Security service parameters — help end a session and apply the Secure, httpOnly, and SameSite restrictions."
        ]
      },
      {
        paragraphs: [
          "These cookies are necessary for the authorization you requested and are not used for advertising. Blocking them signs you out of your account or makes it impossible to sign in."
        ]
      }
    ]
  },
  {
    id: "local-storage",
    title: "3. LocalStorage",
    blocks: [
      {
        bullets: [
          "gram.accounts — display data for recently used accounts: identifier, username, name, avatar, and last-used time; no passwords or tokens are stored there.",
          "gram.site — the chosen chat color, wallpaper, and appearance options.",
          "A marker that the welcome screen has been viewed — so the introduction is not shown at every sign-in."
        ]
      },
      {
        paragraphs: [
          "These entries can be deleted through your browser settings. After clearing them, the appearance returns to default, and the account list in the switcher will need to be rebuilt by signing in again."
        ]
      }
    ]
  },
  {
    id: "analytics",
    title: "4. Analytics and advertising",
    blocks: [
      {
        paragraphs: [
          "As of the date of this version, GRAM does not set third-party advertising cookies and does not connect external trackers for behavioral advertising. Internal creator statistics are built from the service's own events and are not intended to track a user across other sites."
        ]
      }
    ]
  },
  {
    id: "third-party",
    title: "5. External services",
    blocks: [
      {
        paragraphs: [
          "When you go to Telegram, a payment provider, or an external site, their own cookies and policies apply. GRAM does not control storage on another domain. Check the address before entering payment or account details."
        ]
      }
    ]
  },
  {
    id: "controls",
    title: "6. How to manage storage",
    blocks: [
      {
        numbered: [
          "Open the privacy or site-data settings in your browser.",
          `Find ${SITE_HOST} and review its cookies and storage data.`,
          "Delete individual entries or all site data; after that, you will need to sign in again.",
          "To sign out of a single session, use GRAM's own features so that the server token is revoked, not merely removed from the browser."
        ]
      }
    ]
  },
  {
    id: "changes",
    title: "7. Policy updates",
    blocks: [
      {
        paragraphs: [
          "If optional analytics or marketing cookies are introduced, this Policy will be updated, and where required the interface will ask for your choice before setting them."
        ]
      }
    ]
  }
];

export const communitySections: LegalSection[] = [
  {
    id: "principles",
    title: "1. Core principles",
    blocks: [
      {
        paragraphs: [
          "GRAM is built for communication, creativity, and communities. Take part honestly, respect other people's boundaries, post only lawful content, and consider the audience it will be shown to."
        ]
      }
    ]
  },
  {
    id: "safety",
    title: "2. Threats, harassment, and hatred",
    blocks: [
      {
        bullets: [
          "Credible threats of violence, stalking, blackmail, and the coordination of harassment are prohibited.",
          "You may not demean people or call for discrimination against them based on characteristics protected by law.",
          "Criticism of ideas and public actions is allowed, but do not turn it into threats, doxxing, or an organized attack."
        ]
      }
    ]
  },
  {
    id: "minors",
    title: "3. Safety of minors",
    blocks: [
      {
        paragraphs: [
          "Zero tolerance applies to the sexual exploitation of minors, grooming, trafficking in such material, sexualized images of children, and attempts to move such conversations elsewhere. Such material may be restricted immediately and referred to the competent authorities where required by law."
        ]
      }
    ]
  },
  {
    id: "illegal-harm",
    title: "4. Illegal and dangerous activities",
    blocks: [
      {
        bullets: [
          "You may not sell prohibited goods, offer criminal services, or post instructions intended to cause specific harm.",
          "Propaganda for and recruitment into terrorist or violent extremist organizations are prohibited.",
          "Content about difficult events is allowed in a news, educational, or documentary context, provided it does not glorify harm and carries the necessary warnings."
        ]
      }
    ]
  },
  {
    id: "sexual-sensitive",
    title: "5. Sexual and sensitive content",
    blocks: [
      {
        paragraphs: [
          "Do not post intimate material without the consent of the person depicted. Adult content, where it is lawful and permitted by GRAM's features, must be marked as sensitive and may not be directed at minors."
        ]
      }
    ]
  },
  {
    id: "privacy-identity",
    title: "6. Privacy and authenticity",
    blocks: [
      {
        bullets: [
          "Do not disclose another person's address, documents, contacts, or medical or financial information without a lawful basis.",
          "Do not impersonate someone else or create a false impression of official representation.",
          "Parody is allowed as long as it is clear to a reasonable user that the account is not the original."
        ]
      }
    ]
  },
  {
    id: "fraud-spam",
    title: "7. Fraud, spam, and manipulation",
    blocks: [
      {
        bullets: [
          "Phishing, pyramid schemes, fake giveaways, fake support, and requests to share a password, code, or private key are prohibited.",
          "Do not use mass unwanted messages, artificial inflation of reactions, or coordinated deception.",
          "Advertising and affiliate material must be clear to the audience and comply with the law."
        ]
      }
    ]
  },
  {
    id: "rights",
    title: "8. Copyright and trademarks",
    blocks: [
      {
        paragraphs: [
          "Post your own works, licensed material, or content whose use is permitted by law. Credit the author when the license requires it. A rights holder or their representative may send a notice through the contact form."
        ]
      }
    ]
  },
  {
    id: "enforcement",
    title: "9. How the rules are applied",
    blocks: [
      {
        bullets: [
          "Measures include a warning, limiting display, removal, disabling individual features, and a temporary or permanent ban.",
          "Context, public significance, and satirical or documentary purpose are taken into account but do not justify an immediate risk of harm.",
          "Repeated violations and attempts to circumvent measures lead to a stricter response."
        ]
      }
    ]
  },
  {
    id: "reporting",
    title: "10. Complaints and appeals",
    blocks: [
      {
        paragraphs: [
          "Use the built-in report for a specific post, profile, message, or community. For copyright, privacy, illegal content, and complex cases, use the public contact form and attach direct links.",
          "Do not send duplicates and do not use complaints to pressure an opponent. A decision can be appealed through a new form with the request number and a brief explanation of the error."
        ]
      }
    ]
  }
];

export const processingSections: LegalSection[] = [
  {
    id: "roles",
    title: "1. Roles and scope of the policy",
    blocks: [
      {
        paragraphs: [
          "This Policy supplements the Privacy Policy and describes GRAM's organizational approach to processing personal data. For its core features, GRAM acts as the data operator or controller. Infrastructure, email, and payment providers process limited data according to their role and contractual terms."
        ]
      }
    ]
  },
  {
    id: "principles",
    title: "2. Processing principles",
    blocks: [
      {
        bullets: [
          "Lawfulness, good faith, and a clear purpose.",
          "Collecting only the data necessary for a feature, security, or an obligation.",
          "Accuracy and the ability to correct.",
          "A limited retention period and controlled access.",
          "Protection against unauthorized access, alteration, and loss.",
          "Accountability for administrative decisions and value-bearing transactions."
        ]
      }
    ]
  },
  {
    id: "records",
    title: "3. Categories of operations",
    blocks: [
      {
        bullets: [
          "Managing accounts, email confirmation, sessions, and security.",
          "Storing and delivering user content and messages.",
          "The social graph, communities, in-service recommendations, and creator statistics.",
          "Accounting for Stars, gifts, usernames, subscriptions, payments, refunds, and payouts.",
          "Moderation, complaints, legal requests, fraud prevention, and auditing.",
          "Support, diagnostics, backup, and recovery."
        ]
      }
    ]
  },
  {
    id: "minimisation",
    title: "4. Minimization and separation of access",
    blocks: [
      {
        paragraphs: [
          "The public profile is kept separate from private sign-in data. Passwords are not available to staff in plain text. Legal requests are shown only to authorized administrators, and the public reply contains only the request number.",
          "Do not include documents, financial data, passwords, or third parties' information in a complaint unless they are needed for the review. If additional evidence is required, staff will first explain a safe way to send it."
        ]
      }
    ]
  },
  {
    id: "processors",
    title: "5. Providers and instructions",
    blocks: [
      {
        paragraphs: [
          "Providers are granted access as intended: hosting stores the data, the email system delivers codes, and the payment provider processes the chosen transaction. GRAM aims to choose providers with appropriate protective measures and to limit their access both technically and contractually."
        ]
      }
    ]
  },
  {
    id: "transfers",
    title: "6. International transfers",
    blocks: [
      {
        paragraphs: [
          "Internet services and external providers may process data in different countries. Where applicable, legally recognized transfer mechanisms and a risk assessment are used. If a specific transaction depends on an external provider, its location and terms also affect the processing."
        ]
      }
    ]
  },
  {
    id: "retention",
    title: "7. Deletion and time frames",
    blocks: [
      {
        paragraphs: [
          "The time frame is tied to the purpose: active accounts and content — to providing the service; sessions — to their validity and revocation; contact requests and audits — to review, disputes, and protection; backups — to the safe-overwrite cycle.",
          "When data is no longer needed and there is no basis to keep it, it is deleted, anonymized, or aggregated."
        ]
      }
    ]
  },
  {
    id: "security",
    title: "8. Technical and organizational measures",
    blocks: [
      {
        bullets: [
          "Separation of public, user, and administrative routes.",
          "HTTPS, Secure/httpOnly cookies, password hashing, and session rotation.",
          "Rate limiting for sensitive public forms and email codes.",
          "Logging of staff actions without publishing secrets.",
          "Backing up and verifying recovery before schema changes.",
          "Regular review of dependencies, errors, and access rights."
        ]
      }
    ]
  },
  {
    id: "requests",
    title: "9. Data subject requests",
    blocks: [
      {
        numbered: [
          "Choose the «Privacy and personal data» category in the contact form.",
          "Provide the account's email or username and the specific right you want to exercise.",
          "Do not attach an identity document until staff make a separate, justified request.",
          "Keep the request number; a reply may require confirming your connection to the account."
        ]
      }
    ]
  },
  {
    id: "automation-incidents",
    title: "10. Automation and incidents",
    blocks: [
      {
        paragraphs: [
          "Anti-spam, limits, and technical signals may automatically restrict a request, but significant moderation and legal decisions are available for human review. GRAM does not claim to make decisions binding on a user solely on the basis of profiling.",
          "In the event of a confirmed incident, GRAM restricts access, preserves the necessary evidence, restores safe operation, and notifies affected persons or authorities where required by applicable law."
        ]
      }
    ]
  }
];

export const creatorSections: LegalSection[] = [
  {
    id: "scope",
    title: "1. Who the terms apply to",
    blocks: [
      {
        paragraphs: [
          "The Creator Terms apply to users who run a public profile or community, publish content for an audience, enable subscriptions, receive Stars, sell or transfer digital items, or request a payout. They supplement the general Terms of Use."
        ]
      }
    ]
  },
  {
    id: "ownership",
    title: "2. Content rights",
    blocks: [
      {
        paragraphs: [
          "The creator keeps the rights to their work and grants GRAM the technical license described in the general Terms. You must hold the rights to the music, images, video, text, brands, and faces used in a post.",
          "If you work with a team, decide in advance who owns the account, receives payouts, and may grant licenses. GRAM relies on the account owner and confirmed authority."
        ]
      }
    ]
  },
  {
    id: "truthfulness",
    title: "3. Representation and advertising",
    blocks: [
      {
        bullets: [
          "Do not mislead your audience about identity, experience, partnerships, results, or the origin of a product.",
          "Clearly label advertising, sponsorship, affiliate links, and any material interest.",
          "Do not buy fake engagement or coordinate hidden manipulation of statistics."
        ]
      }
    ]
  },
  {
    id: "communities",
    title: "4. Communities and paid access",
    blocks: [
      {
        paragraphs: [
          "Before a purchase or subscription, tell your audience what they receive, the price, the period, the limitations, and the cancellation rules. Do not promise permanent access to material you plan to delete, and do not materially change the paid scope retroactively without a reasonable solution for subscribers.",
          "The community owner is responsible for moderators, invitations, link safety, and compliance with the Community Guidelines by the members they have granted special authority."
        ]
      }
    ]
  },
  {
    id: "stars",
    title: "5. Stars and digital items",
    blocks: [
      {
        paragraphs: [
          "Before a transaction, the interface shows the internal value, availability, and applicable restrictions. A creator must not describe Stars, gifts, or usernames as a guaranteed investment, income, or external asset unless the service explicitly confirms this.",
          "GRAM may hold a disputed transaction to check for a refund, fraud, a technical duplicate, or rights to the material."
        ]
      }
    ]
  },
  {
    id: "payouts",
    title: "6. Payouts, fees, and taxes",
    blocks: [
      {
        bullets: [
          "A payout is available only where, and by the method, shown in the interface.",
          "The creator provides accurate details and confirms the right to receive the funds.",
          "Fees, minimums, the rate, and manual review are shown before a request is confirmed or are communicated during the review.",
          "The creator is solely responsible for the taxes, business registration, and reporting applicable in their country."
        ]
      }
    ]
  },
  {
    id: "refunds",
    title: "7. Refunds and disputes",
    blocks: [
      {
        paragraphs: [
          "A buyer may dispute a transaction under GRAM's rules, those of the external provider, and applicable law. Where a refund is confirmed, the corresponding Stars or the creator's credit may be adjusted so that a single transaction is not counted twice.",
          "Keep a description of the offer and confirmation that the obligation was fulfilled; do not post a buyer's personal data in a dispute."
        ]
      }
    ]
  },
  {
    id: "moderation",
    title: "8. Creator moderation",
    blocks: [
      {
        paragraphs: [
          "Public status does not exempt you from the Community Guidelines. Repeated violations, fraud, illegal content, or abuse of monetization may lead to restrictions on posts, subscriptions, payouts, or the account.",
          "Profile verification confirms only the status indicated in the interface and is not a recommendation of quality, a financial guarantee, or an endorsement of every statement a creator makes."
        ]
      }
    ]
  },
  {
    id: "ending",
    title: "9. Winding down a creator's activity",
    blocks: [
      {
        paragraphs: [
          "Before closing a paid community, fulfill your obligations to subscribers, handle open disputes, and keep the necessary documents. Account deletion may be unavailable until the communities it owns are transferred or closed."
        ]
      }
    ]
  },
  {
    id: "changes",
    title: "10. Changes and support",
    blocks: [
      {
        paragraphs: [
          "Special terms may change along with monetization tools and providers' requirements. The new version is published here. Send questions about a disputed transaction, rights, or access through the contact form with direct links and the transaction number, if there is one."
        ]
      }
    ]
  }
];

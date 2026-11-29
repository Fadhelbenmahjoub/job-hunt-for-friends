export const SITE = {
  origin: "https://www.kedma.tn",
  blogId: "5010153579380875274",
  name: "Kedma.TN",
  title: "مناظرات وعروض شغل في تونس - Concours Tunisie",
  description:
    "Tunisian public-sector concours (مناظرات), private-sector job offers and recruitment news.",
  language: "ar-TN",
  contact: "contact@kedma.tn",
} as const;

export const SERVER = {
  name: "kedma-tn-mcp",
  version: "1.0.0",
} as const;

export const HTTP = {
  userAgent: "kedma-tn-mcp/1.0.0 (+https://www.kedma.tn)",
  acceptLanguage: "ar,fr;q=0.9,en;q=0.8",
  timeoutMs: 15_000,
  retries: 3,
  concurrency: 4,
  minGapMs: 100,
  maxRetryAfterMs: 10_000,
} as const;

export const LIMITS = {
  feedPageSize: 79,
  defaultPageSize: 20,
  maxPageSize: 50,
  htmlSearchPageSize: 20,
  maxDeepPages: 5,
  maxContentChars: 30_000,
  defaultContentChars: 12_000,
  maxEnrichPosts: 60,
  maxApplyLinks: 15,
  maxAttachments: 20,
} as const;

export const TTL = {
  feed: 5 * 60_000,
  labelCount: 6 * 60 * 60_000,
  post: 15 * 60_000,
  corpus: 20 * 60_000,
  htmlSearch: 2 * 60_000,
  pages: 60 * 60_000,
  blogInfo: 10 * 60_000,
} as const;

export const BLOG = {
  latestKnownTotal: 967,
} as const;

export const BLOCKED_LINK_HOSTS = [
  "kedma.tn",
  "www.kedma.tn",
  "blogger.com",
  "www.blogger.com",
  "blogspot.com",
  "googleusercontent.com",
  "blogblog.com",
  "img1.blogblog.com",
  "googlesyndication.com",
  "doubleclick.net",
  "googletagmanager.com",
  "google-analytics.com",
  "sharethis.com",
  "onesignal.com",
  "statcounter.com",
  "gstatic.com",
  "facebook.com",
  "www.facebook.com",
  "connect.facebook.net",
  "twitter.com",
  "x.com",
  "linkedin.com",
  "instagram.com",
  "tiktok.com",
  "youtube.com",
  "pinterest.com",
  "pinterest.fr",
  "whatsapp.com",
  "t.me",
  "telegram.me",
] as const;

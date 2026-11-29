export const SITE = {
  origin: "https://concourstunisie.com",
  api: "https://concourstunisie.com/wp-json",
  name: "Concours Tunisie",
  // The WordPress site title, kept in Arabic because that is how the site names itself.
  title: "عروض الشغل في تونس 2026",
  description:
    "Tunisian concours (مناظرات) and recruitment announcements: public-sector posts, banks, municipalities, " +
    "state companies, results and registration deadlines.",
  language: "ar-TN",
} as const;

export const SERVER = {
  name: "concourstunisie-mcp",
  version: "1.0.0",
} as const;

export const HTTP = {
  userAgent: "concourstunisie-mcp/1.0.0 (+https://concourstunisie.com)",
  acceptLanguage: "ar,fr;q=0.9,en;q=0.8",
  timeoutMs: 20_000,
  retries: 3,
  concurrency: 4,
  minGapMs: 120,
  maxRetryAfterMs: 10_000,
} as const;

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 100,
  maxPage: 1_000,
  maxContentChars: 40_000,
  defaultContentChars: 15_000,
  maxDeadlinePosts: 300,
  maxApplyLinks: 25,
  maxAttachments: 25,
  maxImages: 20,
} as const;

export const TTL = {
  site: 10 * 60_000,
  categories: 6 * 60 * 60_000,
  tags: 6 * 60 * 60_000,
  post: 15 * 60_000,
  list: 2 * 60_000,
  deadlines: 5 * 60_000,
  pages: 60 * 60_000,
} as const;

// Nothing is excluded: every post on this site is a concours, a recruitment
// announcement or a result notice for one. Verified 2026-11-24 against the
// 4,841 posts returned by /wp/v2/posts.
export const EXCLUDE_CATEGORY_IDS: readonly number[] = [];

export const BLOCKED_LINK_HOSTS = [
  "concourstunisie.com",
  "www.concourstunisie.com",
  "wordpress.org",
  "wordpress.com",
  "gravatar.com",
  "google.com",
  "www.google.com",
  "googletagmanager.com",
  "google-analytics.com",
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
  "whatsapp.com",
  "t.me",
  "telegram.me",
] as const;

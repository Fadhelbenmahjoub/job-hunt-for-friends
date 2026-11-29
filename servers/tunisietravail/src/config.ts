export const SITE = {
  origin: "https://www.tunisietravail.net",
  api: "https://www.tunisietravail.net/wp-json",
  name: "Tunisie Travail",
  title: "Tunisie Travail : Offres d'emploi, Concours, immigration et emploi à l'étranger",
  description:
    "Tunisian job offers, public-sector concours, immigration and overseas employment (WordPress REST API).",
  language: "fr-FR",
} as const;

export const SERVER = {
  name: "tunisietravail-mcp",
  version: "1.0.0",
} as const;

export const HTTP = {
  userAgent: "tunisietravail-mcp/1.0.0 (+https://www.tunisietravail.net)",
  acceptLanguage: "fr-FR,fr;q=0.9,ar;q=0.8,en;q=0.7",
  timeoutMs: 25_000,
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

// News / archive categories that are not job announcements (none found on this site).
export const EXCLUDE_CATEGORY_IDS: readonly number[] = [];

// Tunisia Travail category slugs that carry jobs/concours.
export const JOB_CATEGORY_HINTS = [
  "concours-fonction-publiques",
  "offres-d-emploi-et-recrutement",
  "immigration-emploi-a-l-etranger",
  "offres-des-secteurs-leaders",
  "offres-variees",
  "emploi-centre-d-appel",
] as const;

export const BLOCKED_LINK_HOSTS = [
  "tunisietravail.net",
  "www.tunisietravail.net",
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

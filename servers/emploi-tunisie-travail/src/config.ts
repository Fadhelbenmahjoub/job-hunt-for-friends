export const SITE = {
  origin: "https://emploi-tunisie-travail.com",
  api: "https://emploi-tunisie-travail.com/wp-json",
  name: "Emploi Tunisie Travail",
  title: "Concours Tunisie 2026 et Offres d'emploi Recrutement 2026",
  description:
    "Tunisian job offers, public-sector concours, recruitment news and career announcements.",
  language: "ar-TN",
} as const;

export const SERVER = {
  name: "emploi-tunisie-mcp",
  version: "1.0.0",
} as const;

export const HTTP = {
  userAgent: "emploi-tunisie-mcp/1.0.0 (+https://emploi-tunisie-travail.com)",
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

// News / archive categories that are not job announcements.
export const EXCLUDE_CATEGORY_IDS = [114, 13622, 9111, 74, 16228, 6773, 547] as const;

export const JOB_CATEGORY_HINTS = [
  "informatique",
  "commercial",
  "call-center",
  "marketing",
  "administration",
  "textile-styliste",
  "industrie-production",
  "tourisme-hotellerie-restauration",
  "achat-logistique",
  "maintenance-qualite",
  "ressources-humaines-social-juridique",
  "enseignement-formation",
  "electronique",
  "sante",
  "conseil-etude",
  "banque-assurances-finance",
  "architecture-immobilier",
  "comptabilite",
  "automobile",
  "vendeur-ouvrier",
  "concours-fonction-publiques",
  "offres-demploi-a-letranger",
  "offres-de-stages-pfe",
  "offres-variees",
  "transport-livraison-export-transit",
] as const;

export const BLOCKED_LINK_HOSTS = [
  "emploi-tunisie-travail.com",
  "www.emploi-tunisie-travail.com",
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

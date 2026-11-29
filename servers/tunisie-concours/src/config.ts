export const SITE = {
  origin: "https://tunisie-concours.tn",
  name: "Tunisie Concours",
  description: "Tunisian public-sector concours, aggregated from official sources with deadline/level/region filters.",
  fr: "https://tunisie-concours.tn/fr",
  ar: "https://tunisie-concours.tn/ar",
} as const;

export const SERVER = { name: "tunisie-concours-mcp", version: "1.0.0" } as const;

export const HTTP = {
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  acceptLanguage: "fr-FR,fr;q=0.9,ar;q=0.8,en;q=0.7",
  timeoutMs: 25_000,
  retries: 2,
  minGapMs: 200,
} as const;

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 100,
  maxDetailChars: 20_000,
  maxDeadlinePosts: 300,
} as const;

export const PATHS = {
  frList: "/fr/concours/",
  arList: "/ar/concours/",
  frHome: "/fr/",
  frSources: "/fr/sources/",
  frEmployers: "/fr/employeurs/",
} as const;

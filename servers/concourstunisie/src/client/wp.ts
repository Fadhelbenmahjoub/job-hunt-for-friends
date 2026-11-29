import { SITE, TTL } from "../config.js";
import { AppError } from "../util/errors.js";
import { TtlCache } from "../util/cache.js";
import { httpGet } from "./http.js";
import { normalizeForSearch } from "../domain/html.js";

export interface WpRendered {
  rendered: string;
  protected?: boolean;
}

export interface WpPost {
  id: number;
  date: string;
  date_gmt?: string;
  modified: string;
  slug: string;
  link: string;
  title: WpRendered;
  excerpt: WpRendered;
  content: WpRendered;
  author?: number;
  featured_media?: number;
  categories?: number[];
  tags?: number[];
  meta?: Record<string, unknown>;
  _embedded?: {
    author?: Array<{ name?: string }>;
    "wp:featuredmedia"?: Array<{
      id?: number;
      source_url?: string;
      alt_text?: string;
      media_details?: { sizes?: Record<string, { source_url?: string }> };
    }>;
    "wp:term"?: Array<Array<{ id: number; name: string; slug: string; taxonomy: string }>>;
  };
}

export interface WpPage {
  id: number;
  date: string;
  modified: string;
  slug: string;
  link: string;
  title: WpRendered;
  content: WpRendered;
  excerpt?: WpRendered;
}

export interface WpTerm {
  id: number;
  name: string;
  slug: string;
  count: number;
  parent?: number;
  description?: string;
}

export interface WpTag extends WpTerm {}

export interface WpList<T> {
  items: T[];
  total: number;
  totalPages: number;
  page: number;
  perPage: number;
}

export interface WpQuery {
  page?: number;
  perPage?: number;
  search?: string;
  categories?: number[];
  categoriesExclude?: number[];
  tags?: number[];
  after?: string;
  before?: string;
  order?: "asc" | "desc";
  orderby?: string;
  slug?: string;
  include?: number[];
  includeContent?: boolean;
}

const categoryCache = new TtlCache<WpTerm[]>(5);
const tagCache = new TtlCache<WpTag[]>(5);
const postCache = new TtlCache<WpPost>(500);
const pageCache = new TtlCache<WpPage>(100);

function buildUrl(path: string, params: Record<string, string | number | boolean | undefined> = {}): string {
  const url = new URL(path.startsWith("http") ? path : `${SITE.api}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function getJson<T>(url: string): Promise<{ data: T; headers: Headers }> {
  const response = await httpGet(url, { accept: "application/json" });
  if (response.status === 404) {
    throw new AppError("NOT_FOUND", `Upstream returned 404: ${url}`);
  }
  if (response.status < 200 || response.status >= 300) {
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      `Upstream returned ${response.status}: ${url}`,
      response.body.slice(0, 500),
    );
  }
  try {
    return { data: JSON.parse(response.body) as T, headers: response.headers };
  } catch {
    throw new AppError("PARSE_FAILED", `Upstream returned invalid JSON: ${url}`);
  }
}

function fieldsFor(includeContent: boolean): string {
  const base = [
    "id",
    "date",
    "modified",
    "slug",
    "link",
    "title",
    "excerpt",
    "categories",
    "tags",
    "featured_media",
    "author",
    "meta",
  ];
  if (includeContent) base.push("content");
  return base.join(",");
}

export async function fetchPosts(query: WpQuery = {}): Promise<WpList<WpPost>> {
  const page = Math.max(1, Math.trunc(query.page ?? 1));
  const perPage = Math.min(Math.max(Math.trunc(query.perPage ?? 20), 1), 100);
  const url = buildUrl("/wp/v2/posts", {
    page,
    per_page: perPage,
    search: query.search,
    categories: query.categories?.join(","),
    categories_exclude: query.categoriesExclude?.join(","),
    tags: query.tags?.join(","),
    after: query.after,
    before: query.before,
    order: query.order ?? "desc",
    orderby: query.orderby ?? "date",
    slug: query.slug,
    include: query.include?.join(","),
    _fields: fieldsFor(Boolean(query.includeContent)),
  });
  const { data, headers } = await getJson<WpPost[]>(url);
  return {
    items: Array.isArray(data) ? data : [],
    total: Number(headers.get("x-wp-total") ?? data.length),
    totalPages: Number(headers.get("x-wp-totalpages") ?? 1),
    page,
    perPage,
  };
}

export async function fetchPostById(id: number): Promise<WpPost> {
  return postCache.getOrSet(`id:${id}`, TTL.post, async () => {
    const url = buildUrl(`/wp/v2/posts/${id}`, { _embed: "1" });
    const { data } = await getJson<WpPost>(url);
    return data;
  });
}

export async function fetchPostBySlug(slug: string): Promise<WpPost> {
  return postCache.getOrSet(`slug:${slug}`, TTL.post, async () => {
    const url = buildUrl("/wp/v2/posts", { slug, per_page: 1, _embed: "1" });
    const { data } = await getJson<WpPost[]>(url);
    const post = data[0];
    if (!post) throw new AppError("NOT_FOUND", `No post found for slug: ${slug}`);
    return post;
  });
}

export function extractPostReference(url: string): { id?: number; slug?: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AppError("INVALID_INPUT", `Invalid URL: ${url}`);
  }
  const idParam = parsed.searchParams.get("p");
  if (idParam && /^\d+$/.test(idParam)) return { id: Number(idParam) };

  const parts = parsed.pathname.split("/").filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index] ?? "";
    if (/^\d+$/.test(part)) return { id: Number(part) };
    if (part && !/^\d{4}$/.test(part)) return { slug: part };
  }
  return {};
}

export async function fetchPostByUrl(url: string): Promise<WpPost> {
  const reference = extractPostReference(url);
  if (reference.id) return fetchPostById(reference.id);
  if (reference.slug) return fetchPostBySlug(reference.slug);
  throw new AppError("INVALID_INPUT", "Could not extract a post ID or slug from the URL.");
}

export async function fetchCategories(): Promise<WpTerm[]> {
  return categoryCache.getOrSet("all", TTL.categories, async () => {
    // The site has 796 categories (verified 2026-11-24), so one page of 100 is
    // not enough to resolve a category by name. Walk the pages, newest counts
    // first, and stop early if the site reports fewer pages than expected.
    const perPage = 100;
    const all: WpTerm[] = [];
    for (let page = 1; page <= 10; page += 1) {
      const url = buildUrl("/wp/v2/categories", {
        per_page: perPage,
        page,
        orderby: "count",
        order: "desc",
        _fields: "id,name,slug,count,parent,description",
      });
      const { data, headers } = await getJson<WpTerm[]>(url);
      const items = Array.isArray(data) ? data : [];
      all.push(...items);
      const totalPages = Number(headers.get("x-wp-totalpages") ?? 1);
      if (items.length < perPage || page >= totalPages) break;
    }
    return all;
  });
}

export async function fetchTags(): Promise<WpTag[]> {
  return tagCache.getOrSet("all", TTL.tags, async () => {
    const url = buildUrl("/wp/v2/tags", { per_page: 100, orderby: "count", order: "desc" });
    const { data } = await getJson<WpTag[]>(url);
    return Array.isArray(data) ? data : [];
  });
}

export async function categoryMap(): Promise<Map<number, WpTerm>> {
  const categories = await fetchCategories();
  return new Map(categories.map((category) => [category.id, category]));
}

// Category names on this site are a mix of Arabic phrases and English/French
// slugs, and most of the 796 categories are one-off buckets named after a single
// concours. These aliases map the words a person actually types onto the few
// categories that group anything. Verified against /wp/v2/categories 2026-11-24.
const CATEGORY_ALIASES: Record<string, string> = {
  concours: "مناظرات الوظيفة العمومية",
  "fonction publique": "مناظرات الوظيفة العمومية",
  public: "مناظرات الوظيفة العمومية",
  "secteur public": "مناظرات الوظيفة العمومية",
  "open concours": "المناظرات المفتوحة",
  open: "المناظرات المفتوحة",
  private: "مناظرات القطاع الخاص",
  "secteur prive": "مناظرات القطاع الخاص",
  results: "نتائج المناظرات",
  resultats: "نتائج المناظرات",
  abroad: "عروض الشغل بالخارج",
  etranger: "عروض الشغل بالخارج",
  news: "أخبار قطاع التشغيل",
  jobs: "5edma",
  emploi: "5edma",
  atct: "atct",
  aneti: "aneti",
  bank: "concours banque 2026",
  banque: "concours banque 2026",
  "2026": "concours tunisie 2026",
};

export async function resolveCategory(input?: string | number): Promise<WpTerm | null> {
  if (input === undefined || input === null || input === "") return null;
  const categories = await fetchCategories();
  if (typeof input === "number" || /^\d+$/.test(String(input))) {
    const id = Number(input);
    return categories.find((category) => category.id === id) ?? null;
  }
  const raw = String(input).trim();
  const normalized = normalizeForSearch(raw);
  const alias = CATEGORY_ALIASES[raw.toLowerCase()] ?? CATEGORY_ALIASES[normalized];
  const target = alias ?? raw;
  const exact = categories.find(
    (category) =>
      category.slug === target ||
      normalizeForSearch(category.name) === normalizeForSearch(target),
  );
  if (exact) return exact;
  const partial = categories.find(
    (category) =>
      normalizeForSearch(category.name).includes(normalizeForSearch(target)) ||
      category.slug.includes(normalizeForSearch(target).replace(/\s+/g, "-")),
  );
  return partial ?? null;
}

export async function fetchPages(): Promise<WpPage[]> {
  const url = buildUrl("/wp/v2/pages", {
    per_page: 100,
    _fields: "id,date,modified,slug,link,title,excerpt",
  });
  const { data } = await getJson<WpPage[]>(url);
  return Array.isArray(data) ? data : [];
}

export async function fetchPageById(id: number): Promise<WpPage> {
  return pageCache.getOrSet(`id:${id}`, TTL.pages, async () => {
    const url = buildUrl(`/wp/v2/pages/${id}`);
    const { data } = await getJson<WpPage>(url);
    return data;
  });
}

export async function fetchPageBySlug(slug: string): Promise<WpPage> {
  return pageCache.getOrSet(`slug:${slug}`, TTL.pages, async () => {
    const url = buildUrl("/wp/v2/pages", { slug, per_page: 1 });
    const { data } = await getJson<WpPage[]>(url);
    const page = data[0];
    if (!page) throw new AppError("NOT_FOUND", `No page found for slug: ${slug}`);
    return page;
  });
}

export async function fetchSiteInfo(): Promise<{
  name: string;
  description: string;
  url: string;
  namespaces: string[];
  totalPosts: number;
  totalPages: number;
  totalCategories: number;
}> {
  const [index, posts] = await Promise.all([
    getJson<{ name: string; description: string; url: string; namespaces: string[] }>(
      buildUrl("/"),
    ),
    fetchPosts({ perPage: 1, categoriesExclude: [] }),
  ]);
  const categories = await fetchCategories();
  return {
    name: index.data.name,
    description: index.data.description,
    url: index.data.url,
    namespaces: index.data.namespaces ?? [],
    totalPosts: posts.total,
    // The probe asked for one post per page, so the header reports one page per
    // post. Report the page count a caller actually gets at the 100-post limit.
    totalPages: Math.ceil(posts.total / 100),
    totalCategories: categories.length,
  };
}

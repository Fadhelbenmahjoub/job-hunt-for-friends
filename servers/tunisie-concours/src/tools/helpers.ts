import { getPage } from "../client/http.js";
import { PATHS } from "../config.js";
import { parseList } from "../domain/parse.js";
import type { ConcoursCard } from "../domain/parse.js";
import type { DeadlineStatus } from "../domain/deadline.js";

export async function loadCards(lang: "fr" | "ar" = "fr"): Promise<ConcoursCard[]> {
  const path = lang === "ar" ? PATHS.arList : PATHS.frList;
  const res = await getPage(path, lang);
  return parseList(res.body);
}

export interface CardFilter {
  query?: string;
  level?: string;
  sector?: string;
  employer?: string;
  governorate?: string;
  status?: DeadlineStatus;
}

export function filterCards(cards: ConcoursCard[], f: CardFilter): ConcoursCard[] {
  const q = (f.query ?? '').toLocaleLowerCase();
  return cards.filter((c) => {
    if (q && !`${c.title} ${c.employer ?? ''}`.toLocaleLowerCase().includes(q)) return false;
    if (f.level && c.level !== f.level) return false;
    if (f.sector && c.sector !== f.sector) return false;
    if (f.employer && c.employer !== f.employer) return false;
    if (f.governorate && c.governorate !== f.governorate) return false;
    if (f.status && c.status !== f.status) return false;
    return true;
  });
}

export function paginate<T>(items: T[], limit: number, page: number): { items: T[]; total: number; page: number; total_pages: number; next_page: number | null } {
  const total = items.length;
  const total_pages = total === 0 ? 0 : Math.ceil(total / limit);
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    total,
    page,
    total_pages,
    next_page: page < total_pages ? page + 1 : null,
  };
}

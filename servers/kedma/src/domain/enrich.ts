import { fetchPostById } from "../client/feed.js";
import { computeStatus } from "./dates.js";
import { extractDeadlineFromHtml } from "./deadline.js";
import type { JobCard } from "./normalize.js";
import { isJobType } from "./taxonomy.js";
import { mapWithConcurrency } from "../util/concurrency.js";

export interface EnrichResult {
  checked: number;
  found: number;
  errors: number;
}

export async function enrichDeadlines(cards: JobCard[], maxFetch = 40): Promise<EnrichResult> {
  const candidates = cards
    .filter((card) => !card.deadline && card.id && isJobType(card.type))
    .slice(0, Math.max(0, maxFetch));

  let found = 0;
  let errors = 0;

  await mapWithConcurrency(candidates, 4, async (card) => {
    if (!card.id) {
      return;
    }
    try {
      const entry = await fetchPostById(card.id);
      const deadline = extractDeadlineFromHtml(entry.content?.$t ?? "");
      if (deadline) {
        found += 1;
        const status = computeStatus(deadline.iso);
        card.deadline = { iso: deadline.iso, label: deadline.label, source: deadline.source };
        card.deadline_label = deadline.label;
        card.status = status.status;
        card.days_remaining = status.daysRemaining;
      }
    } catch {
      errors += 1;
    }
  });

  return { checked: candidates.length, found, errors };
}

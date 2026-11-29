import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { toErrorPayload } from "../util/errors.js";
import type { JobCard } from "../domain/normalize.js";
import type { DeadlineStatus } from "../domain/dates.js";

export type ToolResult = CallToolResult;

export function jsonResult(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

export function errorResult(error: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(toErrorPayload(error), null, 2) }],
    isError: true,
  };
}

export async function runTool(task: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return jsonResult(await task());
  } catch (error) {
    return errorResult(error);
  }
}

export function clampInt(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max);
}

export function filterByStatus(cards: JobCard[], status: string): JobCard[] {
  if (status === "any") {
    return cards;
  }
  return cards.filter((card) => card.status === (status as DeadlineStatus));
}

export function sortCards(
  cards: JobCard[],
  order: "newest" | "oldest" | "deadline",
): JobCard[] {
  const copy = [...cards];
  if (order === "oldest") {
    copy.sort((left, right) => (left.published ?? "").localeCompare(right.published ?? ""));
    return copy;
  }
  if (order === "deadline") {
    copy.sort((left, right) => {
      if (left.deadline && right.deadline) {
        return left.deadline.iso.localeCompare(right.deadline.iso);
      }
      if (left.deadline) {
        return -1;
      }
      if (right.deadline) {
        return 1;
      }
      return (right.published ?? "").localeCompare(left.published ?? "");
    });
    return copy;
  }
  copy.sort((left, right) => (right.published ?? "").localeCompare(left.published ?? ""));
  return copy;
}

export function paginate<T>(items: T[], page: number, limit: number): T[] {
  const start = (page - 1) * limit;
  return items.slice(start, start + limit);
}

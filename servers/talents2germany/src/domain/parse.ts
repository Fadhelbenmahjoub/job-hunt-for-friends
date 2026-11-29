/**
 * Pure parsing of the Next.js App Router flight data embedded in the profile
 * page HTML. No network, no files. The site renders profile data server-side
 * and passes it to the page as `candidateData` inside `self.__next_f.push(...)`.
 */

export interface Candidate {
  candidate_id?: string;
  job_title?: string | null;
  name?: string | null;
  email?: string | null;
  phone_number?: string | null;
  address?: string | null;
  salary_local_currency?: string | null;
  portfolio_url?: string | null;
  profile_summary?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  education?: unknown[];
  experiences?: unknown[];
  certificates?: unknown[];
  achievements?: unknown[];
  files?: unknown[];
  projects?: unknown[];
  candidateFiles?: unknown[];
  [key: string]: unknown;
}

/** Join all `self.__next_f.push([1,"..."])` string literals into one flight payload. */
export function extractFlight(html: string): string {
  const chunks: string[] = [];
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    try {
      chunks.push(JSON.parse(m[1]));
    } catch {
      // ignore malformed chunks
    }
  }
  return chunks.join("");
}

/**
 * Extract a balanced JSON object that follows `key:` in a string.
 * Returns null when the key is missing or the braces do not balance.
 */
export function extractObjectAfterKey(text: string, key: string): Record<string, unknown> | null {
  const idx = text.indexOf(key);
  if (idx < 0) return null;
  const colon = text.indexOf(":", idx);
  if (colon < 0) return null;
  const start = colon + 1;
  let depth = 0;
  let end = -1;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end < 0) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function parseCandidate(html: string): Candidate | null {
  const wrapper = extractObjectAfterKey(extractFlight(html), "candidateData");
  const candidate = wrapper?.candidate;
  return candidate && typeof candidate === "object" ? (candidate as Candidate) : null;
}

/** True when the signed-in profile is present in the page. */
export function isLoggedIn(html: string): boolean {
  return parseCandidate(html) !== null;
}

export function toProfile(candidate: Candidate) {
  const identity = {
    candidate_id: candidate.candidate_id ?? null,
    name: candidate.name ?? null,
    email: candidate.email ?? null,
    phone_number: candidate.phone_number ?? null,
    address: candidate.address ?? null,
    job_title: candidate.job_title ?? null,
    salary_local_currency: candidate.salary_local_currency ?? null,
    portfolio_url: candidate.portfolio_url ?? null,
    profile_summary: candidate.profile_summary ?? null,
    created_at: candidate.createdAt ?? null,
    updated_at: candidate.updatedAt ?? null,
  };
  return {
    ok: true,
    identity,
    education: candidate.education ?? [],
    experiences: candidate.experiences ?? [],
    certificates: candidate.certificates ?? [],
    achievements: candidate.achievements ?? [],
    projects: candidate.projects ?? [],
    files: candidate.files ?? [],
    candidate_files: candidate.candidateFiles ?? [],
  };
}

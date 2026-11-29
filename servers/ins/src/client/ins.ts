import { SITE, USER_AGENT } from "../config.js";

export interface InsPlan {
  code: string;
  title: string;
  url: string;
}

export interface InsPlanDetail extends InsPlan {
  requirements?: string;
  description?: string;
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      "Accept": "text/html,application/xhtml+xml",
      "Accept-Language": "ar,fr;q=0.9,en;q=0.8",
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export async function listPlans(): Promise<InsPlan[]> {
  const html = await fetchHtml(SITE.posts);
  const plans: InsPlan[] = [];
  const blocks = html.split(/<h3[^>]*>/i).slice(1);
  for (const block of blocks) {
    const titleMatch = block.match(/^([\s\S]*?)<\/h3>/i);
    const linkMatch = block.match(/href="(\/postuler\/([A-Z0-9_]+))"/i);
    if (titleMatch && linkMatch) {
      const title = stripTags(titleMatch[1]);
      const code = linkMatch[2];
      if (title && code) {
        plans.push({ code, title, url: SITE.origin + linkMatch[1] });
      }
    }
  }
  if (plans.length === 0) {
    const linkRe = /href="(\/postuler\/([A-Z0-9_]+))"/gi;
    let lm: RegExpExecArray | null;
    const seen = new Set<string>();
    while ((lm = linkRe.exec(html)) !== null) {
      const code = lm[2];
      if (seen.has(code)) continue;
      seen.add(code);
      plans.push({ code, title: code, url: SITE.origin + lm[1] });
    }
  }
  return plans;
}

export async function getPlan(code: string): Promise<InsPlanDetail> {
  const url = `${SITE.origin}/postuler/${code}`;
  const [plans, html] = await Promise.all([listPlans(), fetchHtml(url)]);
  const found = plans.find((p) => p.code === code);
  const plan: InsPlanDetail = { code, title: found?.title ?? code, url };
  const reqMatch =
    html.match(/المؤهل والشهادة المطلوبة[^<]*<\/strong>\s*([^<]+)/) ||
    html.match(/المؤهل والشهادة المطلوبة\s*[:：]?\s*([^<]+)/);
  if (reqMatch) plan.requirements = reqMatch[1].trim();
  const plansMatch = html.match(/عدد الخطط\s*:\s*(\d+)/);
  const jortMatch = html.match(/الرائد الرسمي[^<]{0,60}/);
  const desc: string[] = [];
  if (plansMatch) desc.push(`عدد الخطط: ${plansMatch[1]}`);
  if (jortMatch) desc.push(jortMatch[0].trim());
  if (desc.length) plan.description = desc.join(" | ");
  return plan;
}
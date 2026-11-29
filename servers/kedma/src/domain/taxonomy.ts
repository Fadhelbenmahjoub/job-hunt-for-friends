import { normalizeForMatch } from "./text.js";

export type JobType = "concours" | "emploi" | "stage" | "results" | "news" | "abroad" | "other";

export interface CategoryDef {
  key: string;
  label: string;
  description: string;
  type: JobType;
  aliases: string[];
}

export const CATEGORIES: CategoryDef[] = [
  {
    key: "concours",
    label: "Concours",
    description: "Public-sector competitions (مناظرات الوظيفة العمومية).",
    type: "concours",
    aliases: [
      "concours",
      "concours publics",
      "concours fonction publique",
      "مناظرة",
      "مناظرات",
      "مناظرات الوظيفة العمومية",
      "الوظيفة العمومية",
    ],
  },
  {
    key: "emploi",
    label: "Offres d'emploi",
    description: "Private and public job offers (عروض الشغل).",
    type: "emploi",
    aliases: [
      "emploi",
      "offre d'emploi",
      "offres d'emploi",
      "offres emploi",
      "jobs",
      "recrute",
      "recrutement",
      "شغل",
      "عروض الشغل",
      "عرض شغل",
      "انتداب",
      "إنتداب",
      "توظيف",
      "عمل",
    ],
  },
  {
    key: "private",
    label: "عروض الشغل الخاصة",
    description: "Private-sector job offers only.",
    type: "emploi",
    aliases: ["private", "secteur privé", "secteur prive", "offres privées", "عروض الشغل الخاصة"],
  },
  {
    key: "abroad",
    label: "عروض الشغل بالخارج",
    description: "Jobs and competitions abroad.",
    type: "abroad",
    aliases: [
      "abroad",
      "etranger",
      "étranger",
      "emploi à l'étranger",
      "emploi a l'etranger",
      "خارج",
      "بالخارج",
      "عروض الشغل بالخارج",
      "مناظرة خارجية",
      "مناظرات خارجية",
    ],
  },
  {
    key: "stage",
    label: "stage",
    description: "Internships and traineeships (تربصات).",
    type: "stage",
    aliases: ["stage", "stages", "internship", "تربص", "تربصات"],
  },
  {
    key: "results",
    label: "نتائج مناظرات",
    description: "Competition results and announcements (نتائج).",
    type: "results",
    aliases: ["results", "resultats", "résultats", "resultat", "نتائج", "نتائج مناظرات"],
  },
  {
    key: "news",
    label: "أخبار التشغيل",
    description: "Employment news and announcements.",
    type: "news",
    aliases: ["news", "actualites", "actualités", "أخبار", "أخبار التشغيل"],
  },
];

const ALIAS_TO_LABEL = new Map<string, string>();
for (const category of CATEGORIES) {
  ALIAS_TO_LABEL.set(normalizeForMatch(category.key), category.label);
  ALIAS_TO_LABEL.set(normalizeForMatch(category.label), category.label);
  for (const alias of category.aliases) {
    ALIAS_TO_LABEL.set(normalizeForMatch(alias), category.label);
  }
}

export function resolveCategory(input: string | undefined | null): string | undefined {
  if (!input) {
    return undefined;
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return undefined;
  }
  const mapped = ALIAS_TO_LABEL.get(normalizeForMatch(trimmed));
  return mapped ?? trimmed;
}

export function categoryDefinition(label: string): CategoryDef | undefined {
  return CATEGORIES.find(
    (category) =>
      normalizeForMatch(category.label) === normalizeForMatch(label) ||
      normalizeForMatch(category.key) === normalizeForMatch(label),
  );
}

const TYPE_RULES: Array<{ type: JobType; pattern: RegExp }> = [
  { type: "results", pattern: /(نتائج|نتيجة|r[ée]sultat|resultat)/i },
  { type: "stage", pattern: /(stage|stages|تربص|تربصات)/i },
  {
    type: "abroad",
    pattern: /(بالخارج|à l'étranger|a l'etranger|etranger|étranger|immigration|canada|allemagne|qatar|japon|cor[ée]e du sud)/i,
  },
  { type: "concours", pattern: /(concours|مناظر)/i },
  { type: "emploi", pattern: /(emploi|recrute|recrutement|offre|شغل|انتداب|إنتداب|توظيف|عمل)/i },
  { type: "news", pattern: /(أخبار|actualit|news)/i },
];

export function detectType(categories: string[], title: string): JobType {
  const haystack = `${title} ${categories.join(" ")}`;
  for (const rule of TYPE_RULES) {
    if (rule.pattern.test(haystack)) {
      return rule.type;
    }
  }
  return "other";
}

export function isJobType(type: JobType): boolean {
  return type === "concours" || type === "emploi" || type === "stage" || type === "abroad";
}

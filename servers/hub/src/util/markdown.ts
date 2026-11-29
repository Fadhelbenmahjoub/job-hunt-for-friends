/** Minimal Markdown helpers for the hand-maintained profile and tracker files. */

export interface MarkdownSection {
  level: number;
  title: string;
  body: string;
}

export interface MarkdownTable {
  headers: string[];
  rows: string[][];
}

/** Split a document into its `#`..`###` sections, keeping the text before the first heading. */
export function splitSections(markdown: string): MarkdownSection[] {
  const sections: MarkdownSection[] = [];
  let current: MarkdownSection = { level: 0, title: "", body: "" };
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      sections.push(current);
      current = { level: heading[1].length, title: heading[2].trim(), body: "" };
    } else {
      current.body += `${line}\n`;
    }
  }
  sections.push(current);
  return sections.filter((section) => section.title || section.body.trim());
}

/** Split one table line into trimmed cells, honouring escaped pipes. */
export function splitRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, "|").trim());
}

/** Parse every pipe table in a block of Markdown. */
export function parseTables(markdown: string): MarkdownTable[] {
  const tables: MarkdownTable[] = [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  for (let index = 0; index < lines.length - 1; index += 1) {
    const header = lines[index].trim();
    const divider = lines[index + 1].trim();
    if (!header.startsWith("|") || !/^\|?\s*:?-{2,}/.test(divider)) continue;
    const table: MarkdownTable = { headers: splitRow(header), rows: [] };
    index += 2;
    while (index < lines.length && lines[index].trim().startsWith("|")) {
      table.rows.push(splitRow(lines[index]));
      index += 1;
    }
    tables.push(table);
  }
  return tables;
}

/** Drop bold/code/link decoration so values can be used in forms. */
export function plainText(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

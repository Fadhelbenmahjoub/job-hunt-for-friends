import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerJobTools } from "./jobs.js";
import { registerSearchTools } from "./search.js";
import { registerDeadlineTools } from "./deadlines.js";
import { registerTaxonomyTools } from "./taxonomy.js";
import { registerContentTools } from "./content.js";
import { registerMetaTools } from "./meta.js";

export function registerAllTools(server: McpServer): void {
  registerJobTools(server);
  registerSearchTools(server);
  registerDeadlineTools(server);
  registerTaxonomyTools(server);
  registerContentTools(server);
  registerMetaTools(server);
}

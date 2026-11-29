import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerJobTools } from "./jobs.js";
import { registerMetaTools } from "./meta.js";

export function registerAllTools(server: McpServer): void {
  registerMetaTools(server);
  registerJobTools(server);
}
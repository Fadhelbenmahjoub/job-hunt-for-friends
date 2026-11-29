import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerMetaTools } from "./meta.js";
import { registerAccountTools } from "./account.js";
import { registerProfileTools } from "./profile.js";
import { registerJobTools } from "./jobs.js";

export function registerAllTools(server: McpServer): void {
  registerMetaTools(server);
  registerAccountTools(server);
  registerProfileTools(server);
  registerJobTools(server);
}

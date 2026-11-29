import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerMetaTools } from "./meta.js";
import { registerAccountTools } from "./account.js";
import { registerJobTools } from "./jobs.js";
import { registerApplicationTools } from "./applications.js";
import { registerResumeTools } from "./resume.js";

export function registerAllTools(server: McpServer): void {
  registerMetaTools(server);
  registerAccountTools(server);
  registerJobTools(server);
  registerApplicationTools(server);
  registerResumeTools(server);
}

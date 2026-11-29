import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPlanTools } from "./plans.js";

export function registerAllTools(server: McpServer): void {
  registerPlanTools(server);
}
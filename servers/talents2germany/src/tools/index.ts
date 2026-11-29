import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerProfileTools } from "./profile.js";

export function registerAllTools(server: McpServer): void {
  registerProfileTools(server);
}
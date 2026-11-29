import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { listPlans, getPlan } from "../client/ins.js";

export function registerPlanTools(server: McpServer): void {
  server.tool(
    "list_plans",
    "List the concours plans currently open on concours.ins.tn (INS). Returns plan code, title and registration URL.",
    {},
    async () => {
      const plans = await listPlans();
      return {
        content: [{ type: "text", text: JSON.stringify({ ok: true, count: plans.length, plans }, null, 2) }],
      };
    },
  );

  server.tool(
    "get_plan",
    "Fetch details for one INS concours plan by its code (e.g. ING_INFO_2026). Returns title, requirements and registration URL.",
    { code: z.string().min(1) },
    async ({ code }) => {
      const plan = await getPlan(code);
      return {
        content: [{ type: "text", text: JSON.stringify({ ok: true, plan }, null, 2) }],
      };
    },
  );
}
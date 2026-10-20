import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import {
  agentScenarios,
  AMBIGUOUS_STAR,
  CATALOG,
  ENCOUNTER_SQL,
  JOB_NODE,
  MCP_TOOLS,
  PROCEDURE_SQL,
  STAR_WITH_CATALOG,
  URN_NODE,
  parseBigQueryScript,
  runEstate,
  toIntermediate,
} from "@lineage-foundry/engine";
import { handleMcp } from "@lineage-foundry/mcp-server";
import { Hono } from "hono";
import { cors } from "hono/cors";

const SQL_LIMIT = 100_000;

const app = new Hono();
app.use("/api/*", cors());
app.use("/mcp", cors());

app.get("/api/health", (c) => c.json({ ok: true, service: "gateway" }));

app.get("/api/workbench", (c) => {
  const estate = runEstate();
  return c.json({
    estate,
    scenarios: agentScenarios(estate.fragments),
    tools: MCP_TOOLS,
    urnNode: URN_NODE,
    jobNode: JOB_NODE,
    intermediates: Object.fromEntries(estate.fragments.map((fragment) => [fragment.jobId, toIntermediate(fragment)])),
    presets: [
      { id: "mart", label: "Encounter mart", sql: ENCOUNTER_SQL },
      { id: "proc", label: "Dynamic procedure", sql: PROCEDURE_SQL },
      { id: "star", label: "Star with catalog", sql: STAR_WITH_CATALOG },
      { id: "amb", label: "Ambiguous star", sql: AMBIGUOUS_STAR },
    ],
  });
});

app.post("/api/parse", async (c) => {
  const body = await c.req.json().catch(() => null);
  const sql = body && typeof body === "object" && "sql" in body ? body.sql : undefined;
  if (typeof sql !== "string" || sql.length === 0 || sql.length > SQL_LIMIT) {
    return c.json({ error: "sql must be a non-empty string under 100000 characters" }, 400);
  }
  return c.json(parseBigQueryScript(sql, CATALOG));
});

app.post("/mcp", async (c) => {
  const body = await c.req.json().catch(() => null);
  return c.json(handleMcp(body));
});

app.use("/*", serveStatic({ root: "../../apps/workbench/dist" }));
app.get("/*", serveStatic({ path: "../../apps/workbench/dist/index.html" }));

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`gateway http://127.0.0.1:${port}`);
});

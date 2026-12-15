import { Hono } from "hono";
import type { Context } from "hono";
import { createMcpFetchHandler } from "@vidora/mcp";
import { getMcpTools, runInMcpRequest } from "@/utils/mcp/tools";
import { authorizeMcp } from "@/utils/mcp/control";
import { skillResources } from "@/utils/mcp/resources";
import { translateError, translateMessage } from "@/lib/i18n";
import { toHttpRequest } from "@/http/request";

export const mcpServer = new Hono();

const handler = createMcpFetchHandler({
  getTools: getMcpTools,
  resources: skillResources,
  translate: translateMessage,
  translateError,
});

const serve = async (c: Context) => {
  const req = toHttpRequest(c);
  if (!authorizeMcp(req)) {
    return c.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: translateMessage("MCP 未开启或访问凭证无效") } }, 401, {
      "WWW-Authenticate": 'Bearer realm="vidora"',
    });
  }
  return runInMcpRequest(req, () => handler.fetch(c.req.raw));
};

mcpServer.all("/", serve);
mcpServer.all("/*", serve);

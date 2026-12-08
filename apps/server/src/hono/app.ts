import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { serveStatic } from "hono/bun";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { error, errorFromCause, success } from "@/lib/responseFormat";
import { settings } from "./routes/settings";
import { workspaces } from "./routes/workspaces";
import { nodes } from "./routes/nodes";
import { tools } from "./routes/tools";
import { ext } from "./routes/ext";
import { plugins } from "./routes/plugins";
import { providers } from "./routes/providers";
import { ai } from "./routes/ai";
import { aiGeneration } from "./routes/aiGeneration";
import { assets } from "./routes/assets";
import { skills } from "./routes/skills";
import { agents } from "./routes/agents";
import { ffmpeg } from "./routes/ffmpeg";
import { singleAgent } from "./routes/singleAgent";
import { media } from "./routes/media";
import { browser } from "./routes/browser";
import { mcp } from "./routes/mcp";
import { mcpServer } from "./routes/mcpServer";
import { a2a } from "./routes/a2a";
import { agent } from "./routes/agent";
import { pluginServer } from "./routes/pluginServer";

const allowedOrigins = new Set([
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

const desktopToken = process.env.VIDORA_DESKTOP_TOKEN;

export const app = new Hono();

app.use("*", logger());
app.use(
  "/api/*",
  cors({
    origin: origin => (allowedOrigins.has(origin) ? origin : null),
    allowHeaders: ["Authorization", "Content-Type", "Cache-Control", "x-vidora-workspace", "x-vidora-mcp-token", "Accept-Language"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    maxAge: 600,
  }),
);

app.use("/api/*", async (c, next) => {
  if (c.req.method === "OPTIONS" || c.req.path === "/api/health") return next();
  const host = c.req.header("host") ?? "";
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) return c.json(error("只允许本机访问", null, 403), 403);
  // ACT: 原生 EventSource 不能设置请求头，允许与桌面 token 一致的 query token。
  if (desktopToken && c.req.header("authorization") !== `Bearer ${desktopToken}` && c.req.query("token") !== desktopToken) {
    return c.json(error("桌面访问凭据无效", null, 403), 403);
  }
  await next();
});

app.get("/api/health", c => c.json(success({ ok: true })));


app.route("/api/settings", settings);
app.route("/api/workspaces", workspaces);
app.route("/api/nodes", nodes);
app.route("/api/tools", tools);
app.route("/api/ext", ext);
app.route("/api/plugins", plugins);
app.route("/api/providers", providers);
app.route("/api/ai", aiGeneration);
app.route("/api/ai", ai);
app.route("/api/assets", assets);
app.route("/api/skills", skills);
app.route("/api/agents", agents);
app.route("/api/ffmpeg", ffmpeg);
app.route("/api/singleAgent", singleAgent);
app.route("/api/media", media);
app.route("/api/browser", browser);
app.route("/api/mcp", mcp);
app.route("/mcp", mcpServer);
app.route("/a2a", a2a);
app.route("/api/agent", agent);
app.route("/api/pluginServer", pluginServer);

app.all("/api/*", c => c.json(error("接口不存在", null, 404), 404));

const webRoot = process.env.VIDORA_WEB_ROOT;
if (webRoot) app.use("*", serveStatic({ root: webRoot }));

app.onError((cause, c) => {
  const body = errorFromCause(cause);
  const status = (body.code >= 400 && body.code <= 599 ? body.code : 500) as ContentfulStatusCode;
  return c.json(body, status);
});

export default app;

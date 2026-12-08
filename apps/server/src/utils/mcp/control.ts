import { timingSafeEqual } from "node:crypto";
import type { HttpRequest as Request } from "@/lib/httpRequest";
import { z } from "zod";
import conf from "@/utils/conf";
import { getRuntimePlatform } from "@/lib/platform";

export const controlStateSchema = z.object({
  directory: z.string().max(4096).nullable(),
  canvasId: z.string().max(256).nullable(),
  panel: z.string().max(32),
  projectList: z.array(z.object({ directory: z.string().max(4096), name: z.string().max(256), lastOpenedAt: z.number() })).max(1000),
  tools: z.array(z.object({
    nodeId: z.string().max(256), name: z.templateLiteral(["node:", z.string()]), nodeLabel: z.string().max(200).optional(),
    description: z.string().max(4000), parameters: z.record(z.string(), z.json()),
  })).max(10000),
}).passthrough();

type ControlState = z.infer<typeof controlStateSchema>;
type ControlResult = { result?: unknown; error?: string };
export type ControlSink = { write(chunk: string): void; end?(): void; destroyed?: boolean };
type PendingControl = { id: string; readOnly: boolean; finish(result: ControlResult): void };
type LastCall = { id: string; name: string; readOnly: boolean; startedAt: number; finishedAt?: number; durationMs?: number; status: "running" | "succeeded" | "failed"; error?: string };
type Connection = { id: string; state: ControlState; revision: number; req: Request; response: ControlSink; signal: AbortSignal; pending: Map<string, PendingControl>; lastCall?: LastCall };
// ACT: 控制连接只属于当前单进程，重连重新注册，不持久化运行中的命令。
const connections = new Map<string, Connection>();
// ACT: 只读查询不改变画布，可以并行；写调用仍要求独占，避免多个写互相覆盖。
const readOnlyControlNames = new Set(["getCanvas", "findCanvasNodes", "getCanvasNodes", "getCanvasEdges", "getNodeTools", "getSettings"]);

export function getMcpSettings() {
  const value = conf.get("settings", {}).mcp as { enabled?: unknown; token?: unknown; port?: unknown } | undefined;
  return {
    enabled: value?.enabled === true,
    token: typeof value?.token === "string" ? value.token : "",
    port: typeof value?.port === "number" && Number.isInteger(value.port) && value.port >= 1 && value.port <= 65535 ? value.port : 10588,
  };
}

function allowedHost(req: Request) {
  return !getRuntimePlatform().requiresLocalHost || ["localhost", "127.0.0.1", "[::1]"].includes(req.hostname);
}

function hasDesktopToken(req: Request) {
  const expected = process.env.VIDORA_DESKTOP_TOKEN;
  if (!expected) return false;
  const queryToken = typeof req.query.token === "string" ? req.query.token : undefined;
  return req.get("authorization") === `Bearer ${expected}` || queryToken === expected;
}

export function getAppOrigin(req: Request) {
  const source = req.get("origin") ?? req.get("referer");
  if (!source || !allowedHost(req)) throw Object.assign(new Error("只允许 vidora 页面访问控制连接"), { status: 403 });
  let url: URL;
  try { url = new URL(source); }
  catch { throw Object.assign(new Error("页面来源无效"), { status: 403 }); }
  // Tauri 的 WebView 源与 sidecar 不同源；只对持有本次启动 token 的桌面请求放行。
  const tauriOrigin = url.protocol === "tauri:" || ["tauri.localhost", "localhost", "127.0.0.1"].includes(url.hostname);
  if (tauriOrigin && hasDesktopToken(req)) return url.origin === "null" ? "http://127.0.0.1" : url.origin;
  if (!["http:", "https:"].includes(url.protocol) || url.host !== req.get("host")) throw Object.assign(new Error("页面来源与服务地址不一致"), { status: 403 });
  return url.origin;
}

export function authorizeMcp(req: Request, allowMcpHeader = false) {
  const { enabled, token } = getMcpSettings();
  if (!enabled || token.length < 32 || !allowedHost(req)) return false;
  // ACT: 页面控制请求的 Authorization 留给桌面令牌，MCP 令牌改由专用请求头携带。
  const credential = allowMcpHeader ? req.get("x-vidora-mcp-token") ?? req.get("authorization") : req.get("authorization");
  const actual = Buffer.from(credential ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  if (req.get("origin")) {
    try { getAppOrigin(req); } catch { return false; }
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function assertAppRequest(req: Request) {
  getAppOrigin(req);
  if (!hasDesktopToken(req) && req.get("x-vidora-workspace") !== "1") throw Object.assign(new Error("只允许 vidora 页面访问控制连接"), { status: 403 });
}

export function assertControlRequest(req: Request) {
  assertAppRequest(req);
  if (!authorizeMcp(req, true)) throw Object.assign(new Error("MCP 未开启或访问凭证无效"), { status: 403 });
}

export function listConnections() {
  return [...connections.values()].map(({ id, state }) => ({ id, state }));
}

export function getControlHealth() {
  return [...connections.values()].map(({ id, state, revision, pending, lastCall }) => ({
    id,
    directory: state.directory,
    canvasId: state.canvasId,
    panel: state.panel,
    revision,
    pending: [...pending.values()].map(item => ({ id: item.id, readOnly: item.readOnly })),
    lastCall: lastCall ? { ...lastCall, ...(lastCall.error ? { error: lastCall.error.slice(0, 2000) } : {}) } : null,
  }));
}

export function getConnection(id?: string, directory?: string) {
  if (id) {
    const connection = connections.get(id);
    if (!connection) throw new Error("vidora 页面已断开，请重新调用 getAppState");
    return connection;
  }
  const matches = [...connections.values()].filter(item => !directory || item.state.directory === directory);
  if (matches.length > 1) throw new Error("存在多个 vidora 页面，请用 target.connectionId 指定操作目标");
  return matches[0];
}

export function connectControl(id: string, req: Request, response: ControlSink) {
  if (connections.has(id)) throw Object.assign(new Error("控制连接已存在"), { status: 409 });
  const lifetime = new AbortController();
  const connection: Connection = { id, req, response, signal: lifetime.signal, revision: 0, pending: new Map(), state: { directory: null, canvasId: null, panel: "home", projectList: [], tools: [] } };
  connections.set(id, connection);
  response.write(`data: ${JSON.stringify({ type: "ready" })}\n\n`);
  const heartbeat = setInterval(() => response.write(": keepalive\n\n"), 20000);
  return () => {
    clearInterval(heartbeat);
    if (connections.get(id) === connection) connections.delete(id);
    for (const pending of connection.pending.values()) pending.finish({ error: "vidora 页面已断开，操作已取消" });
    connection.pending.clear();
    lifetime.abort(new Error("vidora 页面已断开，操作已取消"));
  };
}

export function updateControlState(id: string, revision: number, state: ControlState) {
  const connection = getConnection(id)!;
  if (revision <= connection.revision) return;
  connection.revision = revision;
  connection.state = state;
}

export function finishControlCall(connectionId: string, callId: string, result: ControlResult) {
  const connection = getConnection(connectionId)!;
  const pending = connection.pending.get(callId);
  if (!pending) throw Object.assign(new Error("控制命令已取消或不存在"), { status: 404 });
  pending.finish(result);
}

export function callControl(connectionId: string, name: string, args: Record<string, unknown>, signal: AbortSignal, directory?: string) {
  signal.throwIfAborted();
  const connection = getConnection(connectionId)!;
  const readOnly = readOnlyControlNames.has(name);
  if (!readOnly && connection.pending.size) throw new Error("此页面正在执行另一条控制命令，请等待完成");
  if (directory && connection.state.directory !== directory) throw new Error("工作区已切换，请重新调用 getAppState");
  const callId = crypto.randomUUID();
  const call: LastCall = { id: callId, name, readOnly, startedAt: Date.now(), status: "running" };
  connection.lastCall = call;
  return new Promise<unknown>((resolve, reject) => {
    let entry: PendingControl | undefined;
    const finish = ({ result, error }: ControlResult) => {
      if (!entry || connection.pending.get(callId) !== entry) return;
      connection.pending.delete(callId);
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      call.finishedAt = Date.now();
      call.durationMs = call.finishedAt - call.startedAt;
      call.status = error === undefined ? "succeeded" : "failed";
      if (error !== undefined) call.error = error;
      console.error(`[mcp-control] finish ${name}`, JSON.stringify({
        connectionId, callId, readOnly, durationMs: call.durationMs, status: call.status,
        error: error?.slice(0, 500), pending: connection.pending.size,
      }));
      if (error !== undefined) reject(new Error(error));
      else resolve(result);
    };
    const abort = () => {
      if (!connection.response.destroyed) connection.response.write(`data: ${JSON.stringify({ type: "cancel", callId })}\n\n`);
      finish({ error: "控制命令已取消或超时" });
    };
    // ACT: A2A/MCP 的转写与 Agent 共用浏览器 ASR 超时，避免长音频在两分钟时被截断。
    const timer = name === "transcribeAudio" ? undefined : setTimeout(abort, name === "developPlugin" ? 360000 : 120000);
    entry = { id: callId, readOnly, finish };
    connection.pending.set(callId, entry);
    signal.addEventListener("abort", abort, { once: true });
    console.error(`[mcp-control] start ${name}`, JSON.stringify({
      connectionId, callId, readOnly, pending: connection.pending.size, directory: directory ?? null,
    }));
    connection.response.write(`data: ${JSON.stringify({ type: "call", callId, name, args, directory })}\n\n`);
  });
}

for (const key of ["settings.mcp.enabled", "settings.mcp.token"] as const) conf.onDidChange(key, () => {
  for (const connection of connections.values()) {
    for (const pending of connection.pending.values()) pending.finish({ error: "MCP 设置已修改，控制命令已取消" });
    connection.pending.clear();
    connection.response.end?.();
  }
  connections.clear();
});

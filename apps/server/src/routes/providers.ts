import { Hono } from "hono";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { providerHeadersSchema } from "@/utils/ai/provider";
import { stream } from "hono/streaming";
import { toHttpRequest } from "@/http/request";

export const providers = new Hono();

providers.use("*", async (c, next) => {
  if (c.req.method !== "GET") u.mcpControl.assertAppRequest(toHttpRequest(c));
  await next();
});

providers.post("/models", async c => {
  const parsed = z.object({
    apiUrl: z.url().refine(value => {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
    }, "请填写不含查询参数的 HTTP API 基础地址"),
    protocol: z.enum(["openai-completions", "openai-responses", "anthropic-messages"]),
    apiKey: z.string().max(8192),
    headers: providerHeadersSchema.optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  return c.json(success(await u.ai.fetchProviderModels(parsed.data)));
});

providers.get("/media/list", async c => {
  return c.json(success(await u.mediaProvider.listMediaProviders()));
});

providers.post("/media/add", async c => {
  const parsed = z.object({
    source: z.string().min(1).max(2 * 1024 * 1024).optional(),
    url: z.string().trim().min(1).max(16384).optional(),
    allowTerminal: z.boolean().optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { source: rawSource, url, allowTerminal } = parsed.data;
  if ((rawSource === undefined) === (url === undefined)) return c.json(error("请提供供应商代码或文件链接，不能同时提供", null, 400), 400);
  let source = rawSource;
  if (url !== undefined) {
    const signal = AbortSignal.timeout(30000);
    const bytes = await u.workspaceDownload.downloadPublicFile(url.trim(), {
      signal, maxBytes: 1024 * 1024, label: "供应商文件",
    }).catch(cause => {
      if (signal.aborted) throw Object.assign(new Error("供应商文件下载超时（30 秒），请检查网络后重试"), { status: 504 });
      if (cause instanceof Error && "status" in cause) throw cause;
      throw Object.assign(new Error("供应商文件下载连接失败，请检查文件链接、网络或 HTTPS 证书", { cause }), { status: 502 });
    });
    source = u.pluginInstall.decodeText(bytes);
    if (!source.trim() || /^\s*(?:<|[\[{])/.test(source)) return c.json(error("链接返回的内容不是供应商代码，请使用 .ts 文件直链，不要填写中转站地址或 API Base URL", null, 400), 400);
  }
  return c.json(success(await u.mediaProvider.addMediaProvider(source!, undefined, allowTerminal === true)));
});

providers.put("/media/save", async c => {
  const parsed = z.object({
    fileName: u.mediaProvider.mediaProviderFileSchema,
    models: u.mediaProvider.mediaModelsSchema.optional(),
    source: z.string().min(1).max(2 * 1024 * 1024).optional(),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    allowTerminal: z.boolean().optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if ((parsed.data.source === undefined) === (parsed.data.models === undefined)) return c.json(error("请提供供应商代码或模型配置，不能同时提供", null, 400), 400);
  const payload = parsed.data.source ?? parsed.data.models;
  if (payload === undefined) return c.json(error("请提供供应商代码或模型配置", null, 400), 400);
  return c.json(success(await u.mediaProvider.saveMediaProvider(parsed.data.fileName, payload, parsed.data.revision, undefined, parsed.data.allowTerminal === true)));
});

providers.delete("/media/delete", async c => {
  const parsed = z.object({
    fileName: u.mediaProvider.mediaProviderFileSchema,
    revision: z.string().regex(/^[a-f0-9]{64}$/),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  await u.mediaProvider.deleteMediaProvider(parsed.data.fileName, parsed.data.revision);
  return c.json(success());
});

providers.post("/media/models", async c => {
  const parsed = z.object({
    fileName: u.mediaProvider.mediaProviderFileSchema,
    revision: z.string().regex(/^[a-f0-9]{64}$/),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  return c.json(success(await u.mediaProvider.refreshMediaProviderModels(parsed.data.fileName, parsed.data.revision)));
});

providers.post("/media/validate", async c => {
  const parsed = z.strictObject({ source: z.string().min(1).max(2 * 1024 * 1024) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  c.header("Cache-Control", "no-store");
  return c.json(success(u.mediaProvider.validateMediaProviderSource(parsed.data.source)));
});

providers.get("/media/source", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({ fileName: u.mediaProvider.mediaProviderFileSchema }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.mediaProvider.getMediaProviderSource(parsed.data.fileName)));
});

providers.post("/debug/inspect", async c => {
  const parsed = z.object({ source: u.providerDebug.providerDebugSchema.source }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  return c.json(success(await u.providerDebug.inspectProviderSource(parsed.data.source)));
});

providers.post("/debug/run", async c => {
  const parsed = z.object({
    ...u.providerDebug.providerDebugSchema,
    request: z.record(z.string(), z.json()),
    models: u.mediaProvider.mediaModelsSchema.optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  c.header("Content-Type", "application/x-ndjson; charset=utf-8");
  c.header("Cache-Control", "no-store, no-transform");
  c.header("X-Accel-Buffering", "no");
  return stream(c, async s => {
    const controller = new AbortController();
    s.onAbort(() => controller.abort());
    const send = (event: Record<string, unknown>) => s.write(`${JSON.stringify(event)}
`);
    await u.providerDebug.runProviderSource(parsed.data.source, parsed.data.config ?? {}, parsed.data.request, AbortSignal.any([controller.signal, AbortSignal.timeout(30 * 60_000)]), send, parsed.data.models);
    await s.write(`${JSON.stringify({ type: "done" })}
`);
  });
});


import { Hono } from "hono";
import { z } from "zod";
import { error, success } from "@/lib/responseFormat";
import { defaultSystemPrompt, maxSystemPromptLength } from "@/agent/runtime/prompt";
import { t } from "@/lib/i18n";
import { providerSchema } from "@/utils/ai";
import { nodeToolPermissionsSchema } from "@vidora/tool-canvas/runtime";
import u from "@/utils";
import { toHttpRequest } from "@/http/request";

const settingsSchema = z.object({
  settings: z.record(z.string(), z.json()).and(z.object({
    agentSystemPrompt: z.string().max(maxSystemPromptLength, { error: () => t`系统提示词不能超过 ${maxSystemPromptLength} 个字符` }).optional(),
    agentNodeTools: nodeToolPermissionsSchema.optional(),
    customProviders: z.array(providerSchema.extend({
      id: z.string().min(1), label: z.string(),
    }).passthrough()).optional(),
    network: u.network.networkSchema.optional(),
    desktopAutoUpdate: z.boolean().optional(),
    mcp: z.object({ enabled: z.boolean().optional(), token: z.string().optional(), port: z.number().int().min(1).max(65535).optional() }).optional(),
  })),
}).strict();

let saveQueue = Promise.resolve();

export const settings = new Hono();

settings.get("/get", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const { default: conf } = await import("@/utils/conf");
  c.header("Cache-Control", "no-store");
  return c.json(success(conf.get("settings", {})));
});

settings.put("/save", async c => {
  const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("设置格式无效", null, 400), 400);
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const { settings } = parsed.data;
  // ACT: 系统代理读取是异步的；串行保存完整快照，避免较早的请求覆盖较晚的配置。
  const saving = saveQueue.then(async () => {
    const previousSettings = u.conf.get("settings", {});
    const network = settings.network !== undefined || previousSettings.network !== undefined
      ? await u.network.prepareNetwork(settings.network) : undefined;
    const commit = () => u.conf.set("settings", settings);
    if (network) u.network.configureNetwork(network, undefined, commit);
    else commit();
    await u.mcpRuntime.reloadMcpRuntime();
    return { customProviders: settings.customProviders ?? [], mediaProviderConfigs: settings.mediaProviderConfigs ?? {},
      aiModels: await u.ai.listAiModels(), nodeMenu: u.conf.get("settings.general.nodeMenu") ?? null };
  });
  saveQueue = saving.then(() => {}, () => {});
  return c.json(success(await saving, "设置已保存"));
});

settings.get("/systemPrompt", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  c.header("Cache-Control", "no-store");
  return c.json(success({ defaultSystemPrompt, maxLength: maxSystemPromptLength }));
});

settings.get("/personalization/get", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({ document: z.enum(["memory", "agents"]) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.personalization.readDocument(parsed.data.document)));
});

settings.put("/personalization/save", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({
    document: z.enum(["memory", "agents"]),
    content: z.string().max(u.personalization.maxDocumentLength),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.personalization.saveDocument(parsed.data.document, parsed.data.content, parsed.data.revision), "已保存"));
});

settings.post("/network/test", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({ network: u.network.networkSchema }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const controller = new AbortController();
  const signal = AbortSignal.any([c.req.raw.signal, controller.signal]);
  return c.json(success(await u.network.testNetwork(parsed.data.network, signal)));
});

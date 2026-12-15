import { Hono } from "hono";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { toHttpRequest } from "@/http/request";
import { z } from "zod";
import { error } from "@/lib/responseFormat";
import { translateMessage, validationOptions } from "@/lib/i18n";

export const ai = new Hono();

ai.get("/models", async c => c.json(success(await u.ai.listAiModels())));

ai.get("/media/models", async c => c.json(success(await u.mediaGeneration.listMediaModels())));

ai.post("/media/tasks/status", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({ directory: z.string().min(1).max(4096), taskIds: z.array(z.uuid()).min(1).max(100), resume: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.mediaTasks.status(cwd, parsed.data.taskIds, parsed.data.resume === true)));
});

ai.post("/media/tasks/cancel", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({ directory: z.string().min(1).max(4096), taskIds: z.array(z.uuid()).min(1).max(100) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  const results = await u.mediaTasks.cancel(cwd, parsed.data.taskIds);
  return c.json(success(results));
});

ai.post("/media/price", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({ directory: z.string().min(1).max(4096).optional(), mediaType: z.enum(["image", "video", "audio"]) }).passthrough().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, mediaType, ...request } = parsed.data;
  const schema = (mediaType === "image" ? u.mediaSchemas.imageGenerationSchema : mediaType === "video" ? u.mediaSchemas.videoGenerationSchema : u.mediaSchemas.audioGenerationSchema).extend({ prompt: z.string().trim().max(100000) });
  const input = schema.safeParse(request, validationOptions());
  if (!input.success) return c.json(error("参数错误", input.error.issues.map(issue => ({ ...issue, message: translateMessage(issue.message) })), 400), 400);
  const cwd = directory ? await u.workspace.resolveWorkspace(toHttpRequest(c), directory) : undefined;
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.mediaGeneration.getMediaPrice(cwd, mediaType, input.data, c.req.raw.signal)));
});

ai.post("/media/balance", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({ providerId: z.string().regex(/^[a-z][a-zA-Z0-9]{0,95}$/), apiKey: z.string().max(16384).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.mediaBilling.getProviderBalance(parsed.data.providerId, parsed.data.apiKey)));
});


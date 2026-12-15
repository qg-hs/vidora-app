import { Hono } from "hono";
import { stream } from "hono/streaming";
import { z } from "zod";
import type { BrowserStreamEvent } from "@vidora/tool-browser/protocol";
import { browserInputSchema } from "@vidora/tool-browser/protocol";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { getRuntimePlatform } from "@/lib/platform";
import { toHttpRequest } from "@/http/request";

export const browser = new Hono();

const inputSchema = z.strictObject({
  directory: z.string().min(1).max(4096).optional(), toolSessionId: z.uuid().optional(),
  sessionId: z.uuid(), tabId: z.uuid(), input: browserInputSchema,
}).refine(input => !!input.directory !== !!input.toolSessionId, "请提供工作目录或临时对话身份，不能同时提供");

browser.post("/input", async c => {
  const parsed = inputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!getRuntimePlatform().browserSupported) return c.json(error("浏览器操作仅在桌面客户端中可用", null, 404), 404);
  const input = parsed.data;
  if (!input.toolSessionId) u.singleAgent.assertWorkspaceBrowserAccess(input.sessionId);
  const cwd = input.toolSessionId
    ? u.singleAgent.getBrowserScope(input.toolSessionId, input.sessionId)
    : await u.workspace.resolveWorkspace(toHttpRequest(c), input.directory!);
  return c.json(success(await u.browser.browserRuntime.input(cwd, input.sessionId, input.tabId, input.input, c.req.raw.signal)));
});

const streamSchema = z.object({ directory: z.string().min(1).max(4096).optional(), toolSessionId: z.uuid().optional(), sessionId: z.uuid() })
  .refine(input => !!input.directory !== !!input.toolSessionId, "请提供工作目录或临时对话身份，不能同时提供");

browser.get("/stream", async c => {
  const parsed = streamSchema.safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!getRuntimePlatform().browserSupported) return c.json(error("浏览器画面仅在桌面客户端中可用", null, 404), 404);
  const input = parsed.data;
  if (!input.toolSessionId) u.singleAgent.assertWorkspaceBrowserAccess(input.sessionId);
  const cwd = input.toolSessionId
    ? u.singleAgent.getBrowserScope(input.toolSessionId, input.sessionId)
    : await u.workspace.resolveWorkspace(toHttpRequest(c), input.directory!);
  if (!u.browser.browserRuntime.getSession(cwd, input.sessionId)) return c.json(error("浏览器会话不存在或已关闭", null, 404), 404);
  c.header("Content-Type", "application/x-ndjson; charset=utf-8");
  c.header("Cache-Control", "no-store, no-transform");
  c.header("X-Accel-Buffering", "no");
  return stream(c, async s => {
    let disposed = false;
    let pumping = false;
    let pendingState: BrowserStreamEvent | undefined;
    let pendingFrame: BrowserStreamEvent | undefined;
    let unsubscribe: (() => void) | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;

    const close = () => {
      if (disposed) return;
      disposed = true;
      clearInterval(heartbeat);
      unsubscribe?.();
      pendingState = pendingFrame = undefined;
    };

    const pump = async () => {
      if (pumping) return;
      pumping = true;
      try {
        while (!disposed && (pendingState || pendingFrame)) {
          const event = pendingState ?? pendingFrame!;
          if (event === pendingState) pendingState = undefined;
          else pendingFrame = undefined;
          await s.write(`${JSON.stringify(event)}\n`);
          if (event.type === "closed" || event.type === "error") close();
        }
      } catch {
        close();
      } finally {
        pumping = false;
      }
    };

    const write = (event: BrowserStreamEvent) => {
      if (disposed) return;
      // ACT: 慢客户端只保留最新状态和一帧，避免浏览器画面无限积压。
      if (event.type === "frame") pendingFrame = event;
      else {
        pendingState = event;
        pendingFrame = undefined;
      }
      void pump();
    };

    s.onAbort(close);
    try {
      unsubscribe = await u.browser.browserRuntime.subscribe(cwd, input.sessionId, write);
      if (disposed) unsubscribe();
      else heartbeat = setInterval(() => {
        if (!disposed) void s.write("\n").catch(close);
      }, 1000);
      while (!disposed) await s.sleep(1000);
    } catch (cause) {
      if (!disposed) {
        await s.write(`${JSON.stringify({ type: "error", message: cause instanceof Error ? cause.message : "浏览器画面连接失败" })}\n`).catch(() => {});
      }
      close();
    } finally {
      close();
    }
  });
});
